import io
import json
import zipfile

from app.journals.utils.tag_names import valid_tag_characters
from app.journals.utils.tiptap_parser import extract_text_from_tiptap_json
from app.portability.adapters import RawImportFile, parse_import_files
from app.portability.schemas import ImportOptions


def _make_zip(entries: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for path, payload in entries.items():
            zf.writestr(path, payload)
    return buf.getvalue()


def test_markdown_with_frontmatter_and_inline_tags():
    md = (
        "---\n"
        "title: Quiet Morning\n"
        "date: 2024-04-02\n"
        "tags:\n"
        "  - work/deep-focus\n"
        "  - Reflections!\n"
        "---\n\n"
        "Started the day slowly #gratitude #صبح_بخیر #خانه‌ام\n\n"
        "```\n#not_a_tag\n```\n"
    ).encode("utf-8")

    result = parse_import_files([RawImportFile(filename="note.md", content=md)])
    assert len(result.entries) == 1
    entry = result.entries[0]
    assert entry.title == "Quiet Morning"
    assert entry.created_at.year == 2024 and entry.created_at.month == 4 and entry.created_at.day == 2
    assert "work-deep-focus" in entry.tags
    assert "reflections" in entry.tags
    assert "gratitude" in entry.tags
    assert "خانه‌ام" in entry.tags
    assert "not_a_tag" not in entry.tags
    for tag in entry.tags:
        assert valid_tag_characters(tag)


def test_notion_zip_strips_hex_id_skips_csv_and_media():
    zip_bytes = _make_zip({
        "Export/Daily Note a1b2c3d4e5f678901234567890abcdef.md": b"Thought about boundaries today.",
        "Export/Daily Note a1b2c3d4e5f678901234567890abcdef/photo.png": b"\x89PNG\r\n\x1a\n",
        "Export/Tasks 00112233445566778899aabbccddeeff.csv": b"Name,Status\nBuy milk,Done\n",
    })

    result = parse_import_files([RawImportFile(filename="notion.zip", content=zip_bytes)])
    assert "notion" in result.detected_sources
    assert len(result.entries) == 1
    assert result.entries[0].title == "Daily Note"
    assert "Thought about boundaries today." in extract_text_from_tiptap_json(result.entries[0].content_json)

    # With include_notion_csv=True, CSV rows become entries too
    result_with_csv = parse_import_files(
        [RawImportFile(filename="notion.zip", content=zip_bytes)],
        options=ImportOptions(include_notion_csv=True),
    )
    assert len(result_with_csv.entries) == 2


def test_google_keep_takeout_json():
    active_note = {
        "title": "Late night note",
        "textContent": "Why do I overcommit?",
        "labels": [{"name": "Self Reflection"}, {"name": "Work"}],
        "createdTimestampUsec": 1_698_200_000_000_000,
        "isTrashed": False,
        "isArchived": False,
        "attachments": [{"filePath": "sketch.png", "mimetype": "image/png"}],
    }
    checklist_note = {
        "title": "Packing",
        "listContent": [
            {"text": "Notebook", "isChecked": True},
            {"text": "Pen", "isChecked": False},
        ],
        "createdTimestampUsec": 1_698_300_000_000_000,
        "isTrashed": False,
    }
    trashed_note = {
        "title": "Trash",
        "textContent": "Should be ignored",
        "isTrashed": True,
        "createdTimestampUsec": 1_698_400_000_000_000,
    }
    zip_bytes = _make_zip({
        "Takeout/Keep/note1.json": json.dumps(active_note).encode(),
        "Takeout/Keep/note1.html": b"<html>ignored companion</html>",
        "Takeout/Keep/note2.json": json.dumps(checklist_note).encode(),
        "Takeout/Keep/trashed.json": json.dumps(trashed_note).encode(),
    })

    result = parse_import_files([RawImportFile(filename="takeout.zip", content=zip_bytes)])
    assert "google_keep" in result.detected_sources
    assert len(result.entries) == 2
    titles = {e.title for e in result.entries}
    assert titles == {"Late night note", "Packing"}
    first = next(e for e in result.entries if e.title == "Late night note")
    assert "self-reflection" in first.tags
    assert "work" in first.tags
    assert "[Attachment: sketch.png]" in extract_text_from_tiptap_json(first.content_json)
    checklist = next(e for e in result.entries if e.title == "Packing")
    assert "[x] Notebook" in extract_text_from_tiptap_json(checklist.content_json)


def test_day_one_json_adapter():
    dayone = {
        "metadata": {"version": "1.0"},
        "entries": [
            {
                "uuid": "B81B4372F2944C319808E585148C7E83",
                "creationDate": "2024-02-10T08:15:00Z",
                "text": "# Rainy Day\n\nI noticed something today\\. ![](dayone-moment://ABC123)",
                "tags": ["Weather", "Journal"],
            }
        ],
    }
    result = parse_import_files([
        RawImportFile(filename="Journal.json", content=json.dumps(dayone).encode())
    ])
    assert "day_one" in result.detected_sources
    assert len(result.entries) == 1
    e = result.entries[0]
    assert e.client_id == "import:dayone:B81B4372F2944C319808E585148C7E83"
    assert e.tags == ["weather", "journal"]
    text = extract_text_from_tiptap_json(e.content_json)
    assert "today." in text
    assert "dayone-moment://" not in text
    assert "[Attachment: photo]" in text


def test_oversized_note_is_split_never_skipped():
    paragraph = ("Reflection sentence about persistence and growth. " * 25).strip()
    # Build ~62,000 chars across multiple paragraphs (> 50,000 limit)
    huge_md = "\n\n".join([paragraph] * 55)
    assert len(huge_md) > 55_000

    result = parse_import_files([
        RawImportFile(filename="2024-01-20 - Long Year Review.md", content=huge_md.encode())
    ])
    assert len(result.entries) >= 2
    assert result.skipped_empty == []
    assert result.failed == []
    assert result.entries[0].title == "Long Year Review (Part 1)"
    assert result.entries[1].title == "Long Year Review (Part 2)"
    assert result.entries[0].client_id != result.entries[1].client_id
    for part in result.entries:
        assert len(extract_text_from_tiptap_json(part.content_json)) <= 50_000
        assert part.created_at.year == 2024 and part.created_at.month == 1 and part.created_at.day == 20


def test_makth_json_round_trip_format():
    backup = {
        "schema_version": "1.0",
        "app": "makth",
        "exported_at": "2026-12-15T00:00:00Z",
        "entries": [
            {
                "id": "507f1f77bcf86cd799439011",
                "title": "Restored Entry",
                "content_json": {
                    "type": "doc",
                    "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Original voice"}]}],
                },
                "tags": ["pause"],
                "created_at": "2025-11-01T10:00:00Z",
                "updated_at": "2025-11-02T12:00:00Z",
            }
        ],
    }
    result = parse_import_files([
        RawImportFile(filename="makth-export.json", content=json.dumps(backup).encode())
    ])
    assert "makth_json" in result.detected_sources
    assert len(result.entries) == 1
    e = result.entries[0]
    assert e.client_id == "import:makth:507f1f77bcf86cd799439011"
    assert e.title == "Restored Entry"
    assert e.updated_at is not None and e.updated_at.day == 2
