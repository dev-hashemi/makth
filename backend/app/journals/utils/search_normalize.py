import re
from typing import Optional

_CHAR_MAP = str.maketrans({
    "\u064A": "\u06CC",  # Arabic Yeh -> Persian Yeh
    "\u0643": "\u06A9",  # Arabic Kaf -> Persian Keheh
    "\u200C": " ",       # ZWNJ -> space
    "\u0660": "0", "\u0661": "1", "\u0662": "2", "\u0663": "3", "\u0664": "4",
    "\u0665": "5", "\u0666": "6", "\u0667": "7", "\u0668": "8", "\u0669": "9",
    "\u06F0": "0", "\u06F1": "1", "\u06F2": "2", "\u06F3": "3", "\u06F4": "4",
    "\u06F5": "5", "\u06F6": "6", "\u06F7": "7", "\u06F8": "8", "\u06F9": "9",
})

_STRIP_RE = re.compile(r"[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]")


def normalize_search_text(text: str) -> str:
    """Normalize Persian/Arabic/Latin text for search matching without altering stored prose."""
    if not text:
        return ""
    return _STRIP_RE.sub("", text).translate(_CHAR_MAP).lower()


def build_journal_search_text(title: Optional[str], content_text: str) -> str:
    """Combine normalized journal title and plain-text content for Mongo search."""
    parts = [normalize_search_text(title or ""), normalize_search_text(content_text or "")]
    return "\n".join(part for part in parts if part)
