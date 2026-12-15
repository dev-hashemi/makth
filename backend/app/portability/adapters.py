import csv
import hashlib
import io
import json
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import PurePosixPath
from typing import Any, Optional

import yaml

from app.journals.config import JournalModuleConfig
from app.journals.utils.tag_names import valid_tag_characters
from app.journals.utils.tiptap_parser import extract_text_from_tiptap_json
from app.portability.date_extractor import extract_entry_date, parse_date_value, strip_notion_id_suffix
from app.portability.schemas import ImportItemResult, ImportOptions, NormalizedEntry, SourceFormat
from app.portability.tiptap_codec import markdown_to_tiptap
from app.portability.zip_guard import RawImportFile, extract_text_entries_from_zip

FRONTMATTER_RE = re.compile(r"\A\ufeff?---[ \t]*\r?\n(.*?)\r?\n---[ \t]*(?:\r?\n|$)", re.DOTALL)
HASHTAG_RE = re.compile(r"(?:^|\s)#([\w\u200c-]+)", re.UNICODE)
DAYONE_MOMENT_RE = re.compile(r"!\[[^\]]*\]\(dayone-moment://[^)]+\)")
DAYONE_ESCAPE_RE = re.compile(r"\\([.!()\-*_#\[\]])")
NOTION_ID_FILENAME_RE = re.compile(r"\s+[0-9a-fA-F]{32}$")
FENCED_CODE_RE = re.compile(r"```.*?```|~~~.*?~~~", re.DOTALL)
INLINE_CODE_RE = re.compile(r"`[^`\n]+`")
HEADING_LINE_RE = re.compile(r"^\s{0,3}#{1,6}\s+.*$", re.MULTILINE)

MAX_CONTENT_LENGTH = JournalModuleConfig().max_content_length
MAX_TITLE_LENGTH = JournalModuleConfig().max_title_length
MAX_TAGS = JournalModuleConfig().max_tags_per_journal
MAX_TAG_LENGTH = JournalModuleConfig().max_tag_length


@dataclass
class ParseBatchResult:
    entries: list[NormalizedEntry] = field(default_factory=list)
    detected_sources: list[SourceFormat] = field(default_factory=list)
    skipped_empty: list[ImportItemResult] = field(default_factory=list)
    failed: list[ImportItemResult] = field(default_factory=list)


def sanitize_tag(raw: str) -> Optional[str]:
    cleaned = raw.strip().lstrip("#").lower()
    cleaned = cleaned.replace("/", "-")
    cleaned = re.sub(r"\s+", "-", cleaned)
    # Remove disallowed punctuation while keeping combining marks and Persian half-space
    chars = [
        ch
        for ch in cleaned
        if valid_tag_characters(ch) or ch in "_-\u200c"
    ]
    result = "".join(chars).strip("-_ ")
    if not result:
        return None
    if len(result) > MAX_TAG_LENGTH:
        result = result[:MAX_TAG_LENGTH].rstrip("-_ ")
    if not result or not valid_tag_characters(result):
        return None
    return result


def merge_tags(*tag_groups: list[str]) -> list[str]:
    seen: list[str] = []
    seen_set: set[str] = set()
    for group in tag_groups:
        for raw in group:
            tag = sanitize_tag(str(raw))
            if tag and tag not in seen_set:
                seen_set.add(tag)
                seen.append(tag)
                if len(seen) >= MAX_TAGS:
                    return seen
    return seen


def extract_inline_hashtags(text: str) -> list[str]:
    if not text:
        return []
    scrubbed = FENCED_CODE_RE.sub(" ", text)
    scrubbed = INLINE_CODE_RE.sub(" ", scrubbed)
    scrubbed = HEADING_LINE_RE.sub(" ", scrubbed)
    found: list[str] = []
    for match in HASHTAG_RE.finditer(scrubbed):
        tag = sanitize_tag(match.group(1))
        if tag:
            found.append(tag)
    return found


def normalize_entry_title(raw_title: Optional[str]) -> str:
    if not raw_title:
        return ""
    cleaned = " ".join(raw_title.split())
    if len(cleaned) > MAX_TITLE_LENGTH:
        return cleaned[: MAX_TITLE_LENGTH - 3].rstrip() + "..."
    return cleaned


