export const SITE_NAME = 'makth';
export const SITE_ALTERNATE_NAME = 'مکث';
export const SITE_TITLE = 'makth — Private AI journaling that reads you back to yourself';
export const SITE_DESCRIPTION =
  'A quiet, private AI journaling app that surfaces recurring passages from your own writing — no streaks, scores, notifications, or clinical labels.';
export const PRIVACY_TITLE = 'Privacy & Data Policy — makth';
export const PRIVACY_DESCRIPTION =
  'How makth handles browser storage, server sync, third-party AI processing, and optional Echo indexing. Plain language, open source, and not end-to-end encrypted.';
export const OG_IMAGE_PATH = '/og-image-v2.png';
export const OG_IMAGE_ALT =
  'makth — A private place to write that reads you back to yourself.';
export const REPO_URL = 'https://github.com/sali72/my-inner-pages';

/**
 * Normalizes VITE_SITE_URL to an origin without trailing slashes (e.g. "https://makth.app").
 * Returns null when unset or blank so builds never emit a hardcoded or invalid domain.
 */
export function normalizeSiteUrl(raw: string | undefined | null): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid VITE_SITE_URL "${trimmed}": expected an http(s) URL origin.`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid VITE_SITE_URL "${trimmed}": protocol must be http or https.`);
  }

  const pathname = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${pathname}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildJsonLd(siteUrl: string | null): string {
  const payload: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: SITE_NAME,
    alternateName: SITE_ALTERNATE_NAME,
    applicationCategory: 'LifestyleApplication',
    operatingSystem: 'Web',
    inLanguage: ['en', 'fa'],
    description: SITE_DESCRIPTION,
  };

  if (siteUrl) {
    payload.url = `${siteUrl}/`;
  }

  return JSON.stringify(payload).replace(/</g, '\\u003c');
}

export function buildRobotsTxt(siteUrl: string | null): string {
  const lines = ['User-agent: *', 'Allow: /'];
  if (siteUrl) {
    lines.push('', `Sitemap: ${siteUrl}/sitemap.xml`);
  }
  return `${lines.join('\n')}\n`;
}

export function buildSitemapXml(siteUrl: string): string {
  const urls = [`${siteUrl}/`, `${siteUrl}/privacy/`];
  const entries = urls.map((loc) => `  <url>\n    <loc>${escapeXml(loc)}</loc>\n  </url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}
