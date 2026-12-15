from datetime import datetime, timezone

from app.portability.date_extractor import extract_entry_date


def test_extract_date_prefers_structured_timestamp():
    dt, source = extract_entry_date(
        structured_value="2024-06-15T18:30:00+03:30",
        frontmatter={"date": "2020-01-01"},
        filename="2019-01-01.md",
    )
    assert source == "metadata"
    assert dt == datetime(2024, 6, 15, 15, 0, 0, tzinfo=timezone.utc)


def test_extract_date_from_google_keep_microseconds():
    # 2023-10-25T02:13:20Z -> 1698200000 seconds
    dt, source = extract_entry_date(structured_usec=1_698_200_000_000_000)
    assert source == "metadata"
    assert dt == datetime(2023, 10, 25, 2, 13, 20, tzinfo=timezone.utc)


def test_extract_date_from_frontmatter():
    dt, source = extract_entry_date(
        frontmatter={"created": "2023-08-04 09:15:00"},
        filename="random-note.md",
    )
    assert source == "frontmatter"
    assert dt.year == 2023 and dt.month == 8 and dt.day == 4


def test_extract_date_from_filename_variants():
    for fname, expected in [
        ("2024-03-15.md", (2024, 3, 15)),
        ("2024-03-15 - Morning walk.md", (2024, 3, 15)),
        ("journal_2022_11_02.txt", (2022, 11, 2)),
        ("20210709-thoughts.md", (2021, 7, 9)),
        ("March 5, 2024.md", (2024, 3, 5)),
    ]:
        dt, source = extract_entry_date(filename=fname)
        assert source == "filename", fname
        assert (dt.year, dt.month, dt.day) == expected


def test_invalid_filename_date_does_not_crash():
    dt, source = extract_entry_date(filename="2024-99-99-broken.md", fallback_mtime_ms=1_700_000_000_000)
    assert source == "file_mtime"
    assert dt.year == 2023


def test_extract_date_from_heading_and_fallback():
    dt, source = extract_entry_date(filename="untitled.md", first_line="# 2023-12-01")
    assert source == "heading"
    assert (dt.year, dt.month, dt.day) == (2023, 12, 1)

    dt2, source2 = extract_entry_date(filename="untitled.md", first_line="Just some thoughts")
    assert source2 == "fallback_now"
    assert dt2.tzinfo == timezone.utc
