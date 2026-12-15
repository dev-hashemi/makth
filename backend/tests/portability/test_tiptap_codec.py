import pytest

from app.echo.passages import eligible
from app.journals.utils.tiptap_parser import extract_text_from_tiptap_json
from app.portability.tiptap_codec import markdown_to_tiptap, tiptap_to_markdown

ALLOWED_NODES = {
    "doc",
    "paragraph",
    "heading",
    "blockquote",
    "bulletList",
    "orderedList",
    "listItem",
    "codeBlock",
    "horizontalRule",
    "hardBreak",
    "text",
}
ALLOWED_MARKS = {"bold", "italic", "strike", "code", "link"}


def _collect_types(node: dict) -> tuple[set[str], set[str]]:
    nodes: set[str] = set()
    marks: set[str] = set()
    if "type" in node:
        nodes.add(node["type"])
    for m in node.get("marks", []):
        if "type" in m:
            marks.add(m["type"])
    for child in node.get("content", []):
        cn, cm = _collect_types(child)
        nodes |= cn
        marks |= cm
    return nodes, marks


def test_empty_markdown_produces_empty_doc():
    ast = markdown_to_tiptap("   \n\n  ")
    assert ast == {"type": "doc", "content": []}
    assert tiptap_to_markdown(ast) == ""


def test_headings_clamped_and_inline_marks_preserved():
    md = (
        "# Heading One\n\n"
        "#### Deep Heading\n\n"
        "A paragraph with **bold**, *italic*, ~~strike~~, `inline`, "
        "and [link](https://example.com) plus [bad](javascript:alert(1)) and [rel](Page%20abc.md).\n"
    )
    ast = markdown_to_tiptap(md)
    nodes, marks = _collect_types(ast)
    assert nodes <= ALLOWED_NODES
    assert marks <= ALLOWED_MARKS

    headings = [n for n in ast["content"] if n["type"] == "heading"]
    assert [h["attrs"]["level"] for h in headings] == [1, 3]

    # Only https://example.com should produce a link mark; relative and javascript: links must not
    link_hrefs = [
        m["attrs"]["href"]
        for block in ast["content"]
        for node in block.get("content", [])
        for m in node.get("marks", [])
        if m.get("type") == "link"
    ]
    assert link_hrefs == ["https://example.com"]

    serialized = tiptap_to_markdown(ast)
    assert "[link](https://example.com)" in serialized
    assert "**bold**" in serialized
    assert "*italic*" in serialized
    assert "~~strike~~" in serialized
    assert "`inline`" in serialized


def test_lists_blockquotes_codeblocks_and_rules():
    md = (
        "> Quoted reflection\n\n"
        "- first\n"
        "- [x] done item\n"
        "- [ ] todo item\n\n"
        "1. step one\n"
        "2. step two\n\n"
        "```python\nx = 1\n```\n\n"
        "---\n"
    )
    ast = markdown_to_tiptap(md)
    nodes, marks = _collect_types(ast)
    assert nodes <= ALLOWED_NODES
    assert marks <= ALLOWED_MARKS

    text = extract_text_from_tiptap_json(ast)
    assert "Quoted reflection" in text
    assert "[x] done item" in text
    assert "[ ] todo item" in text
    assert "x = 1" in text
    # Echo's eligible() relies on sequential block matching inside content_text
    assert eligible(text, ast) == text

    back = tiptap_to_markdown(ast)
    assert "> Quoted reflection" in back
    assert "1. step one" in back
    assert "```python" in back
    assert "---" in back


def test_unsupported_images_and_wikilinks_degrade_cleanly():
    md = "Saw ![sunset](media/sunset.jpg) and read [[Weekly Review|last week]] and [[Ideas]]."
    ast = markdown_to_tiptap(md)
    nodes, _ = _collect_types(ast)
    assert nodes <= ALLOWED_NODES
    text = extract_text_from_tiptap_json(ast)
    assert "[Attachment: sunset]" in text
    assert "last week" in text
    assert "Ideas" in text
    assert "[[" not in text


def test_rtl_and_persian_round_trip():
    md = "# یادداشت امروز\n\nامروز درباره #آرامش فکر کردم."
    ast = markdown_to_tiptap(md)
    text = extract_text_from_tiptap_json(ast)
    assert "یادداشت امروز" in text
    assert "#آرامش" in text
    assert eligible(text, ast) == text
    assert "# یادداشت امروز" in tiptap_to_markdown(ast)


def test_tiptap_to_markdown_falls_back_to_content_text_when_doc_empty():
    md = tiptap_to_markdown({"type": "doc", "content": []}, fallback_text="Legacy plain note")
    assert md == "Legacy plain note"
