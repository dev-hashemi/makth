import { describe, expect, it } from 'vitest';
import privacyModalSource from '@/components/common/PrivacyModal.tsx?raw';
import {
  OG_IMAGE_PATH,
  REPO_URL,
  buildJsonLd,
  buildRobotsTxt,
  buildSitemapXml,
  normalizeSiteUrl,
} from '../config';
import { buildIndexHeadTags } from '../plugin';
import { buildPrivacyHtml } from '../privacyPage';

describe('SEO helpers & build plugin', () => {
  it('normalizes VITE_SITE_URL and rejects invalid values', () => {
    expect(normalizeSiteUrl(undefined)).toBeNull();
    expect(normalizeSiteUrl('')).toBeNull();
    expect(normalizeSiteUrl('   ')).toBeNull();
    expect(normalizeSiteUrl('https://makth.app/')).toBe('https://makth.app');
    expect(normalizeSiteUrl('https://makth.app///')).toBe('https://makth.app');
    expect(normalizeSiteUrl('https://makth.app/sub/')).toBe('https://makth.app/sub');
    expect(() => normalizeSiteUrl('makth.app')).toThrow(/Invalid VITE_SITE_URL/);
    expect(() => normalizeSiteUrl('ftp://makth.app')).toThrow(/protocol must be http or https/);
  });

  it('omits canonical, og:url, sitemap, and JSON-LD url when VITE_SITE_URL is unset', () => {
    const tags = buildIndexHeadTags(null);
    expect(tags.find((t) => t.attrs?.rel === 'canonical')).toBeUndefined();
    expect(tags.find((t) => t.attrs?.property === 'og:url')).toBeUndefined();
    expect(tags.find((t) => t.attrs?.property === 'og:image')?.attrs?.content).toBe(OG_IMAGE_PATH);

    const ld = JSON.parse(buildJsonLd(null));
    expect(ld['@type']).toBe('SoftwareApplication');
    expect(ld.name).toBe('makth');
    expect(ld.url).toBeUndefined();

    const robots = buildRobotsTxt(null);
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).not.toContain('Sitemap:');
  });

  it('emits absolute canonical, og:url, image URLs, JSON-LD url, robots sitemap, and sitemap.xml when VITE_SITE_URL is set', () => {
    const siteUrl = 'https://makth.app';
    const tags = buildIndexHeadTags(siteUrl);
    expect(tags.find((t) => t.attrs?.rel === 'canonical')?.attrs?.href).toBe('https://makth.app/');
    expect(tags.find((t) => t.attrs?.property === 'og:url')?.attrs?.content).toBe('https://makth.app/');
    expect(tags.find((t) => t.attrs?.property === 'og:image')?.attrs?.content).toBe(
      `https://makth.app${OG_IMAGE_PATH}`,
    );
    expect(tags.find((t) => t.attrs?.name === 'twitter:image')?.attrs?.content).toBe(
      `https://makth.app${OG_IMAGE_PATH}`,
    );

    const ld = JSON.parse(buildJsonLd(siteUrl));
    expect(ld.url).toBe('https://makth.app/');
    expect(ld.inLanguage).toEqual(['en', 'fa']);

    expect(buildRobotsTxt(siteUrl)).toContain('Sitemap: https://makth.app/sitemap.xml');

    const sitemap = buildSitemapXml(siteUrl);
    expect(sitemap).toContain('<loc>https://makth.app/</loc>');
    expect(sitemap).toContain('<loc>https://makth.app/privacy/</loc>');
  });

  it('keeps standalone /privacy/ disclosures aligned with PrivacyModal without unverified claims', () => {
    const html = buildPrivacyHtml(null);
    const normalizedHtml = html.replace(/\s+/g, ' ');
    const normalizedModal = privacyModalSource.replace(/\s+/g, ' ');

    for (const clause of [
      'background processing after you save an entry',
      'Voyage AI, Perplexity or OpenRouter',
      'Groq or a provider reached through OpenRouter',
      'Clearing browser data before syncing can erase unsaved changes',
      'Your writing is not end-to-end encrypted',
      REPO_URL,
    ]) {
      expect(normalizedHtml).toContain(clause);
      expect(normalizedModal).toContain(clause);
    }

    expect(normalizedHtml).not.toMatch(/don.t train|zero retention/i);
    expect(html).not.toContain('rel="canonical"');
    expect(buildPrivacyHtml('https://makth.app')).toContain(
      '<link rel="canonical" href="https://makth.app/privacy/" />',
    );
  });
});
