import posixpath
import re
from typing import Any, Optional

from markdown_it import MarkdownIt
from markdown_it.token import Token

WIKILINK_EMBED_RE = re.compile(r"!\[\[([^\]]+)\]\]")
WIKILINK_RE = re.compile(r"\[\[([^\]]+)\]\]")
TASK_PREFIX_RE = re.compile(r"^\[([ xX])\]\s+(.*)$", re.DOTALL)
ALLOWED_HREF_RE = re.compile(r"^(?:https?://|mailto:)", re.IGNORECASE)

_MD_PARSER = MarkdownIt("commonmark", {"html": False}).enable(["strikethrough", "table"])
_TXT_PARSER = MarkdownIt("commonmark", {"html": False, "breaks": True}).enable(["strikethrough"])


def _safe_href(raw_href: str) -> Optional[str]:
    href = raw_href.strip()
    if ALLOWED_HREF_RE.match(href):
        return href
    return None


def _replace_wikilinks(text: str) -> str:
    def _embed_sub(match: re.Match[str]) -> str:
        inner = match.group(1).strip()
        target = inner.split("|", 1)[-1].strip()
        name = posixpath.basename(target) or target
        return f"[Attachment: {name}]"

    def _link_sub(match: re.Match[str]) -> str:
        inner = match.group(1).strip()
        if "|" in inner:
            return inner.split("|", 1)[1].strip()
        return inner.split("#", 1)[0].strip() or inner

    text = WIKILINK_EMBED_RE.sub(_embed_sub, text)
    return WIKILINK_RE.sub(_link_sub, text)


