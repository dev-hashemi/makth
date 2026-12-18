import {
  OG_IMAGE_ALT,
  OG_IMAGE_PATH,
  PRIVACY_DESCRIPTION,
  PRIVACY_TITLE,
  REPO_URL,
  SITE_NAME,
  escapeHtml,
} from './config';

/**
 * Generates the standalone, crawlable /privacy/index.html page.
 * Keep policy disclosures aligned with src/components/common/PrivacyModal.tsx.
 */
export function buildPrivacyHtml(siteUrl: string | null): string {
  const pageUrl = siteUrl ? `${siteUrl}/privacy/` : null;
  const imageUrl = siteUrl ? `${siteUrl}${OG_IMAGE_PATH}` : OG_IMAGE_PATH;

  const urlTags = pageUrl
    ? [
        `    <link rel="canonical" href="${escapeHtml(pageUrl)}" />`,
        `    <meta property="og:url" content="${escapeHtml(pageUrl)}" />`,
      ].join('\n')
    : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="/favicon-v2.svg" />
    <link rel="icon" type="image/png" sizes="16x16" href="/icon-16-v2.png" />
    <link rel="icon" type="image/png" sizes="32x32" href="/icon-32-v2.png" />
    <link rel="icon" type="image/png" sizes="48x48" href="/icon-48-v2.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon-v2.png" />
    <meta name="theme-color" content="#F5F0E6" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#1E1A16" media="(prefers-color-scheme: dark)" />
    <title>${escapeHtml(PRIVACY_TITLE)}</title>
    <meta name="description" content="${escapeHtml(PRIVACY_DESCRIPTION)}" />
    <meta name="robots" content="index, follow" />
${urlTags ? `${urlTags}\n` : ''}    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />
    <meta property="og:title" content="${escapeHtml(PRIVACY_TITLE)}" />
    <meta property="og:description" content="${escapeHtml(PRIVACY_DESCRIPTION)}" />
    <meta property="og:image" content="${escapeHtml(imageUrl)}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escapeHtml(OG_IMAGE_ALT)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(PRIVACY_TITLE)}" />
    <meta name="twitter:description" content="${escapeHtml(PRIVACY_DESCRIPTION)}" />
    <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />
    <meta name="twitter:image:alt" content="${escapeHtml(OG_IMAGE_ALT)}" />
    <style>
      :root {
        color-scheme: light dark;
        --paper: #F5F0E6;
        --panel: #EDE6D8;
        --ink: #1E1A16;
        --muted: #5E554A;
        --accent: #A9651F;
        --accent-text: #8A5118;
        --line: rgba(30, 26, 22, 0.12);
      }
      @media (prefers-color-scheme: dark) {
        :root {
          --paper: #1E1A16;
          --panel: #29241E;
          --ink: #EFE8DA;
          --muted: #B5AB9C;
          --accent: #E0A25A;
          --accent-text: #E0A25A;
          --line: rgba(239, 232, 218, 0.12);
        }
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background: var(--paper);
        color: var(--ink);
        font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        line-height: 1.65;
        -webkit-font-smoothing: antialiased;
      }
      .wrap {
        max-width: 640px;
        margin: 0 auto;
        padding: 32px 24px 64px;
      }
      header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        padding-bottom: 24px;
        border-bottom: 1px solid var(--line);
      }
      .brand {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        color: var(--ink);
        text-decoration: none;
        font-weight: 700;
        font-size: 20px;
        letter-spacing: 0.02em;
      }
      .back {
        color: var(--accent-text);
        font-size: 14px;
        text-decoration: none;
      }
      .back:hover { text-decoration: underline; }
      h1 {
        font-size: 28px;
        line-height: 1.25;
        font-weight: 600;
        margin: 36px 0 6px;
      }
      .subtitle {
        color: var(--muted);
        font-size: 14px;
        margin: 0 0 28px;
      }
      section {
        background: var(--panel);
        border: 1px solid var(--line);
        border-radius: 8px;
        padding: 18px 20px;
        margin-bottom: 14px;
      }
      h2 {
        font-size: 15px;
        font-weight: 600;
        margin: 0 0 6px;
      }
      section p {
        margin: 0;
        font-size: 14px;
        color: var(--muted);
      }
      a {
        color: var(--accent-text);
      }
      a:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }
      footer {
        margin-top: 36px;
        padding-top: 24px;
        border-top: 1px solid var(--line);
        font-size: 13px;
        color: var(--muted);
      }
      footer strong {
        color: var(--ink);
      }
    </style>
  </head>
  <body>
    <div class="wrap">
      <header>
        <a class="brand" href="/">
          <svg viewBox="0 0 64 64" width="22" height="22" aria-hidden="true">
            <rect x="12" y="11" width="16" height="34" rx="6.5" fill="currentColor"></rect>
            <rect x="36" y="19" width="16" height="34" rx="6.5" fill="var(--accent)"></rect>
          </svg>
          <span>makth</span>
        </a>
        <a class="back" href="/">Back to makth</a>
      </header>

      <main>
        <h1>Privacy &amp; Data Policy</h1>
        <p class="subtitle">Data Handling &amp; Confidentiality Details</p>

        <section>
          <h2>1. AI processing</h2>
          <p>
            We send relevant journal text and chat messages to third-party AI providers for
            conversations and pattern analysis. This can include background processing after you
            save an entry.
          </p>
        </section>

        <section>
          <h2>Optional Echo</h2>
          <p>
            When available, turning on Echo sends your existing and future entries to an embedding
            service (Voyage AI, Perplexity or OpenRouter) to create a private search index. Groq or
            a provider reached through OpenRouter receives selected passages to check for
            connections. Turning Echo off removes the index and suggestions. Entries and
            conversations you chose to create remain in your account.
          </p>
        </section>

        <section>
          <h2>2. Private Data Access</h2>
          <p>
            All user entries are stored on our application server with strict account-level access
            controls. We do not read, mine, sell, or monetize your journal data.
          </p>
        </section>

        <section>
          <h2>3. Browser and server storage</h2>
          <p>
            Your browser stores entries and pending edits so you can write offline. Changes sync to
            our server when you reconnect. Clearing browser data before syncing can erase unsaved
            changes. Your writing is not end-to-end encrypted.
          </p>
        </section>

        <section>
          <h2>4. Open Source Transparency</h2>
          <p>
            makth is open source software. You can inspect the full backend and frontend codebase
            directly on
            <a href="${escapeHtml(REPO_URL)}" target="_blank" rel="noopener noreferrer">GitHub</a>.
          </p>
        </section>
      </main>

      <footer>
        <strong>makth</strong> (<span lang="fa">مکث</span>): Persian for <em>pause</em>.
      </footer>
    </div>
  </body>
</html>
`;
}
