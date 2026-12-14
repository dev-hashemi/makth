import type { JournalEntry } from '@/types';
import type { TagResponse } from '@/types/schemas';

export function sanitizeTag(rawTag: string): string {
  return rawTag.trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, '-');
}

// Respect the journal API limits without rejecting the writer's text.
export function parseHashTags(text: string, explicitTags: string[] = []): string[] {
  const tags = new Set(explicitTags);
  for (const [token] of text.matchAll(/#[\p{L}\p{M}\p{N}\u200c_-]+/gu)) {
    if (tags.size >= 20) break;
    const tag = sanitizeTag(token);
    if (Array.from(tag).length <= 50) tags.add(tag);
  }
  return [...tags];
}

// A leading hash can still become a Markdown heading until a tag character follows.
export function tagPrefix(beforeCursor: string, search = false): string | null {
  if (!search && beforeCursor.trimStart() === '#') return null;
  return beforeCursor.match(/(?:^|\s)#([\p{L}\p{M}\p{N}\u200c_-]*)$/u)?.[1] ?? null;
}

export function journalSearch(query: string) {
  const tags = new Set<string>();
  const search = query.replace(/(?:^|\s)#([\p{L}\p{M}\p{N}\u200c_-]*)(?=\s|$)/gu, (_, tag: string) => {
    if (tag) tags.add(tag.toLowerCase());
    return '';
  }).trim();
  return { search, tags: [...tags], tagMode: 'and' as const };
}

export function tagSuggestions(server: TagResponse[], entries: JournalEntry[]) {
  const counts = new Map<string, number>();
  const recent = new Map<string, number>();
  for (const entry of entries) {
    for (const tag of entry.tags ?? []) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
      recent.set(tag, Math.max(recent.get(tag) ?? 0, Date.parse(entry.created_at || entry.date) || 0));
    }
  }
  for (const { name, usage_count } of server) {
    counts.set(name, Math.max(counts.get(name) ?? 0, usage_count));
  }
  return [...counts].sort(([a, ac], [b, bc]) =>
    bc - ac || (recent.get(b) ?? 0) - (recent.get(a) ?? 0) || a.localeCompare(b)
  ).map(([name, count]) => ({ name, count }));
}