def _decode_bytes(payload: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return payload.decode(encoding)
        except UnicodeDecodeError:
            continue
    return payload.decode("utf-8", errors="replace")


def _deterministic_client_id(source: str, key: str) -> str:
    digest = hashlib.sha256(f"{source}:{key}".encode("utf-8")).hexdigest()[:24]
    return f"import:{source}:{digest}"


def _split_long_entry(
    *,
    base_title: str,
    content_json: dict[str, Any],
    tags: list[str],
    created_at: datetime,
    updated_at: Optional[datetime],
    base_client_id: str,
    source_format: SourceFormat,
    date_source: str,
    source_name: str,
    warnings: list[str],
) -> list[NormalizedEntry]:
    """Split notes exceeding MAX_CONTENT_LENGTH cleanly at block boundaries."""
    text = extract_text_from_tiptap_json(content_json)
    if len(text) <= MAX_CONTENT_LENGTH:
        return [
            NormalizedEntry(
                title=normalize_entry_title(base_title) or None,
                content_json=content_json,
                tags=tags,
                created_at=created_at,
                updated_at=updated_at,
                client_id=base_client_id,
                source_format=source_format,
                date_source=date_source,  # type: ignore[arg-type]
                source_name=source_name,
                warnings=list(warnings),
            )
        ]

    blocks = list(content_json.get("content") or [])
    expanded_blocks: list[dict[str, Any]] = []
    for block in blocks:
        block_text = extract_text_from_tiptap_json(block)
        if len(block_text) <= MAX_CONTENT_LENGTH - 500:
            expanded_blocks.append(block)
            continue
        # Break an oversized monolithic block cleanly on word boundaries.
        chunk_limit = MAX_CONTENT_LENGTH - 1000
        cursor = 0
        while cursor < len(block_text):
            stop = min(len(block_text), cursor + chunk_limit)
            if stop < len(block_text):
                space_idx = block_text.rfind(" ", cursor + chunk_limit // 2, stop)
                if space_idx > cursor:
                    stop = space_idx
            piece = block_text[cursor:stop].strip()
            if piece:
                expanded_blocks.append({"type": "paragraph", "content": [{"type": "text", "text": piece}]})
            cursor = stop

    chunks: list[list[dict[str, Any]]] = []
    current: list[dict[str, Any]] = []
    for block in expanded_blocks:
        candidate = current + [block]
        candidate_text = extract_text_from_tiptap_json({"type": "doc", "content": candidate})
        if current and len(candidate_text) > MAX_CONTENT_LENGTH:
            chunks.append(current)
            current = [block]
        else:
            current = candidate
    if current:
        chunks.append(current)

    part_warnings = list(warnings) + [f"Split long entry into {len(chunks)} parts ({MAX_CONTENT_LENGTH:,} char limit)."]
    entries: list[NormalizedEntry] = []
    for idx, chunk_blocks in enumerate(chunks, start=1):
        suffix = f" (Part {idx})"
        if base_title:
            max_base = MAX_TITLE_LENGTH - len(suffix)
            trimmed_base = base_title[:max_base].rstrip()
            part_title = normalize_entry_title(f"{trimmed_base}{suffix}")
        else:
            part_title = f"Part {idx}"
        entries.append(
            NormalizedEntry(
                title=part_title,
                content_json={"type": "doc", "content": chunk_blocks},
                tags=tags,
                created_at=created_at,
                updated_at=updated_at,
                client_id=f"{base_client_id}:p{idx}" if len(chunks) > 1 else base_client_id,
                source_format=source_format,
                date_source=date_source,  # type: ignore[arg-type]
                source_name=source_name,
                warnings=part_warnings if idx == 1 else [],
            )
        )
    return entries


def _parse_frontmatter(text: str) -> tuple[dict[str, Any], str]:
    match = FRONTMATTER_RE.match(text)
    if not match:
        return {}, text
    raw_yaml = match.group(1)
    body = text[match.end() :]
    try:
        parsed = yaml.safe_load(raw_yaml)
        if isinstance(parsed, dict):
            return parsed, body
    except yaml.YAMLError:
        pass
    return {}, text


def _extract_frontmatter_tags(frontmatter: dict[str, Any]) -> list[str]:
    raw_tags = frontmatter.get("tags") or frontmatter.get("tag")
    if isinstance(raw_tags, list):
        return [str(t) for t in raw_tags]
    if isinstance(raw_tags, str):
        return [t.strip() for t in re.split(r"[,\s]+", raw_tags) if t.strip()]
    return []


def _parse_markdown_or_text_file(
    raw: RawImportFile,
    result: ParseBatchResult,
    *,
    is_notion_zip: bool = False,
) -> None:
    text = _decode_bytes(raw.content)
    ext = PurePosixPath(raw.filename.lower()).suffix
    stem = PurePosixPath(raw.filename).stem
    is_notion_file = is_notion_zip or bool(NOTION_ID_FILENAME_RE.search(stem))
    source_fmt: SourceFormat = "notion" if is_notion_file else ("text" if ext == ".txt" else "markdown")

    frontmatter, body = ({}, text) if ext == ".txt" else _parse_frontmatter(text)
    lines = [line.strip() for line in body.splitlines() if line.strip()]
    first_line = lines[0] if lines else None

    created_at, date_source = extract_entry_date(
        frontmatter=frontmatter,
        filename=raw.filename,
        first_line=first_line,
        fallback_mtime_ms=raw.last_modified_ms,
    )

    fm_title = str(frontmatter["title"]).strip() if frontmatter.get("title") else ""
    cleaned_stem = strip_notion_id_suffix(stem)
    # Strip a leading date prefix when we already extracted the date from the filename
    if date_source == "filename":
        without_leading_date = re.sub(
            r"^\s*\d{4}[-_]?\d{2}[-_]?\d{2}(?:\s*[-_:]+\s*|\s+|$)",
            "",
            cleaned_stem,
        ).strip()
        filename_title = without_leading_date
    else:
        filename_title = cleaned_stem

    body_for_ast = body
    h1_title = ""
    if not fm_title and lines and lines[0].startswith("# ") and not lines[0].startswith("##"):
        candidate_h1 = lines[0][2:].strip()
        if candidate_h1:
            h1_title = candidate_h1

    title = fm_title or h1_title or filename_title
    # Avoid duplicating H1 inside body when H1 already became the entry title
    if h1_title and not fm_title:
        body_for_ast = re.sub(r"\A\s*#\s+[^\r\n]+(?:\r?\n)+", "", body, count=1)

    content_json = markdown_to_tiptap(body_for_ast, plain_text=(ext == ".txt"))
    content_text = extract_text_from_tiptap_json(content_json)

    if not title.strip() and not content_text.strip():
        result.skipped_empty.append(
            ImportItemResult(filename=raw.filename, status="skipped_empty", title="")
        )
        return

    if source_fmt not in result.detected_sources:
        result.detected_sources.append(source_fmt)

    tags = merge_tags(_extract_frontmatter_tags(frontmatter), extract_inline_hashtags(body_for_ast))
    client_id = _deterministic_client_id(source_fmt, f"{raw.filename}:{title}:{content_text[:200]}")

    result.entries.extend(
        _split_long_entry(
            base_title=title,
            content_json=content_json,
            tags=tags,
            created_at=created_at,
            updated_at=None,
            base_client_id=client_id,
            source_format=source_fmt,
            date_source=date_source,
            source_name=raw.filename,
            warnings=[],
        )
    )


def _parse_notion_csv_file(raw: RawImportFile, result: ParseBatchResult) -> None:
    text = _decode_bytes(raw.content)
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        return
    if "notion" not in result.detected_sources:
        result.detected_sources.append("notion")
    stem = strip_notion_id_suffix(PurePosixPath(raw.filename).stem)
    for row_idx, row in enumerate(reader, start=1):
        values = {k: (v or "").strip() for k, v in row.items() if k}
        if not any(values.values()):
            continue
        title = values.get("Name") or values.get("Title") or f"{stem} #{row_idx}"
        body_lines = [f"**{k}:** {v}" for k, v in values.items() if v and k not in ("Name", "Title")]
        if not body_lines and not title:
            continue
        created_at, date_source = extract_entry_date(
            structured_value=values.get("Date") or values.get("Created") or values.get("Created time"),
            filename=raw.filename,
            fallback_mtime_ms=raw.last_modified_ms,
        )
        md_body = "\n\n".join(body_lines)
        content_json = markdown_to_tiptap(md_body)
        client_id = _deterministic_client_id("notion_csv", f"{raw.filename}:{row_idx}:{title}:{md_body[:120]}")
        result.entries.extend(
            _split_long_entry(
                base_title=title,
                content_json=content_json,
                tags=[],
                created_at=created_at,
                updated_at=None,
                base_client_id=client_id,
                source_format="notion",
                date_source=date_source,
                source_name=f"{raw.filename} (row {row_idx})",
                warnings=[],
            )
        )


def _parse_google_keep_dict(
    data: dict[str, Any], raw: RawImportFile, options: ImportOptions, result: ParseBatchResult
) -> None:
    if data.get("isTrashed") or (options.skip_archived and data.get("isArchived")):
        result.skipped_empty.append(
            ImportItemResult(filename=raw.filename, status="skipped_empty", title=str(data.get("title") or ""))
        )
        return

    if "google_keep" not in result.detected_sources:
        result.detected_sources.append("google_keep")

    title = str(data.get("title") or "").strip()
    parts: list[str] = []
    text_content = str(data.get("textContent") or "").strip()
    if text_content:
        parts.append(text_content)

    list_items = data.get("listContent")
    if isinstance(list_items, list) and list_items:
        checklist_lines = []
        for item in list_items:
            if not isinstance(item, dict):
                continue
            marker = "[x]" if item.get("isChecked") else "[ ]"
            item_text = str(item.get("text") or "").strip()
            if item_text:
                checklist_lines.append(f"- {marker} {item_text}")
        if checklist_lines:
            parts.append("\n".join(checklist_lines))

    attachments = data.get("attachments")
    if isinstance(attachments, list):
        for att in attachments:
            if isinstance(att, dict) and att.get("filePath"):
                parts.append(f"[Attachment: {att['filePath']}]")

    body_md = "\n\n".join(parts)
    if not title and not body_md.strip():
        result.skipped_empty.append(ImportItemResult(filename=raw.filename, status="skipped_empty"))
        return

    created_usec = data.get("createdTimestampUsec") or data.get("userEditedTimestampUsec")
    created_at, date_source = extract_entry_date(
        structured_usec=int(created_usec) if isinstance(created_usec, (int, float)) else None,
        fallback_mtime_ms=raw.last_modified_ms,
    )
    updated_at = parse_date_value(data.get("userEditedTimestampUsec"))
    labels = [
        str(lbl["name"])
        for lbl in (data.get("labels") or [])
        if isinstance(lbl, dict) and lbl.get("name")
    ]
    tags = merge_tags(labels, extract_inline_hashtags(body_md))
    content_json = markdown_to_tiptap(body_md)
    client_id = _deterministic_client_id(
        "keep", f"{created_usec}:{title}:{body_md[:200]}"
    )

    result.entries.extend(
        _split_long_entry(
            base_title=title,
            content_json=content_json,
            tags=tags,
            created_at=created_at,
            updated_at=updated_at,
            base_client_id=client_id,
            source_format="google_keep",
            date_source=date_source,
            source_name=raw.filename,
            warnings=[],
        )
    )


def _parse_day_one_dict(
    data: dict[str, Any], raw: RawImportFile, result: ParseBatchResult
) -> None:
    if "day_one" not in result.detected_sources:
        result.detected_sources.append("day_one")

    for idx, item in enumerate(data.get("entries") or []):
        if not isinstance(item, dict):
            continue
        raw_text = str(item.get("text") or "")
        cleaned = DAYONE_MOMENT_RE.sub("[Attachment: photo]", raw_text)
        cleaned = DAYONE_ESCAPE_RE.sub(r"\1", cleaned).strip()

        lines = [line.strip() for line in cleaned.splitlines() if line.strip()]
        title = ""
        body_for_ast = cleaned
        if lines and lines[0].startswith("# ") and not lines[0].startswith("##"):
            title = lines[0][2:].strip()
            body_for_ast = re.sub(r"\A\s*#\s+[^\r\n]+(?:\r?\n)+", "", cleaned, count=1)

        content_json = markdown_to_tiptap(body_for_ast)
        content_text = extract_text_from_tiptap_json(content_json)
        if not title and not content_text.strip():
            result.skipped_empty.append(ImportItemResult(filename=raw.filename, status="skipped_empty"))
            continue

        created_at, date_source = extract_entry_date(
            structured_value=item.get("creationDate"),
            fallback_mtime_ms=raw.last_modified_ms,
        )
        updated_at = parse_date_value(item.get("modifiedDate"))
        tags = merge_tags(
            [str(t) for t in (item.get("tags") or []) if t],
            extract_inline_hashtags(body_for_ast),
        )
        uuid_val = str(item.get("uuid") or "").strip()
        client_id = (
            f"import:dayone:{uuid_val}"
            if uuid_val
            else _deterministic_client_id("dayone", f"{raw.filename}:{idx}:{created_at.isoformat()}")
        )

        result.entries.extend(
            _split_long_entry(
                base_title=title,
                content_json=content_json,
                tags=tags,
                created_at=created_at,
                updated_at=updated_at,
                base_client_id=client_id,
                source_format="day_one",
                date_source=date_source,
                source_name=f"{raw.filename}#{idx + 1}",
                warnings=[],
            )
        )


def _parse_makth_json_dict(
    data: dict[str, Any], raw: RawImportFile, result: ParseBatchResult
) -> None:
    if "makth_json" not in result.detected_sources:
        result.detected_sources.append("makth_json")

    for idx, item in enumerate(data.get("entries") or []):
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        raw_doc = item.get("content_json")
        if isinstance(raw_doc, dict) and raw_doc.get("type") == "doc" and isinstance(raw_doc.get("content"), list):
            content_json = raw_doc
        else:
            content_json = markdown_to_tiptap(str(item.get("content_text") or ""))

        content_text = extract_text_from_tiptap_json(content_json)
        if not title and not content_text.strip():
            result.skipped_empty.append(ImportItemResult(filename=raw.filename, status="skipped_empty"))
            continue

        created_at, date_source = extract_entry_date(
            structured_value=item.get("created_at"),
            fallback_mtime_ms=raw.last_modified_ms,
        )
        updated_at = parse_date_value(item.get("updated_at")) or datetime.now(timezone.utc)
        tags = merge_tags([str(t) for t in (item.get("tags") or []) if t])
        entry_id = str(item.get("id") or "").strip()
        client_id = (
            f"import:makth:{entry_id}"
            if entry_id
            else _deterministic_client_id("makth", f"{idx}:{title}:{content_text[:200]}")
        )

        result.entries.extend(
            _split_long_entry(
                base_title=title,
                content_json=content_json,
                tags=tags,
                created_at=created_at,
                updated_at=updated_at,
                base_client_id=client_id,
                source_format="makth_json",
                date_source=date_source,
                source_name=f"{raw.filename}#{idx + 1}",
                warnings=[],
            )
        )


def _parse_json_file(
    raw: RawImportFile, options: ImportOptions, result: ParseBatchResult
) -> None:
    text = _decode_bytes(raw.content)
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        result.failed.append(
            ImportItemResult(
                filename=raw.filename,
                status="failed",
                error=f"Invalid JSON: {exc.msg}",
            )
        )
        return

    if isinstance(data, dict):
        if data.get("app") == "makth" and isinstance(data.get("entries"), list):
            _parse_makth_json_dict(data, raw, result)
            return
        if isinstance(data.get("entries"), list) and (
            isinstance(data.get("metadata"), dict)
            or any(isinstance(e, dict) and ("creationDate" in e or "uuid" in e) for e in data["entries"])
        ):
            _parse_day_one_dict(data, raw, result)
            return
        if any(k in data for k in ("createdTimestampUsec", "userEditedTimestampUsec", "textContent", "listContent")):
            _parse_google_keep_dict(data, raw, options, result)
            return

    result.failed.append(
        ImportItemResult(
            filename=raw.filename,
            status="failed",
            error="Unrecognized JSON schema. Supported JSON formats: makth backup, Google Keep, Day One.",
        )
    )


def parse_import_files(
    files: list[RawImportFile],
    options: Optional[ImportOptions] = None,
) -> ParseBatchResult:
    """Expand archives and parse all supported files into normalized entries."""
    opts = options or ImportOptions()
    result = ParseBatchResult()

    expanded: list[tuple[RawImportFile, bool]] = []
    for raw in files:
        ext = PurePosixPath(raw.filename.lower()).suffix
        if ext == ".zip":
            zip_items = extract_text_entries_from_zip(raw.content)
            is_notion_zip = any(
                NOTION_ID_FILENAME_RE.search(PurePosixPath(item.filename).stem)
                for item in zip_items
            )
            expanded.extend((item, is_notion_zip) for item in zip_items)
        else:
            expanded.append((raw, False))

    for raw, is_notion_zip in expanded:
        ext = PurePosixPath(raw.filename.lower()).suffix
        if ext in (".md", ".markdown", ".txt"):
            _parse_markdown_or_text_file(raw, result, is_notion_zip=is_notion_zip)
        elif ext == ".json":
            _parse_json_file(raw, opts, result)
        elif ext == ".csv":
            if opts.include_notion_csv:
                _parse_notion_csv_file(raw, result)
        else:
            result.failed.append(
                ImportItemResult(
                    filename=raw.filename,
                    status="failed",
                    error=f"Unsupported file format '{ext or 'unknown'}'.",
                )
            )

    return result
