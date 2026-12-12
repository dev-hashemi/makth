import { test, expect } from '@playwright/test';
import { dismissAlphaModal, createJournalEntry, JOURNAL_HEADING } from './fixtures';

test.describe('Journal CRUD', () => {
  let accessToken: string;

  test.beforeEach(async ({ page, request }) => {
    const email = `e2e-journal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.com`;
    await request.post('/api/v0/auth/register', {
      data: { email, password: 'TestPassword123!', confirm_password: 'TestPassword123!' },
    });
    const res = await request.post('/api/v0/auth/login', {
      data: { email, password: 'TestPassword123!' },
    });
    const data = await res.json();
    accessToken = data.access_token;

    await page.context().addCookies([
      { name: 'access_token', value: accessToken, path: '/', domain: 'localhost' },
      { name: 'session_exists', value: 'true', path: '/', domain: 'localhost' },
    ]);
    await page.goto('/');
    await dismissAlphaModal(page);
    await expect(page.getByRole('heading', { name: JOURNAL_HEADING, level: 1 })).toBeVisible({ timeout: 10000 });
  });

  test('creates a new journal entry', async ({ page }) => {
    await createJournalEntry(page, 'E2E Test Entry', 'Created by e2e test.');
  });

  test('edits an existing journal entry', async ({ page }) => {
    await createJournalEntry(page, 'Entry to Edit', 'Original content.');

    // Click on the entry row to view/edit it
    await page.locator('h2').filter({ hasText: 'Entry to Edit' }).first().click();

    // Modify content in the Tiptap editor
    await page.locator('.ProseMirror').fill('Updated content after editing.');

    // Reveal chrome via Escape, then save and go back
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Back to journal' }).click();

    // Reopen the entry and confirm the edited content persisted
    await page.locator('h2').filter({ hasText: 'Entry to Edit' }).first().click();
    await expect(page.locator('.ProseMirror')).toContainText('Updated content after editing.');
  });

  test('deletes a journal entry', async ({ page }) => {
    await createJournalEntry(page, 'Entry to Delete', 'This will be deleted.');
    await page.waitForTimeout(500);

    // Click on the entry row to view/edit it
    await page.locator('h2').filter({ hasText: 'Entry to Delete' }).first().click();

    // Open options menu and click delete
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Entry options' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();

    // Accept confirm modal
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();

    // After deletion, we should be back on the timeline view
    await expect(page.getByRole('heading', { name: JOURNAL_HEADING, level: 1 })).toBeVisible();
    await expect.poll(
      async () => page.locator('h2').filter({ hasText: 'Entry to Delete' }).count(),
      { timeout: 10000 }
    ).toBe(0);
  });

  test('searches, filters by tag, and sorts journal entries', async ({ page }) => {
    await createJournalEntry(page, 'Morning Walk', 'Feeling peaceful #nature #morning');
    await createJournalEntry(page, 'Work Sprint', 'Deep focus session #work');
    await createJournalEntry(page, 'Evening Gratitude', 'Thankful today #gratitude #morning');

    // Open search field via Search icon
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const searchInput = page.getByLabel('Search your journal');
    await searchInput.fill('Sprint');
    await expect(page.locator('h2').filter({ hasText: 'Work Sprint' })).toBeVisible({ timeout: 5000 });
    await expect(page.locator('h2').filter({ hasText: 'Morning Walk' })).toHaveCount(0);

    await searchInput.fill('');
    await expect(page.locator('h2').filter({ hasText: 'Morning Walk' })).toBeVisible({ timeout: 5000 });

    // Sort ascending via pill
    await page.getByRole('button', { name: 'Oldest first', exact: true }).click();
    await expect.poll(
      async () => page.locator('h2').first().textContent(),
      { timeout: 5000 }
    ).toBe('Morning Walk');

    // Note: Tag filter UI (Show Filters, tag chips, OR/AND toggle) is flagged off via features.tagUI=false.
  });
});
