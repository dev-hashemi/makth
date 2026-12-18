import type { HtmlTagDescriptor, Plugin } from 'vite';
import {
  OG_IMAGE_ALT,
  OG_IMAGE_PATH,
  buildJsonLd,
  buildRobotsTxt,
  buildSitemapXml,
  normalizeSiteUrl,
} from './config';
import { buildPrivacyHtml } from './privacyPage';

export function buildIndexHeadTags(siteUrl: string | null): HtmlTagDescriptor[] {
  const imageUrl = siteUrl ? `${siteUrl}${OG_IMAGE_PATH}` : OG_IMAGE_PATH;
  const tags: HtmlTagDescriptor[] = [];

  if (siteUrl) {
    const homeUrl = `${siteUrl}/`;
    tags.push(
      { tag: 'link', attrs: { rel: 'canonical', href: homeUrl }, injectTo: 'head' },
      { tag: 'meta', attrs: { property: 'og:url', content: homeUrl }, injectTo: 'head' },
    );
  }

  tags.push(
    { tag: 'meta', attrs: { property: 'og:image', content: imageUrl }, injectTo: 'head' },
    { tag: 'meta', attrs: { property: 'og:image:type', content: 'image/png' }, injectTo: 'head' },
    { tag: 'meta', attrs: { property: 'og:image:width', content: '1200' }, injectTo: 'head' },
    { tag: 'meta', attrs: { property: 'og:image:height', content: '630' }, injectTo: 'head' },
    { tag: 'meta', attrs: { property: 'og:image:alt', content: OG_IMAGE_ALT }, injectTo: 'head' },
    { tag: 'meta', attrs: { name: 'twitter:image', content: imageUrl }, injectTo: 'head' },
    { tag: 'meta', attrs: { name: 'twitter:image:alt', content: OG_IMAGE_ALT }, injectTo: 'head' },
    {
      tag: 'script',
      attrs: { type: 'application/ld+json' },
      children: buildJsonLd(siteUrl),
      injectTo: 'head',
    },
  );

  return tags;
}

export function makthSeoPlugin(rawSiteUrl: string | undefined): Plugin {
  const siteUrl = normalizeSiteUrl(rawSiteUrl);

  return {
    name: 'makth-seo',
    transformIndexHtml() {
      return buildIndexHeadTags(siteUrl);
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: buildRobotsTxt(siteUrl),
      });

      this.emitFile({
        type: 'asset',
        fileName: 'privacy/index.html',
        source: buildPrivacyHtml(siteUrl),
      });

      if (siteUrl) {
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: buildSitemapXml(siteUrl),
        });
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = (req as { url?: string }).url ?? '/';
        const pathname = new URL(rawUrl, 'http://localhost').pathname;

        if (pathname === '/privacy' || pathname === '/privacy/') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(buildPrivacyHtml(siteUrl));
          return;
        }

        if (pathname === '/robots.txt') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end(buildRobotsTxt(siteUrl));
          return;
        }

        if (pathname === '/sitemap.xml' && siteUrl) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/xml; charset=utf-8');
          res.end(buildSitemapXml(siteUrl));
          return;
        }

        next();
      });
    },
  };
}
