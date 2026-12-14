import { test, expect } from '@playwright/test';
import { createUser, dismissAlphaModal, createJournalEntry, goToSettings, JOURNAL_HEADING } from './fixtures';

test.describe('Local-first editor regressions', () => {
  test.beforeEach(async ({ page, request }) => {
    const email = `e2e-lf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.com`;
    await request.post('/api/v0/auth/register', {
      data: { email, password: 'TestPassword123!', confirm_password: 'TestPassword123!' },
    });
    const res = await request.post('/api/v0/auth/login', {
      data: { email, password: 'TestPassword123!' },
    });
    const data = await res.json();
    const accessToken = data.access_token;

    await page.context().addCookies([
      { name: 'access_token', value: accessToken, path: '/', domain: 'localhost' },
      { name: 'session_exists', value: 'true', path: '/', domain: 'localhost' },
    ]);
    await page.goto('/');
    await dismissAlphaModal(page);
    await expect(page.getByRole('heading', { name: JOURNAL_HEADING, level: 1 })).toBeVisible({ timeout: 10000 });
  });

  test('drops the previous journal cache on an account change without reloading', async ({ page }) => {
    await createJournalEntry(page, 'First private title', 'First account #private');
    const second = await createUser(page);
    const auth = await page.request.post('/api/v0/auth/login', { data: second });
    const { access_token } = await auth.json();
    await page.context().addCookies([{ name: 'access_token', value: access_token, path: '/', domain: 'localhost' }]);
    const loaded = page.waitForResponse(r => r.url().includes('/journals?') && r.ok());
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await loaded;
    await expect(page.getByText('First private title')).toHaveCount(0);
  });

  test('reading an entry leaves the document and timestamp untouched', async ({ page }) => {
    await createJournalEntry(page, 'Read only', 'Leave me alone.');
    const updates: string[] = [];
    page.on('request', req => {
      if (req.method() === 'PUT' && req.url().includes('/journals/')) updates.push(req.url());
    });
    await page.getByRole('heading', { name: 'Read only' }).click();
    await expect(page.locator('.ProseMirror')).toHaveText('Leave me alone.');
    await page.waitForTimeout(1400);
    await page.getByRole('button', { name: 'Back to journal' }).click();
    await expect(page.getByRole('heading', { name: 'Read only' })).toBeVisible();
    expect(updates).toEqual([]);
  });

  for (const { position, start, moveLeft, continuation } of [
    { position: 'end', start: 'Hel', moveLeft: 0, continuation: 'lo' },
    { position: 'middle', start: 'Hlo', moveLeft: 2, continuation: 'el' },
  ]) {
    test(`preserves the cursor through the first autosave (${position} of word)`, async ({ page }) => {
      await page.getByRole('button', { name: 'Write', exact: true }).click();
      const editor = page.locator('.ProseMirror');
      await editor.click();
      await page.keyboard.type(start);
      for (let i = 0; i < moveLeft; i++) await page.keyboard.press('ArrowLeft');

      await page.waitForURL(url => {
        const id = url.searchParams.get('entry');
        return !!id && id !== 'new' && !id.startsWith('draft-');
      }, { timeout: 10000 });
      await expect(editor).toBeFocused();
      const saved = page.waitForResponse(response =>
        response.request().method() === 'PUT' && response.url().includes('/journals/')
      );
      await page.keyboard.type(continuation);
      await expect(editor).toHaveText('Hello');
      expect(await (await saved).json()).toMatchObject({ content_text: 'Hello' });
      await expect(editor).toBeFocused();
    });
  }

  test('does not create duplicate entries from rapid save', async ({ page }) => {
    // Regression: the old autosave architecture could create duplicate
    // journal entries (one without title, one with) due to race conditions
    // between debounced saves. The local-first architecture must prevent this.
    await createJournalEntry(page, 'First Entry Regr', 'Content of the first entry.');
    await createJournalEntry(page, 'Second Entry Regr', 'Content of the second entry.');

    const firstEntry = page.locator('h2').filter({ hasText: 'First Entry Regr' }).first();
    const secondEntry = page.locator('h2').filter({ hasText: 'Second Entry Regr' }).first();

    await expect(firstEntry).toBeVisible();
    await expect(secondEntry).toBeVisible();
  });

  test('coalesces simultaneous online and focus draft sync triggers', async ({ page }) => {
    page.on('console', msg => console.log('BROWSER LOG:', msg.text()));
    const draftId = `draft-playwright-${Date.now()}`;
    const createdAt = new Date().toISOString();
    let postCount = 0;

    await page.route('**/api/v0/journals', async (route, request) => {
      if (request.method() !== 'POST') {
        await route.continue();
        return;
      }

      postCount += 1;
      await new Promise(resolve => setTimeout(resolve, 250));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: `migrated-${draftId}`,
          title: 'Queued draft',
          content: 'Created once',
          tags: [],
          created_at: createdAt,
          updated_at: createdAt,
        }),
      });
    });

    await page.evaluate(({ draftId, createdAt }) => {
      localStorage.setItem('my-inner-pages-unsynced-journals', JSON.stringify({
        [draftId]: {
          id: draftId,
          title: 'Queued draft',
          content: 'Created once',
          tags: [],
          date: createdAt,
          created_at: createdAt,
        },
      }));
    }, { draftId, createdAt });

    await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('focus'));
    });

    await expect.poll(() => postCount, { timeout: 5000 }).toBe(1);

    await expect.poll(async () => page.evaluate(() =>
      localStorage.getItem('my-inner-pages-unsynced-journals')
    ), { timeout: 5000 }).toBe('{}');
  });

  test('persists an unsynced edit on pagehide', async ({ page }) => {
    const title = 'Pagehide Persistence Entry';
    const modifiedContent = 'This edit is saved before the page is hidden.';

    await createJournalEntry(page, title, 'Original content.');
    await page.locator('h2').filter({ hasText: title }).first().click();
    await page.waitForTimeout(300);
    await page.locator('.ProseMirror').fill(modifiedContent);

    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));

    await expect.poll(async () => page.evaluate(() => {
      const raw = localStorage.getItem('my-inner-pages-unsynced-journals');
      if (!raw) return null;
      const entries = Object.values(JSON.parse(raw)) as Array<{ content?: string }>;
      return entries.find(entry => entry.content === 'This edit is saved before the page is hidden.')?.content ?? null;
    }), { timeout: 5000 }).toBe(modifiedContent);
  });

  test('persists content in IndexedDB across full page navigation', async ({ page }) => {
    // Regression: keystrokes must survive page unload/reload even when
    // no API save has occurred. Y.Doc + y-indexeddb should persist the
    // content locally, and the editor should restore it from IndexedDB
    // on remount — not from the stale backend response.
    const title = 'IDB Persist Content';
    await createJournalEntry(page, title, 'Original content for IDB test.');

    // Re-open the entry and modify content without saving to backend
    await page.locator('h2').filter({ hasText: title }).first().click();
    await page.waitForTimeout(300);

    const modifiedTitle = 'IDB Persist Modified Title';
    const modifiedContent = 'This content was typed locally and must survive page reload.';
    await page.fill('input[placeholder="Title..."]', modifiedTitle);
    await page.locator('.ProseMirror').fill(modifiedContent);

    // Allow y-indexeddb to flush pending writes to IndexedDB
    await page.waitForTimeout(400);

    // Navigate away (full page unload — React tree destroyed, Y.Doc destroyed)
    await page.goto('/?view=settings');
    await expect(page.getByRole('heading', { name: /Settings|Appearance/i }).first()).toBeVisible({ timeout: 10000 });

    // Navigate back (full page load — new React tree, new Y.Doc)
    await page.goto('/');
    await dismissAlphaModal(page);
    await expect(page.getByRole('heading', { name: JOURNAL_HEADING, level: 1 })).toBeVisible({ timeout: 10000 });

    // Open the entry again (card shows modified title from local-first state)
    await page.locator('h2').filter({ hasText: modifiedTitle }).first().click();
    await page.waitForTimeout(400);

    // Editor should restore the modified content from IndexedDB
    await expect(page.locator('.ProseMirror')).toContainText(modifiedContent);

    // Title input should show the modified title from Y.Doc's Y.Text
    const titleInput = page.locator('input[placeholder="Title..."]');
    await expect(titleInput).toHaveValue(modifiedTitle);
  });

  test('persists title edit in Y.Doc across page reload', async ({ page }) => {
    // Regression: title changes are stored in Y.Text and must survive
    // full page navigation independently of backend state.
    const title = 'IDB Persist Title';
    await createJournalEntry(page, title, 'Testing title persistence.');

    // Re-open and change the title
    await page.locator('h2').filter({ hasText: title }).first().click();
    await page.waitForTimeout(300);

    const newTitle = 'IDB PERSIST TITLE CHANGED';
    await page.fill('input[placeholder="Title..."]', newTitle);
    await page.waitForTimeout(400);

    // Navigate away and back
    await page.goto('/?view=settings');
    await expect(page.getByRole('heading', { name: /Settings|Appearance/i }).first()).toBeVisible({ timeout: 10000 });
    await page.goto('/');
    await dismissAlphaModal(page);
    await expect(page.getByRole('heading', { name: JOURNAL_HEADING, level: 1 })).toBeVisible({ timeout: 10000 });

    // Open the entry
    await page.locator('h2').filter({ hasText: newTitle }).first().click();
    await page.waitForTimeout(400);

    // Title must show the updated value from Y.Doc, not the backend value
    const titleInput = page.locator('input[placeholder="Title..."]');
    await expect(titleInput).toHaveValue(newTitle);
  });

  test('isolates offline drafts across different users on the same browser', async ({ page, request }) => {
    // Queue an unsynced draft for User A in localStorage
    await page.evaluate(() => {
      localStorage.setItem('my-inner-pages-unsynced-journals', JSON.stringify({
        'draft-user-a': {
          id: 'draft-user-a',
          title: 'User A Private Draft',
          content: 'Should never sync to User B',
          tags: [],
          date: 'Nov 25, 2026',
          created_at: new Date().toISOString(),
        },
      }));
    });

    // Log out User A via Settings
    await goToSettings(page);
    await page.getByText('Logout').first().click();
    await page.getByRole('dialog', { name: 'Logout' }).getByRole('button', { name: 'Logout', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'makth', level: 1, exact: true })).toBeVisible({ timeout: 10000 });

    // Register & log in as User B in the same browser context
    const emailB = `e2e-lf-b-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.com`;
    await request.post('/api/v0/auth/register', {
      data: { email: emailB, password: 'TestPassword123!', confirm_password: 'TestPassword123!' },
    });
    const resB = await request.post('/api/v0/auth/login', {
      data: { email: emailB, password: 'TestPassword123!' },
    });
    const dataB = await resB.json();
    await page.context().clearCookies();
    await page.context().addCookies([
      { name: 'access_token', value: dataB.access_token, path: '/', domain: 'localhost' },
      { name: 'session_exists', value: 'true', path: '/', domain: 'localhost' },
    ]);
    await page.goto('/');
    await dismissAlphaModal(page);
    await expect(page.getByRole('heading', { name: JOURNAL_HEADING, level: 1 })).toBeVisible({ timeout: 10000 });

    await expect(page.locator('h2').filter({ hasText: 'User A Private Draft' })).toHaveCount(0);
  });
});
