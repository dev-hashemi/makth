import { Mode, ContentFontSize } from '@/types';

type TokenRecord = Record<string, string>;

const contentFontSizeTokens: Record<ContentFontSize, TokenRecord> = {
  small: {
    '--base-write-size': '16px',
    '--content-font-size': 'calc(16px * var(--write-scale, 1))',
    '--content-leading': 'var(--lh-write, 1.7)',
  },
  medium: {
    '--base-write-size': '18px',
    '--content-font-size': 'calc(18px * var(--write-scale, 1))',
    '--content-leading': 'var(--lh-write, 1.7)',
  },
  large: {
    '--base-write-size': '20px',
    '--content-font-size': 'calc(20px * var(--write-scale, 1))',
    '--content-leading': 'var(--lh-write, 1.7)',
  },
  'x-large': {
    '--base-write-size': '22px',
    '--content-font-size': 'calc(22px * var(--write-scale, 1))',
    '--content-leading': 'var(--lh-write, 1.7)',
  },
};

const VALID_SIZES = new Set<ContentFontSize>(['small', 'medium', 'large', 'x-large']);

export function buildThemeTokens(settings: {
  mode: Mode;
  fontSize: ContentFontSize;
}): TokenRecord {
  const fontSize = VALID_SIZES.has(settings.fontSize) ? settings.fontSize : 'medium';
  const resolvedMode = settings.mode === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : settings.mode ?? 'light';

  return {
    '--bg-base': 'var(--paper)',
    '--bg-surface': 'var(--panel)',
    '--bg-elevated': 'var(--panel)',
    '--bg-surface-hover': 'color-mix(in srgb, var(--ink) 6%, var(--paper))',
    '--text-primary': 'var(--ink)',
    '--text-secondary': 'var(--muted)',
    '--text-tertiary': 'var(--muted)',
    '--border-subtle': 'var(--line)',
    '--border-default': 'var(--line)',
    '--accent-primary': 'var(--accent-text)',
    '--accent-primary-hover': 'color-mix(in srgb, var(--accent-text) 85%, var(--ink))',
    '--accent-tint': 'color-mix(in srgb, var(--accent) 14%, var(--paper))',
    '--accent-tint-text': 'var(--ink)',
    '--accent-focus': 'var(--accent)',
    '--color-scheme': resolvedMode,
    ...contentFontSizeTokens[fontSize],
    '--content-font': 'var(--font-write)',
    '--content-tracking': '0',
    '--ui-font': 'var(--font-ui)',
    '--content-measure': '65ch',
    '--chat-measure': '70ch',
  };
}
