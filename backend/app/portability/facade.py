import io
import re
import zipfile
from datetime import datetime, timezone
from typing import Any, Optional

import yaml

from app.ai.rumination import compute_rumination_index
from app.auth.db.models import User
from app.chat.db.models import Chat
from app.core.logging import get_logger
from app.journals.config import JournalModuleConfig
from app.journals.db.models import Journal
from app.journals.db.repository import DuplicateCreate, JournalRepository
from app.journals.db.tag_repository import TagRepository
from app.journals.utils.tiptap_parser import extract_text_from_tiptap_json
from app.memory.db.repository import UserModelRepository
from app.portability.adapters import parse_import_files
from app.portability.schemas import (
    ExportAccount,
    ExportChat,
    ExportChatMessage,
    ExportEntry,
    ExportJsonBundle,
    ExportPattern,
    ExportPatternExcerpt,
    ImportItemResult,
    ImportOptions,
    ImportResponse,
)
from app.portability.tiptap_codec import tiptap_to_markdown
from app.portability.zip_guard import RawImportFile

logger = get_logger(__name__)


def _ensure_utc(dt: Optional[datetime]) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _safe_slug(raw: str, max_len: int = 50) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "-", raw.strip())
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .-")
    if not cleaned:
        return "untitled"
    if len(cleaned) > max_len:
        cleaned = cleaned[:max_len].rstrip(" .-")
    return cleaned or "untitled"


def _format_yaml_frontmatter(data: dict[str, Any]) -> str:
    dumped = yaml.safe_dump(data, allow_unicode=True, sort_keys=False).strip()
    return f"---\n{dumped}\n---\n\n"


