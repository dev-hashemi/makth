import { describe, it, expect } from 'vitest';
import {
  tagPrefix, journalSearch, tagSuggestions,
  sanitizeTag,
  parseHashTags,
} from '../tagUtils';

describe('tagUtils module', () => {
  describe('sanitizeTag', () => {
    it('normalizes whitespace to hyphens and lowercases string', () => {
      expect(sanitizeTag(' Self Care ')).toBe('self-care');
      expect(sanitizeTag('#DeepWork')).toBe('deepwork');
      expect(sanitizeTag('  #Mental Health  ')).toBe('mental-health');
    });

    it('returns empty string for empty or null input', () => {
      expect(sanitizeTag('')).toBe('');
    });
  });

  describe('parseHashTags', () => {
    it('keeps explicit tags first and skips excess or oversized tags', () => {
      const text = '#' + 'a'.repeat(51) + ' ' + Array.from({ length: 21 }, (_, i) => '#tag' + i).join(' ');
      const tags = parseHashTags(text, ['existing']);
      expect(tags).toEqual(['existing', ...Array.from({ length: 19 }, (_, i) => 'tag' + i)]);
    });

    it('extracts unique normalized hashtags from prose text including Unicode', () => {
      const text = 'Today I focused on #deep-work and #Self-Care with #deep-work and #زندگی.';
      expect(parseHashTags(text)).toEqual(['deep-work', 'self-care', 'زندگی']);
    });
  });

});

describe('hashtag suggestions and search', () => {
  it('distinguishes heading shortcuts from tag prefixes', () => {
    for (const line of ['#', '##', '### ', 'C#', 'C#sharp', '# ']) expect(tagPrefix(line)).toBeNull();
    expect(tagPrefix('today #')).toBe('');
    expect(tagPrefix('#', true)).toBe('');
    expect(tagPrefix('#زندگی')).toBe('زندگی');
    expect(parseHashTags('#خانه‌ام')).toEqual(['خانه‌ام']);
  });

  it('keeps prose and deduplicates exact AND filters', () => {
    expect(journalSearch('#Work promotion #زندگی #work')).toEqual({
      search: 'promotion', tags: ['work', 'زندگی'], tagMode: 'and',
    });
    expect(journalSearch('C# notes #')).toEqual({ search: 'C# notes', tags: [], tagMode: 'and' });
  });

  it('includes local tags and avoids double counting loaded server entries', () => {
    const entries = [{ id: 'draft-1', date: '2026-01-01', title: '', content: '', tags: ['work', 'local'] }];
    expect(tagSuggestions([{ name: 'work', usage_count: 4 }], entries)).toEqual([
      { name: 'work', count: 4 }, { name: 'local', count: 1 },
    ]);
  });
});