def _merge_text_nodes(nodes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    merged: list[dict[str, Any]] = []
    for node in nodes:
        if node.get("type") == "text":
            if not node.get("text"):
                continue
            if (
                merged
                and merged[-1].get("type") == "text"
                and merged[-1].get("marks", []) == node.get("marks", [])
            ):
                merged[-1]["text"] += node["text"]
                continue
        merged.append(node)
    return merged


def _tokens_to_inline(children: Optional[list[Token]]) -> list[dict[str, Any]]:
    if not children:
        return []
    nodes: list[dict[str, Any]] = []
    mark_stack: list[dict[str, Any]] = []
    i = 0
    while i < len(children):
        tok = children[i]
        t = tok.type
        if t == "text":
            cleaned = _replace_wikilinks(tok.content)
            if cleaned:
                node: dict[str, Any] = {"type": "text", "text": cleaned}
                if mark_stack:
                    node["marks"] = [dict(m) for m in mark_stack]
                nodes.append(node)
        elif t == "code_inline":
            if tok.content:
                marks = [dict(m) for m in mark_stack] + [{"type": "code"}]
                nodes.append({"type": "text", "text": tok.content, "marks": marks})
        elif t == "softbreak":
            nodes.append({"type": "text", "text": " "})
        elif t == "hardbreak":
            nodes.append({"type": "hardBreak"})
        elif t == "strong_open":
            mark_stack.append({"type": "bold"})
        elif t == "strong_close":
            mark_stack = [m for m in mark_stack if m["type"] != "bold"]
        elif t == "em_open":
            mark_stack.append({"type": "italic"})
        elif t == "em_close":
            mark_stack = [m for m in mark_stack if m["type"] != "italic"]
        elif t == "s_open":
            mark_stack.append({"type": "strike"})
        elif t == "s_close":
            mark_stack = [m for m in mark_stack if m["type"] != "strike"]
        elif t == "link_open":
            href = _safe_href(str(tok.attrGet("href") or ""))
            if href:
                mark_stack.append({"type": "link", "attrs": {"href": href}})
            else:
                mark_stack.append({"type": "_ignored_link"})
        elif t == "link_close":
            for idx in range(len(mark_stack) - 1, -1, -1):
                if mark_stack[idx]["type"] in ("link", "_ignored_link"):
                    mark_stack.pop(idx)
                    break
        elif t == "image":
            alt = tok.content or "".join(c.content for c in (tok.children or []) if c.type == "text")
            src = str(tok.attrGet("src") or "")
            label = alt.strip() or posixpath.basename(src.split("?")[0]) or "image"
            text_val = f"[Attachment: {label}]"
            node = {"type": "text", "text": text_val}
            if mark_stack:
                node["marks"] = [dict(m) for m in mark_stack if m["type"] != "_ignored_link"]
            nodes.append(node)
        elif t in ("html_inline",):
            if tok.content:
                nodes.append({"type": "text", "text": tok.content})
        i += 1

    # Strip any internal placeholder mark before returning
    clean_nodes: list[dict[str, Any]] = []
    for n in nodes:
        if "marks" in n:
            real_marks = [m for m in n["marks"] if m["type"] != "_ignored_link"]
            if real_marks:
                n["marks"] = real_marks
            else:
                n.pop("marks", None)
        clean_nodes.append(n)
    return _merge_text_nodes(clean_nodes)


def _find_matching_close(tokens: list[Token], start: int, open_type: str, close_type: str) -> int:
    depth = 0
    for idx in range(start, len(tokens)):
        if tokens[idx].type == open_type:
            depth += 1
        elif tokens[idx].type == close_type:
            depth -= 1
            if depth == 0:
                return idx
    return len(tokens) - 1


def _table_tokens_to_paragraphs(tokens: list[Token]) -> list[dict[str, Any]]:
    rows: list[list[str]] = []
    current_row: list[str] = []
    in_cell = False
    cell_parts: list[str] = []
    for tok in tokens:
        if tok.type == "tr_open":
            current_row = []
        elif tok.type in ("th_open", "td_open"):
            in_cell = True
            cell_parts = []
        elif tok.type == "inline" and in_cell:
            inline_nodes = _tokens_to_inline(tok.children)
            cell_parts.append("".join(n.get("text", "") for n in inline_nodes if n.get("type") == "text"))
        elif tok.type in ("th_close", "td_close"):
            in_cell = False
            current_row.append("".join(cell_parts).strip())
        elif tok.type == "tr_close":
            if any(current_row):
                rows.append(current_row)

    paragraphs: list[dict[str, Any]] = []
    for row in rows:
        line = " | ".join(row).strip()
        if line:
            paragraphs.append({"type": "paragraph", "content": [{"type": "text", "text": line}]})
    return paragraphs


def _parse_block_slice(tokens: list[Token]) -> list[dict[str, Any]]:
    blocks: list[dict[str, Any]] = []
    i = 0
    while i < len(tokens):
        tok = tokens[i]
        t = tok.type

        if t == "paragraph_open":
            end = _find_matching_close(tokens, i, "paragraph_open", "paragraph_close")
            inline_tok = next((x for x in tokens[i + 1 : end] if x.type == "inline"), None)
            inline_nodes = _tokens_to_inline(inline_tok.children if inline_tok else None)
            if inline_nodes:
                blocks.append({"type": "paragraph", "content": inline_nodes})
            i = end + 1

        elif t == "heading_open":
            end = _find_matching_close(tokens, i, "heading_open", "heading_close")
            level = min(3, max(1, int(tok.tag[1:]))) if len(tok.tag) > 1 and tok.tag[1:].isdigit() else 1
            inline_tok = next((x for x in tokens[i + 1 : end] if x.type == "inline"), None)
            inline_nodes = _tokens_to_inline(inline_tok.children if inline_tok else None)
            if inline_nodes:
                blocks.append({
                    "type": "heading",
                    "attrs": {"level": level},
                    "content": inline_nodes,
                })
            i = end + 1

        elif t == "blockquote_open":
            end = _find_matching_close(tokens, i, "blockquote_open", "blockquote_close")
            inner = _parse_block_slice(tokens[i + 1 : end])
            if inner:
                blocks.append({"type": "blockquote", "content": inner})
            i = end + 1

        elif t in ("bullet_list_open", "ordered_list_open"):
            close_type = "bullet_list_close" if t == "bullet_list_open" else "ordered_list_close"
            end = _find_matching_close(tokens, i, t, close_type)
            items = _parse_list_items(tokens[i + 1 : end])
            if items:
                node_type = "bulletList" if t == "bullet_list_open" else "orderedList"
                list_node: dict[str, Any] = {"type": node_type, "content": items}
                if node_type == "orderedList":
                    start_attr = tok.attrGet("start")
                    if start_attr is not None and str(start_attr).isdigit() and int(start_attr) != 1:
                        list_node["attrs"] = {"start": int(start_attr)}
                blocks.append(list_node)
            i = end + 1

        elif t in ("fence", "code_block"):
            code_text = tok.content.rstrip("\n")
            node: dict[str, Any] = {"type": "codeBlock"}
            info = (tok.info or "").strip().split()[0] if getattr(tok, "info", "") else ""
            if info:
                node["attrs"] = {"language": info}
            if code_text:
                node["content"] = [{"type": "text", "text": code_text}]
            blocks.append(node)
            i += 1

        elif t == "hr":
            blocks.append({"type": "horizontalRule"})
            i += 1

        elif t == "table_open":
            end = _find_matching_close(tokens, i, "table_open", "table_close")
            blocks.extend(_table_tokens_to_paragraphs(tokens[i : end + 1]))
            i = end + 1

        elif t == "html_block":
            raw_line = tok.content.strip()
            if raw_line:
                blocks.append({"type": "paragraph", "content": [{"type": "text", "text": raw_line}]})
            i += 1

        else:
            i += 1
    return blocks


def _parse_list_items(tokens: list[Token]) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    i = 0
    while i < len(tokens):
        if tokens[i].type == "list_item_open":
            end = _find_matching_close(tokens, i, "list_item_open", "list_item_close")
            inner = _parse_block_slice(tokens[i + 1 : end])
            if not inner:
                inner = [{"type": "paragraph"}]
            items.append({"type": "listItem", "content": inner})
            i = end + 1
        else:
            i += 1
    return items


def markdown_to_tiptap(md_text: str, *, plain_text: bool = False) -> dict[str, Any]:
    """Convert Markdown or plain text into a StarterKit-compatible Tiptap AST."""
    if not md_text or not md_text.strip():
        return {"type": "doc", "content": []}

    if plain_text:
        blocks: list[dict[str, Any]] = []
        for para in re.split(r"\r?\n\s*\r?\n", md_text.strip()):
            lines = para.splitlines()
            inline: list[dict[str, Any]] = []
            for idx, line in enumerate(lines):
                if idx > 0:
                    inline.append({"type": "hardBreak"})
                if line:
                    inline.append({"type": "text", "text": line})
            if inline:
                blocks.append({"type": "paragraph", "content": inline})
        return {"type": "doc", "content": blocks}

    tokens = _MD_PARSER.parse(md_text)
    blocks = _parse_block_slice(tokens)
    return {"type": "doc", "content": blocks}


def _wrap_mark_preserving_spaces(text: str, prefix: str, suffix: str) -> str:
    if not text:
        return ""
    leading = len(text) - len(text.lstrip(" "))
    trailing = len(text) - len(text.rstrip(" "))
    core = text[leading : len(text) - trailing if trailing else len(text)]
    if not core:
        return text
    return f"{' ' * leading}{prefix}{core}{suffix}{' ' * trailing}"


def _serialize_inline(nodes: list[dict[str, Any]]) -> str:
    parts: list[str] = []
    for node in nodes:
        ntype = node.get("type")
        if ntype == "hardBreak":
            parts.append("  \n")
            continue
        if ntype != "text":
            continue
        text = str(node.get("text", ""))
        if not text:
            continue
        marks = node.get("marks") or []
        mark_types = {m.get("type"): m for m in marks if isinstance(m, dict)}
        if "code" in mark_types:
            fence = "``" if "`" in text else "`"
            pad = " " if text.startswith("`") or text.endswith("`") else ""
            out = f"{fence}{pad}{text}{pad}{fence}"
        else:
            out = text
            if "bold" in mark_types:
                out = _wrap_mark_preserving_spaces(out, "**", "**")
            if "italic" in mark_types:
                out = _wrap_mark_preserving_spaces(out, "*", "*")
            if "strike" in mark_types:
                out = _wrap_mark_preserving_spaces(out, "~~", "~~")
        if "link" in mark_types:
            href = str((mark_types["link"].get("attrs") or {}).get("href") or "")
            if href:
                out = f"[{out}]({href})"
        parts.append(out)
    return "".join(parts)


def _serialize_blocks(blocks: list[dict[str, Any]]) -> list[str]:
    rendered: list[str] = []
    for node in blocks:
        ntype = node.get("type")
        content = node.get("content") or []
        if ntype == "paragraph":
            rendered.append(_serialize_inline(content))
        elif ntype == "heading":
            level = min(3, max(1, int((node.get("attrs") or {}).get("level", 1))))
            rendered.append(f"{'#' * level} {_serialize_inline(content)}")
        elif ntype == "blockquote":
            inner_lines = "\n\n".join(_serialize_blocks(content)).splitlines()
            if inner_lines:
                rendered.append("\n".join(f"> {line}" if line else ">" for line in inner_lines))
        elif ntype in ("bulletList", "orderedList"):
            start = int((node.get("attrs") or {}).get("start", 1))
            item_lines: list[str] = []
            for idx, item in enumerate(content):
                if item.get("type") != "listItem":
                    continue
                prefix = "- " if ntype == "bulletList" else f"{start + idx}. "
                indent = " " * len(prefix)
                item_body = "\n\n".join(_serialize_blocks(item.get("content") or []))
                lines = item_body.splitlines() or [""]
                item_lines.append(prefix + lines[0])
                for extra in lines[1:]:
                    item_lines.append((indent + extra) if extra else "")
            if item_lines:
                rendered.append("\n".join(item_lines))
        elif ntype == "codeBlock":
            lang = str((node.get("attrs") or {}).get("language") or "")
            code_text = "".join(
                str(c.get("text", "")) for c in content if isinstance(c, dict) and c.get("type") == "text"
            )
            fence = "````" if "```" in code_text else "```"
            rendered.append(f"{fence}{lang}\n{code_text}\n{fence}")
        elif ntype == "horizontalRule":
            rendered.append("---")
    return [block for block in rendered if block != ""]


def tiptap_to_markdown(content_json: Optional[dict[str, Any]], fallback_text: str = "") -> str:
    """Serialize a Tiptap AST document into clean GitHub-flavored Markdown."""
    if not content_json or not isinstance(content_json, dict):
        return fallback_text.strip()
    blocks = content_json.get("content")
    if not isinstance(blocks, list) or not blocks:
        return fallback_text.strip()
    serialized = "\n\n".join(_serialize_blocks(blocks)).strip()
    return serialized if serialized else fallback_text.strip()
