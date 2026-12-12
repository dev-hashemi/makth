import { Mode, Accent, ContentFontSize, FontStyle } from '@/types';

type TokenRecord = Record<string, string>;

const contentFontSizeTokens: Record<ContentFontSize, TokenRecord> = {
  small: { '--content-font-size': '16px', '--content-leading': '1.7' },
  medium: { '--content-font-size': '18px', '--content-leading': '1.7' },
  large: { '--content-font-size': '20px', '--content-leading': '1.7' },
  'x-large': { '--content-font-size': '22px', '--content-leading': '1.7' },
};

const VALID_SIZES = new Set<ContentFontSize>(['small', 'medium', 'large', 'x-large']);

export function buildThemeTokens(settings: {
  mode: Mode;
  accent: Accent;
  fontStyle: FontStyle;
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
