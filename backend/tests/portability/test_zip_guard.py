import io
import zipfile
import pytest

from app.portability.zip_guard import ImportLimitError, extract_text_entries_from_zip


def _make_zip(entries: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for path, payload in entries.items():
            zf.writestr(path, payload)
    return buf.getvalue()


def test_zip_guard_ignores_traversal_and_system_files():
    z = _make_zip({
        "../../etc/passwd": b"root:x:0:0",
        "/abs/path.md": b"Absolute",
        "__MACOSX/._note.md": b"appledouble",
        ".obsidian/workspace.json": b"{}",
        ".DS_Store": b"\x00\x01",
        "valid/2024-01-01.md": b"Valid entry",
    })
    files = extract_text_entries_from_zip(z)
    names = [f.filename for f in files]
    assert names == ["valid/2024-01-01.md"]


def test_zip_guard_rejects_uncompressed_bomb():
    # Create a highly compressible payload exceeding max_total_bytes
    z = _make_zip({"huge.md": b"a" * 200_000})
    with pytest.raises(ImportLimitError):
        extract_text_entries_from_zip(z, max_total_bytes=50_000)


def test_zip_guard_rejects_too_many_files():
    z = _make_zip({f"n{i}.md": b"hi" for i in range(15)})
    with pytest.raises(ImportLimitError):
        extract_text_entries_from_zip(z, max_files=10)
