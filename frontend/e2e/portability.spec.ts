import { test, expect } from '@playwright/test';
import { createUser, loginAsUser, goToSettings } from './fixtures';

test.describe('Import and Export', () => {
  test('imports notes from first-run Bring your notes and exports from Settings', async ({ page }) => {
    const user = await createUser(page);
    await loginAsUser(page, user);

    // First-run empty state offers Start writing and Bring your notes
    await expect(page.getByRole('button', { name: 'Start writing' })).toBeVisible();
    const bringNotesBtn = page.getByRole('button', { name: 'Bring your notes' });
    await expect(bringNotesBtn).toBeVisible();
    await bringNotesBtn.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const fileInput = dialog.locator('input[type="file"]:not([webkitdirectory])');
    await fileInput.setInputFiles([
      {
        name: '2024-06-15 - Morning Pages.md',
        mimeType: 'text/markdown',
        buffer: Buffer.from(
          '---\ntags:\n  - reflection\n---\n\nStepped outside before opening any screens #quiet\n'
        ),
      },
      {
        name: 'keep-note.json',
        mimeType: 'application/json',
        buffer: Buffer.from(
          JSON.stringify({
            title: 'Keep Note',
            textContent: 'Notice the pause between thoughts.',
            labels: [{ name: 'Pause' }],
            createdTimestampUsec: 1_700_000_000_000_000,
            isTrashed: false,
          })
        ),
      },
    ]);

    // Preview confirms 2 entries ready
    const confirmImportBtn = dialog.getByRole('button', { name: 'Import 2 entries' });
    await expect(confirmImportBtn).toBeVisible({ timeout: 10000 });
    await confirmImportBtn.click();

    await expect(dialog.getByText('Added 2 entries to your journal.')).toBeVisible({ timeout: 10000 });
    await dialog.getByRole('button', { name: 'Done' }).click();

    // Imported entries render on the timeline and open cleanly in Tiptap
    await expect(page.locator('h2').filter({ hasText: 'Morning Pages' })).toBeVisible({ timeout: 10000 });
    await expect(page.locator('h2').filter({ hasText: 'Keep Note' })).toBeVisible({ timeout: 10000 });

    await page.locator('h2').filter({ hasText: 'Morning Pages' }).click();
    await expect(page.locator('.ProseMirror')).toContainText('Stepped outside before opening any screens');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Back to journal' }).click();

    // Export both JSON and Markdown archive from Settings
    await goToSettings(page);

    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'JSON backup (.json)' }).click(),
    ]);
    expect(jsonDownload.suggestedFilename()).toMatch(/^makth-export-\d{4}-\d{2}-\d{2}\.json$/);

    const [zipDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Markdown archive (.zip)' }).click(),
    ]);
    expect(zipDownload.suggestedFilename()).toMatch(/^makth-export-\d{4}-\d{2}-\d{2}\.zip$/);
  });
});
