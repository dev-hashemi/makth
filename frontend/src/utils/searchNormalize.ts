const CHAR_MAP: Record<string, string> = {
  '\u064A': '\u06CC', // Arabic Yeh -> Persian Yeh
  '\u0643': '\u06A9', // Arabic Kaf -> Persian Keheh
  '\u200C': ' ',      // ZWNJ -> space for word-boundary search matching
  '\u0660': '0', '\u0661': '1', '\u0662': '2', '\u0663': '3', '\u0664': '4',
  '\u0665': '5', '\u0666': '6', '\u0667': '7', '\u0668': '8', '\u0669': '9',
  '\u06F0': '0', '\u06F1': '1', '\u06F2': '2', '\u06F3': '3', '\u06F4': '4',
  '\u06F5': '5', '\u06F6': '6', '\u06F7': '7', '\u06F8': '8', '\u06F9': '9',
};

const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

function isStrippedCharCode(code: number): boolean {
  return (
    code === 0x0640 ||
    (code >= 0x064b && code <= 0x065f) ||
    code === 0x0670 ||
    (code >= 0x06d6 && code <= 0x06ed)
  );
}

export function hasArabicScript(text: string): boolean {
  return ARABIC_SCRIPT_RE.test(text);
}

/**
 * Normalize Persian/Arabic/Latin text for search matching without altering stored prose.
 * Mirrors backend `normalize_search_text` verbatim:
 * strips tatweel and vowel/diacritic marks, maps ي->ی, ك->ک, ZWNJ->space,
 * converts Arabic-Indic/Persian digits to ASCII, and lowercases.
 */
export function normalizeSearchText(text: string): string {
  if (!text) return '';
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (isStrippedCharCode(code)) continue;
    const ch = text[i];
    out += (CHAR_MAP[ch] ?? ch).toLowerCase();
  }
  return out;
}

/**
 * Find non-overlapping `[start, end)` match ranges in `text` whose normalized text matches `query`.
 * Preserves exact offsets on the unnormalized string so ZWNJ and diacritics stay intact when highlighted.
 */
export function findNormalizedHighlightRanges(text: string, query: string): Array<[number, number]> {
  const normQuery = normalizeSearchText(query).trim();
  if (!text || !normQuery) return [];

  let normalized = '';
  const indexMap: number[] = [];

  for (let i = 0; i < text.length; i++) {
    if (isStrippedCharCode(text.charCodeAt(i))) continue;
    const ch = text[i];
    const mapped = (CHAR_MAP[ch] ?? ch).toLowerCase();
    for (let j = 0; j < mapped.length; j++) {
      normalized += mapped[j];
      indexMap.push(i);
    }
  }

  const ranges: Array<[number, number]> = [];
  let searchFrom = 0;

  while (searchFrom <= normalized.length - normQuery.length) {
    const idx = normalized.indexOf(normQuery, searchFrom);
    if (idx === -1) break;
    const endNorm = idx + normQuery.length;
    const origStart = indexMap[idx];
    let origEnd = indexMap[endNorm - 1] + 1;
    // Keep any trailing stripped combining marks attached to the last matched letter inside the mark.
    while (origEnd < text.length && isStrippedCharCode(text.charCodeAt(origEnd))) {
      origEnd++;
    }
    ranges.push([origStart, origEnd]);
    searchFrom = endNorm;
  }

  return ranges;
}
