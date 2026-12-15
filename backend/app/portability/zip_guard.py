import io
import posixpath
import zipfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import PurePosixPath
from typing import Optional

TEXT_EXTENSIONS = {".md", ".markdown", ".txt", ".json", ".csv"}
IGNORED_PREFIXES = ("__macosx/", ".obsidian/", ".git/", ".trash/", ".makth/")
IGNORED_BASENAMES = {".ds_store", "thumbs.db", "desktop.ini"}

DEFAULT_MAX_ZIP_FILES = 2000
DEFAULT_MAX_ZIP_UNCOMPRESSED_BYTES = 30 * 1024 * 1024  # 30 MB text cap


class ImportLimitError(ValueError):
    """Raised when an uploaded archive exceeds safety bounds or is malformed."""


@dataclass
class RawImportFile:
    filename: str
    content: bytes
    last_modified_ms: Optional[int] = None


def sanitize_archive_path(raw_path: str) -> Optional[str]:
    """Normalize a ZIP entry path and reject absolute paths, traversal, or system noise."""
    if not raw_path or raw_path.startswith(("/", "\\")) or (len(raw_path) >= 2 and raw_path[1] == ":"):
        return None
    normalized = raw_path.replace("\\", "/")
    if normalized.endswith("/"):
        return None
    parts = [part for part in normalized.split("/") if part and part != "."]
    if not parts or any(part == ".." for part in parts):
        return None
    clean = posixpath.normpath("/".join(parts))
    if clean == "." or clean.startswith("../"):
        return None
    lowered = clean.lower()
    if any(lowered.startswith(prefix) or f"/{prefix}" in lowered for prefix in IGNORED_PREFIXES):
        return None
    basename = PurePosixPath(lowered).name
    if basename in IGNORED_BASENAMES or basename.startswith("._"):
        return None
    return clean


def _zip_datetime_to_ms(date_time: tuple[int, int, int, int, int, int]) -> Optional[int]:
    try:
        year, month, day, hour, minute, second = date_time
        if year < 2000 or year > 2100:
            return None
        dt = datetime(year, month, day, hour, minute, second, tzinfo=timezone.utc)
        return int(dt.timestamp() * 1000)
    except ValueError:
        return None


def extract_text_entries_from_zip(
    zip_bytes: bytes,
    *,
    max_files: int = DEFAULT_MAX_ZIP_FILES,
    max_total_bytes: int = DEFAULT_MAX_ZIP_UNCOMPRESSED_BYTES,
) -> list[RawImportFile]:
    """Safely extract supported text/markdown/json/csv files from a ZIP archive."""
    if not zip_bytes:
        return []
    try:
        zf_ctx = zipfile.ZipFile(io.BytesIO(zip_bytes), "r")
    except zipfile.BadZipFile as exc:
        raise ImportLimitError("Uploaded ZIP archive is invalid or corrupted.") from exc

    extracted: list[RawImportFile] = []
    total_bytes = 0
    seen_files = 0

    with zf_ctx as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            clean_path = sanitize_archive_path(info.filename)
            if not clean_path:
                continue

            ext = PurePosixPath(clean_path.lower()).suffix
            if ext not in TEXT_EXTENSIONS:
                continue

            seen_files += 1
            if seen_files > max_files:
                raise ImportLimitError(
                    f"Archive contains more than {max_files} supported files."
                )

            if info.file_size > max_total_bytes or total_bytes + info.file_size > max_total_bytes:
                raise ImportLimitError(
                    "Archive text content exceeds the maximum allowed size."
                )

            # Guard against spoofed ZIP headers by bounding actual bytes read.
            remaining = max_total_bytes - total_bytes
            with zf.open(info, "r") as handle:
                payload = handle.read(remaining + 1)
            if len(payload) > remaining:
                raise ImportLimitError(
                    "Archive text content exceeds the maximum allowed size."
                )
            total_bytes += len(payload)

            extracted.append(
                RawImportFile(
                    filename=clean_path,
                    content=payload,
                    last_modified_ms=_zip_datetime_to_ms(info.date_time),
                )
            )

    return extracted