class PortabilityFacade:
    """Facade orchestrating note import and user archive export."""

    def __init__(
        self,
        journal_repository: JournalRepository,
        tag_repository: TagRepository,
        user_model_repository: UserModelRepository,
        journal_config: JournalModuleConfig,
    ):
        self.journal_repo = journal_repository
        self.tag_repo = tag_repository
        self.user_model_repo = user_model_repository
        self.journal_config = journal_config

    async def import_files(
        self,
        user: User,
        files: list[RawImportFile],
        options: Optional[ImportOptions] = None,
    ) -> ImportResponse:
        opts = options or ImportOptions()
        user_id = str(user.id)
        parsed = parse_import_files(files, opts)

        client_ids = [e.client_id for e in parsed.entries]
        existing_ids = await self.journal_repo.find_existing_client_ids(user_id, client_ids)
        seen_in_batch: set[str] = set()
        touched_tags: set[str] = set()

        items: list[ImportItemResult] = list(parsed.skipped_empty) + list(parsed.failed)
        created_count = 0
        skipped_duplicate_count = 0
        skipped_empty_count = len(parsed.skipped_empty)
        failed_count = len(parsed.failed)

        for entry in parsed.entries:
            is_duplicate = entry.client_id in existing_ids or entry.client_id in seen_in_batch
            if is_duplicate:
                skipped_duplicate_count += 1
                items.append(
                    ImportItemResult(
                        filename=entry.source_name,
                        status="skipped_duplicate",
                        title=entry.title or "",
                        created_at=entry.created_at,
                        date_source=entry.date_source,
                        warnings=entry.warnings,
                    )
                )
                continue

            seen_in_batch.add(entry.client_id)

            if opts.dry_run:
                created_count += 1
                items.append(
                    ImportItemResult(
                        filename=entry.source_name,
                        status="created",
                        title=entry.title or "",
                        created_at=entry.created_at,
                        date_source=entry.date_source,
                        warnings=entry.warnings,
                    )
                )
                continue

            try:
                content_text = extract_text_from_tiptap_json(entry.content_json)
                if len(content_text) > self.journal_config.max_content_length:
                    raise ValueError(
                        f"Content exceeds {self.journal_config.max_content_length} characters"
                    )
                word_count = len(content_text.split())
                rumination_index = compute_rumination_index(content_text)

                await self.journal_repo.create(
                    user_id=user_id,
                    title=entry.title,
                    content_json=entry.content_json,
                    content_text=content_text,
                    word_count=word_count,
                    tags=entry.tags,
                    rumination_index=rumination_index,
                    created_at=entry.created_at,
                    updated_at=entry.updated_at,
                    client_id=entry.client_id,
                )
                created_count += 1
                touched_tags.update(entry.tags)
                items.append(
                    ImportItemResult(
                        filename=entry.source_name,
                        status="created",
                        title=entry.title or "",
                        created_at=entry.created_at,
                        date_source=entry.date_source,
                        warnings=entry.warnings,
                    )
                )
            except DuplicateCreate:
                skipped_duplicate_count += 1
                items.append(
                    ImportItemResult(
                        filename=entry.source_name,
                        status="skipped_duplicate",
                        title=entry.title or "",
                        created_at=entry.created_at,
                        date_source=entry.date_source,
                        warnings=entry.warnings,
                    )
                )
            except ValueError as exc:
                failed_count += 1
                items.append(
                    ImportItemResult(
                        filename=entry.source_name,
                        status="failed",
                        title=entry.title or "",
                        created_at=entry.created_at,
                        date_source=entry.date_source,
                        error=str(exc),
                    )
                )

        if not opts.dry_run and touched_tags:
            await self.tag_repo.reconcile(user_id, touched_tags)

        logger.info(
            "import_completed",
            user_id=user_id,
            dry_run=opts.dry_run,
            created=created_count,
            duplicates=skipped_duplicate_count,
            failed=failed_count,
        )

        return ImportResponse(
            dry_run=opts.dry_run,
            detected_sources=parsed.detected_sources,
            total_files=len(files),
            created_count=created_count,
            skipped_duplicate_count=skipped_duplicate_count,
            skipped_empty_count=skipped_empty_count,
            failed_count=failed_count,
            items=items,
        )

    async def _load_user_archive_data(
        self, user: User
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[ExportPattern]]:
        uid = str(user.id)
        journal_cursor = (
            Journal.get_motor_collection()
            .find({"user_id": uid})
            .sort([("created_at", 1), ("_id", 1)])
        )
        raw_journals = await journal_cursor.to_list(length=None)

        chat_cursor = (
            Chat.get_motor_collection()
            .find({"user_id": uid})
            .sort([("created_at", 1), ("_id", 1)])
        )
        raw_chats = await chat_cursor.to_list(length=None)

        patterns: list[ExportPattern] = []
        user_model = await self.user_model_repo.find_by_user_id(uid)
        if user_model and user_model.patterns:
            for item in user_model.patterns:
                patterns.append(
                    ExportPattern(
                        description=item.description,
                        evidence=item.evidence,
                        source_excerpts=[
                            ExportPatternExcerpt(
                                entry_id=exc.entry_id,
                                quote=exc.quote,
                                entry_date=exc.entry_date,
                            )
                            for exc in item.source_excerpts
                        ],
                    )
                )
        return raw_journals, raw_chats, patterns

    async def export_json(self, user: User) -> bytes:
        raw_journals, raw_chats, patterns = await self._load_user_archive_data(user)
        now = datetime.now(timezone.utc)
        uid = str(user.id)

        entries = [
            ExportEntry(
                id=str(doc["_id"]),
                title=str(doc.get("title") or ""),
                content_json=doc.get("content_json") or {"type": "doc", "content": []},
                content_text=str(doc.get("content_text") or ""),
                word_count=int(doc.get("word_count") or 0),
                tags=list(doc.get("tags") or []),
                created_at=_ensure_utc(doc.get("created_at")),
                updated_at=_ensure_utc(doc.get("updated_at") or doc.get("created_at")),
            )
            for doc in raw_journals
        ]

        chats = [
            ExportChat(
                id=str(doc["_id"]),
                title=str(doc.get("title") or ""),
                context_type=doc.get("context_type"),
                linked_entry_id=doc.get("linked_entry_id"),
                source_title=doc.get("source_title"),
                source_quote=doc.get("source_quote"),
                source_date=doc.get("source_date"),
                messages=[
                    ExportChatMessage(
                        role=str(m.get("role") or ""),
                        content=str(m.get("content") or ""),
                        created_at=_ensure_utc(m.get("created_at")),
                    )
                    for m in (doc.get("messages") or [])
                    if isinstance(m, dict)
                ],
                created_at=_ensure_utc(doc.get("created_at")),
                updated_at=_ensure_utc(doc.get("updated_at") or doc.get("created_at")),
            )
            for doc in raw_chats
        ]

        bundle = ExportJsonBundle(
            exported_at=now,
            account=ExportAccount(
                id=uid,
                email=user.email,
                created_at=_ensure_utc(user.created_at),
                preferences=user.preferences.model_dump() if user.preferences else {},
            ),
            entries=entries,
            chats=chats,
            patterns=patterns,
        )
        logger.info("export_json_completed", user_id=uid, entries=len(entries), chats=len(chats))
        return bundle.model_dump_json(indent=2).encode("utf-8")

    async def export_markdown_zip(self, user: User) -> bytes:
        raw_journals, raw_chats, _ = await self._load_user_archive_data(user)
        now = datetime.now(timezone.utc)
        uid = str(user.id)

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            readme = (
                f"# makth Archive\n\n"
                f"Exported: {now.strftime('%Y-%m-%d %H:%M UTC')}\n"
                f"Account: {user.email}\n"
                f"Entries: {len(raw_journals)}\n"
                f"Conversations: {len(raw_chats)}\n\n"
                f"Each file in `entries/` includes YAML frontmatter (`id`, `title`, `created_at`, `updated_at`, `tags`).\n"
                f"You can open this folder directly in Obsidian, Bear, or any Markdown editor, or re-import it into makth.\n"
            )
            zf.writestr("README.md", readme.encode("utf-8"))

            for doc in raw_journals:
                entry_id = str(doc["_id"])
                short_id = entry_id[-6:]
                created = _ensure_utc(doc.get("created_at"))
                updated = _ensure_utc(doc.get("updated_at") or created)
                title = str(doc.get("title") or "")
                slug = _safe_slug(title)
                date_prefix = created.strftime("%Y-%m-%d")
                filename = f"entries/{date_prefix} - {slug} ({short_id}).md"

                frontmatter = _format_yaml_frontmatter({
                    "id": entry_id,
                    "title": title,
                    "created_at": created.isoformat(),
                    "updated_at": updated.isoformat(),
                    "tags": list(doc.get("tags") or []),
                })
                body_md = tiptap_to_markdown(
                    doc.get("content_json"),
                    fallback_text=str(doc.get("content_text") or ""),
                )
                zf.writestr(filename, (frontmatter + body_md + ("\n" if body_md else "")).encode("utf-8"))

            for doc in raw_chats:
                chat_id = str(doc["_id"])
                short_id = chat_id[-6:]
                created = _ensure_utc(doc.get("created_at"))
                updated = _ensure_utc(doc.get("updated_at") or created)
                title = str(doc.get("title") or doc.get("source_title") or "Conversation")
                slug = _safe_slug(title)
                date_prefix = created.strftime("%Y-%m-%d")
                filename = f"conversations/{date_prefix} - {slug} ({short_id}).md"

                meta = {
                    "id": chat_id,
                    "title": title,
                    "context_type": doc.get("context_type") or "standalone",
                    "linked_entry_id": doc.get("linked_entry_id"),
                    "source_title": doc.get("source_title"),
                    "source_date": doc.get("source_date"),
                    "created_at": created.isoformat(),
                    "updated_at": updated.isoformat(),
                }
                frontmatter = _format_yaml_frontmatter({k: v for k, v in meta.items() if v is not None})

                lines: list[str] = []
                if doc.get("source_quote"):
                    quote_lines = "\n".join(f"> {line}" for line in str(doc["source_quote"]).splitlines())
                    lines.append(quote_lines)
                for msg in doc.get("messages") or []:
                    if not isinstance(msg, dict):
                        continue
                    speaker = "You" if msg.get("role") == "user" else "makth"
                    lines.append(f"**{speaker}:**\n\n{str(msg.get('content') or '').strip()}")
                body_md = "\n\n---\n\n".join(lines)
                zf.writestr(filename, (frontmatter + body_md + ("\n" if body_md else "")).encode("utf-8"))

        logger.info("export_markdown_completed", user_id=uid, entries=len(raw_journals), chats=len(raw_chats))
        return buf.getvalue()
