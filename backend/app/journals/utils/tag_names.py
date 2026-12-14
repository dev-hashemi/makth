from unicodedata import category


def valid_tag_characters(tag: str) -> bool:
    """Allow combining marks and the Persian half-space in addition to legacy tag characters."""
    return bool(tag) and all(
        char.isalnum() or char.isspace() or char in "_-\u200c" or category(char).startswith("M")
        for char in tag
    )
