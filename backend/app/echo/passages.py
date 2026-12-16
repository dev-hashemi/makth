"""Offsets are Unicode code points in Journal.content_text, never editor positions."""

import importlib.util
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import pysbd
from tiktoken import Encoding
from tiktoken.load import load_tiktoken_bpe

from app.journals.utils.tiptap_parser import extract_text_from_tiptap_json


@dataclass(frozen=True)
class Span:
    start: int
    end: int

    def read(self, text):
        return text[self.start : self.end]


@dataclass(frozen=True)
class Passage(Span):
    sentences: tuple[Span, ...]


@lru_cache
def encoder():
    # Use LiteLLM's bundled cl100k ranks without a network download.
    path = (
        Path(importlib.util.find_spec("litellm").origin).parent
        / "litellm_core_utils/tokenizers/9b5ad71b2ce5302211f9c61530b329a4922fc6a4"
    )
    ranks = load_tiktoken_bpe(str(path))
    return Encoding(
        "echo",
        pat_str=r"""'(?i:[sdmt]|ll|ve|re)|[^\r\n\p{L}\p{N}]?+\p{L}++|\p{N}{1,3}| ?[^\s\p{L}\p{N}]++[\r\n]*+|\s++$|\s*[\r\n]|\s+(?!\S)|\s""",
        mergeable_ranks=ranks,
        special_tokens={},
    )


def tokens(text):
    return len(encoder().encode_ordinary(text))


def eligible(text, doc):
    # Mask with spaces so offsets into canonical text remain valid.
    blocks = doc.get("content", [])
    cursor = 0
    for node in blocks:
        part = extract_text_from_tiptap_json(node).strip()
        if not part:
            continue
        pos = text.find(part, cursor)
        if pos < 0:
            return ""
        cursor = pos + len(part)
        if (node.get("attrs") or {}).get("echoSource"):
            text = text[:pos] + " " * len(part) + text[cursor:]
    return text


def bounded(text, start, end, limit):
    while start < end:
        if text[start].isspace():
            start += 1
            continue
        # Bound tokenization work even for unpunctuated text.
        stop = min(end, start + limit * 10)
        if tokens(text[start:stop]) > limit:
            lo, hi = start + 1, stop
            while lo < hi:
                mid = (lo + hi + 1) // 2
                if tokens(text[start:mid]) <= limit:
                    lo = mid
                else:
                    hi = mid - 1
            stop = lo
        if stop < end:
            boundary = max(text.rfind(ch, (start + stop) // 2, stop) for ch in " ,;،")
            if boundary > start:
                stop = boundary + 1
        yield Span(start, start + len(text[start:stop].rstrip()))
        start = stop


def split(text, target=80, maximum=160, mode="structure"):
    en_segmenter = pysbd.Segmenter(language="en", clean=False, char_span=True)
    fa_segmenter = None
    if mode == "paragraph":
        return [
            Passage(s.start, s.end, (s,))
            for line in re.finditer(r"[^\n]+", text)
            for s in bounded(text, line.start(), line.end(), 3000)
        ]
    if mode in ("whole", "fixed"):
        return [
            Passage(s.start, s.end, (s,))
            for s in bounded(text, 0, len(text), 128 if mode == "fixed" else 3000)
        ]
    parts = []
    for line in re.finditer(r"[^\n]+", text):
        raw_line = line.group()
        if not raw_line.strip():
            continue
        if re.search(r"[\u0600-\u06FF]", raw_line):
            if fa_segmenter is None:
                fa_segmenter = pysbd.Segmenter(language="fa", clean=False, char_span=True)
            segmenter = fa_segmenter
        else:
            segmenter = en_segmenter
        spans = []
        for item in segmenter.segment(raw_line):
            for span in bounded(
                text, line.start() + item.start, line.start() + item.end, maximum
            ):
                if spans and (
                    mode == "sentence"
                    or len(spans) >= 4
                    or tokens(text[spans[0].start : span.end]) > target
                ):
                    parts.append(Passage(spans[0].start, spans[-1].end, tuple(spans)))
                    spans = []
                spans.append(span)
        if spans:
            parts.append(Passage(spans[0].start, spans[-1].end, tuple(spans)))
    if mode != "structure":
        return parts
    grouped = []
    for p in parts:
        prev = grouped[-1] if grouped else None
        if (
            prev
            and text[prev.end : p.start] == "\n"
            and len(prev.sentences + p.sentences) <= 4
            and tokens(prev.read(text)) < 20
            and tokens(p.read(text)) < 20
            and tokens(text[prev.start : p.end]) <= target
        ):
            grouped[-1] = Passage(prev.start, p.end, prev.sentences + p.sentences)
        else:
            grouped.append(p)
    return grouped
