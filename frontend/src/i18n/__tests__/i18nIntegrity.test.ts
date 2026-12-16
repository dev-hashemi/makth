import ts from 'typescript';
import { describe, it, expect } from 'vitest';
import faStrings from '@/locales/fa.strings.json';
import enTemplates from '@/locales/en.templates.json';
import faTemplates from '@/locales/fa.templates.json';

const rawSources = import.meta.glob('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const GUARDED_ATTRS = new Set([
  'placeholder',
  'aria-label',
  'title',
  'alt',
  'message',
  'confirmLabel',
  'cancelLabel',
  'label',
]);

describe('i18n integrity & JSX literal audit', () => {
  it('flags any untranslated literal JSX text or user-facing attribute strings', () => {
    const tsxEntries = Object.entries(rawSources)
      .filter(([filePath]) => filePath.endsWith('.tsx') && !filePath.includes('/__tests__/'))
      .sort(([a], [b]) => a.localeCompare(b));

    expect(tsxEntries.length).toBeGreaterThan(20);
    const violations: string[] = [];

    for (const [filePath, source] of tsxEntries) {
      const rel = filePath.replace(/^\/src\//, '');
      const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

      const visit = (node: ts.Node) => {
        if (ts.isJsxText(node)) {
          const text = node.text.replace(/\s+/g, ' ').trim();
          const isLockupPart = rel === 'components/common/Lockup.tsx' && (text === 'mak' || text === 'th');
          if (!isLockupPart && text && /[A-Za-z\u0600-\u06FF]/.test(text)) {
            violations.push(`${rel}: JSX text literal ${JSON.stringify(text)}`);
          }
        } else if (
          ts.isJsxAttribute(node) &&
          ts.isIdentifier(node.name) &&
          GUARDED_ATTRS.has(node.name.text) &&
          node.initializer &&
          ts.isStringLiteral(node.initializer)
        ) {
          const text = node.initializer.text.trim();
          const isLockupAlt = rel === 'components/common/Lockup.tsx' && text === 'مکث';
          if (!isLockupAlt && text && /[A-Za-z\u0600-\u06FF]/.test(text)) {
            violations.push(`${rel}: JSX attribute ${node.name.text}=${JSON.stringify(text)}`);
          }
        }
        ts.forEachChild(node, visit);
      };
      ts.forEachChild(sf, visit);
    }

    expect(violations).toEqual([]);
  });

  it('has a non-empty Persian translation for every static t() call key in src', () => {
    const dict: Record<string, string> = {};
    for (const [k, v] of Object.entries(faStrings)) {
      dict[k] = v;
      const asciiKey = k.replace(/\u2019/g, "'").replace(/[\u201C\u201D]/g, '"');
      if (!(asciiKey in dict)) dict[asciiKey] = v;
    }
    for (const [k, v] of Object.entries(faTemplates)) {
      dict[k] = v;
    }

    const codeEntries = Object.entries(rawSources)
      .filter(([filePath]) => !filePath.includes('/__tests__/'))
      .sort(([a], [b]) => a.localeCompare(b));

    expect(codeEntries.length).toBeGreaterThan(30);
    const missing: string[] = [];

    for (const [filePath, source] of codeEntries) {
      const rel = filePath.replace(/^\/src\//, '');
      const kind = filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
      const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, kind);

      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && node.arguments.length >= 1) {
          const callee = node.expression;
          const isTranslationCall =
            (ts.isIdentifier(callee) && callee.text === 't') ||
            (ts.isPropertyAccessExpression(callee) &&
              callee.name.text === 't' &&
              ts.isIdentifier(callee.expression) &&
              callee.expression.text === 'i18n');

          if (isTranslationCall && ts.isStringLiteral(node.arguments[0])) {
            const key = node.arguments[0].text;
            const value = dict[key];
            if (typeof value !== 'string' || value.trim().length === 0) {
              missing.push(`${rel}: missing Persian string for ${JSON.stringify(key)}`);
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      ts.forEachChild(sf, visit);
    }

    expect(missing).toEqual([]);
  });

  it('keeps matching keys and identical {placeholders} between en and fa templates', () => {
    const enKeys = Object.keys(enTemplates).sort();
    const faKeys = Object.keys(faTemplates).sort();
    expect(faKeys).toEqual(enKeys);

    const extractPlaceholders = (tmpl: string) =>
      Array.from(tmpl.matchAll(/\{([a-zA-Z0-9_]+)\}/g), (m) => m[1]).sort();

    for (const key of enKeys) {
      const enVal = enTemplates[key as keyof typeof enTemplates];
      const faVal = faTemplates[key as keyof typeof faTemplates];
      expect(typeof enVal).toBe('string');
      expect(typeof faVal).toBe('string');
      expect(faVal.trim().length).toBeGreaterThan(0);
      expect(extractPlaceholders(faVal)).toEqual(extractPlaceholders(enVal));
    }
  });
});
