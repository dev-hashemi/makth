import re
from datetime import date, datetime, timezone
from pathlib import PurePosixPath
from typing import Any, Optional

from app.portability.schemas import DateSource

MIN_YEAR = 1990
MAX_YEAR = 2100

NOTION_SUFFIX_RE = re.compile(r"\s+[0-9a-fA-F]{32}$")
ISO_DATE_RE = re.compile(r"(?<!\d)(\d{4})[-_](\d{1,2})[-_](\d{1,2})(?!\d)")
COMPACT_DATE_RE = re.compile(r"(?:^|[^0-9a-fA-F])(\d{4})(\d{2})(\d{2})(?:$|[^0-9a-fA-F])")
MONTH_NAME_RE = re.compile(
    r"\b("
    r"January|February|March|April|May|June|July|August|September|October|November|December|"
    r"Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec"
    r")\s+(\d{1,2}),?\s+(\d{4})\b",
    re.IGNORECASE,
)

STRING_FORMATS = (
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%d %H:%M",
    "%Y-%m-%d",
    "%Y/%m/%d %H:%M:%S",
    "%Y/%m/%d",
    "%B %d, %Y",
    "%B %d %Y",
    "%b %d, %Y",
    "%b %d %Y",
    "%d %B %Y",
    "%d %b %Y",
)

FRONTMATTER_DATE_KEYS = (
    "created_at",
    "created",
    "creation_date",
    "date",
    "timestamp",
    "updated_at",
)


def _in_valid_range(dt: datetime) -> bool:
    return MIN_YEAR <= dt.year <= MAX_YEAR


def _to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def parse_date_value(value: Any) -> Optional[datetime]:
    """Parse a datetime, date, epoch numeric, or common date string into UTC."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, datetime):
        utc_dt = _to_utc(value)
        return utc_dt if _in_valid_range(utc_dt) else None
    if isinstance(value, date):
        dt = datetime(value.year, value.month, value.day, tzinfo=timezone.utc)
        return dt if _in_valid_range(dt) else None
    if isinstance(value, (int, float)):
        ts = float(value)
        if ts >= 1e14:
            ts /= 1_000_000.0
        elif ts >= 1e11:
            ts /= 1_000.0
        try:
            dt = datetime.fromtimestamp(ts, tz=timezone.utc)
            return dt if _in_valid_range(dt) else None
        except (OSError, OverflowError, ValueError):
            return None
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return None
        iso_candidate = raw[:-1] + "+00:00" if raw.endswith("Z") else raw
        try:
            parsed = _to_utc(datetime.fromisoformat(iso_candidate))
            return parsed if _in_valid_range(parsed) else None
        except ValueError:
            pass
        # Normalize 'Sept' for Python strptime %b
        normalized_month = re.sub(r"\bSept\b", "Sep", raw, flags=re.IGNORECASE)
        for fmt in STRING_FORMATS:
            try:
                parsed = _to_utc(datetime.strptime(normalized_month, fmt))
                if _in_valid_range(parsed):
                    return parsed
            except ValueError:
                continue
    return None


def strip_notion_id_suffix(stem: str) -> str:
    return NOTION_SUFFIX_RE.sub("", stem).strip()


def _extract_date_from_text_pattern(text: str) -> Optional[datetime]:
    if not text:
        return None
    cleaned = strip_notion_id_suffix(text)
    for match in ISO_DATE_RE.finditer(cleaned):
        year, month, day = map(int, match.groups())
        try:
            dt = datetime(year, month, day, tzinfo=timezone.utc)
            if _in_valid_range(dt):
                return dt
        except ValueError:
            continue

    for match in COMPACT_DATE_RE.finditer(cleaned):
        year, month, day = map(int, match.groups())
        try:
            dt = datetime(year, month, day, tzinfo=timezone.utc)
            if _in_valid_range(dt):
                return dt
        except ValueError:
            continue

    month_match = MONTH_NAME_RE.search(cleaned)
    if month_match:
        return parse_date_value(month_match.group(0))
    return None


def extract_entry_date(
    *,
    structured_value: Any = None,
    structured_usec: Optional[int] = None,
    frontmatter: Optional[dict[str, Any]] = None,
    filename: Optional[str] = None,
    first_line: Optional[str] = None,
    fallback_mtime_ms: Optional[int] = None,
) -> tuple[datetime, DateSource]:
    """Resolve an entry creation timestamp using a deterministic source priority."""
    if structured_usec is not None:
        dt = parse_date_value(structured_usec)
        if dt is not None:
            return dt, "metadata"

    if structured_value is not None:
        dt = parse_date_value(structured_value)
        if dt is not None:
            return dt, "metadata"

    if frontmatter:
        lowered = {str(k).lower(): v for k, v in frontmatter.items()}
        for key in FRONTMATTER_DATE_KEYS:
            if key in lowered:
                dt = parse_date_value(lowered[key])
                if dt is not None:
                    return dt, "frontmatter"

    if filename:
        stem = PurePosixPath(filename.replace("\\", "/")).stem
        dt = _extract_date_from_text_pattern(stem)
        if dt is not None:
            return dt, "filename"

    if first_line:
        candidate = first_line.lstrip("#").strip()
        dt = parse_date_value(candidate) or _extract_date_from_text_pattern(candidate)
        if dt is not None and len(candidate) <= 40:
            return dt, "heading"

    if fallback_mtime_ms is not None:
        dt = parse_date_value(fallback_mtime_ms)
        if dt is not None:
            return dt, "file_mtime"

    return datetime.now(timezone.utc), "fallback_now"
