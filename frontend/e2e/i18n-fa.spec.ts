import { test, expect } from '@playwright/test';
import { createUser, loginAsUser } from './fixtures';

test.describe('Persian (fa, RTL) i18n smoke suite', () => {
  test('auto-detects fa-IR browser locale with RTL layout and zero horizontal overflow on landing', async ({ browser }) => {
    const context = await browser.newContext({
      locale: 'fa-IR',
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    await page.goto('/');

    await expect(page.locator('html')).toHaveAttribute('lang', 'fa');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('data-lang', 'fa');
    await expect(page).toHaveTitle('مکث');
    await expect(page.getByRole('button', { name: 'ورود' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'شروع نوشتن' })).toBeVisible();

    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(mobileOverflow).toBe(false);

    await page.setViewportSize({ width: 1280, height: 800 });
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(desktopOverflow).toBe(false);

    await context.close();
  });

  test('switches language without reload, persists preference, toggles calendar, writes ZWNJ+mixed entry, and searches with ي/ك/digits', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const user = await createUser(page);
    await loginAsUser(page, user);

    // Go to Settings and switch to Persian without reload
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('radiogroup', { name: 'Calendar' })).toHaveCount(0);

    const beforeNavMarker = await page.evaluate(() => {
      (window as unknown as Record<string, boolean>).__sameDocumentMarker = true;
      return true;
    });
    expect(beforeNavMarker).toBe(true);

    await page.getByRole('radio', { name: 'فارسی' }).click();

    await expect(page.locator('html')).toHaveAttribute('lang', 'fa');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('data-lang', 'fa');
    await expect(page).toHaveTitle('مکث');

    // Switching language did not reload the page
    const stillSameDoc = await page.evaluate(
      () => (window as unknown as Record<string, boolean>).__sameDocumentMarker === true,
    );
    expect(stillSameDoc).toBe(true);

    // Calendar option only appears in Persian mode, defaulting to Jalali (شمسی)
    const calGroup = page.getByRole('radiogroup', { name: 'تقویم' });
    await expect(calGroup).toBeVisible();
    await expect(calGroup.getByRole('radio', { name: 'شمسی' })).toHaveAttribute('aria-checked', 'true');

    // Wait for debounced remote save then reload and confirm persistence
    await page.waitForTimeout(600);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-lang', 'fa');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.getByRole('button', { name: 'متوجه شدم' }).click();

    // Open a new journal entry in Persian
    await page.getByRole('button', { name: 'نوشتن', exact: true }).click();
    const titleInput = page.getByPlaceholder('عنوان…');
    const editor = page.locator('.ProseMirror');
    await expect(titleInput).toBeVisible();
    await expect(editor).toBeVisible();

    // Empty title follows UI RTL direction
    const emptyTitleDir = await titleInput.evaluate((el) => getComputedStyle(el).direction);
    expect(emptyTitleDir).toBe('rtl');

    // Reveal chrome after entry fade-in settles, then verify focusing into quiet writing does not shift the editor
    await page.keyboard.press('Escape');
    await page.waitForTimeout(450);
    const editorBoxBefore = await editor.boundingBox();
    await editor.click();
    await expect(page.getByRole('button', { name: 'برگشت به دفتر' })).toBeHidden();
    const editorBoxFocused = await editor.boundingBox();
    expect(editorBoxFocused).not.toBeNull();
    expect(editorBoxBefore).not.toBeNull();
    expect(Math.abs(editorBoxFocused!.x - editorBoxBefore!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(editorBoxFocused!.y - editorBoxBefore!.y)).toBeLessThanOrEqual(1);

    // Write title + ZWNJ body + mixed English paragraph + Persian tag
    const titleText = 'سفر به شمال ۱۴۰۵';
    const persianLine = 'امروز می\u200Cروم کتاب بخوانم و #کار را جمع کنم.';
    const englishLine = 'Writing one English paragraph in between.';
    await titleInput.fill(titleText);
    await editor.fill(`${persianLine}\n${englishLine}`);

    // Exit quiet mode & return to timeline
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'برگشت به دفتر' }).click();

    // Verify entry renders on Journal timeline and ZWNJ is preserved
    const entryRow = page.locator('#list button', { hasText: titleText }).first();
    await expect(entryRow).toBeVisible({ timeout: 5000 });
    await expect(entryRow).toContainText('می\u200Cروم');

    // Check overflow on desktop Journal view in RTL
    const journalDesktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(journalDesktopOverflow).toBe(false);

    // Search with Arabic Yeh/Kaf, space instead of ZWNJ
    await page.getByRole('button', { name: 'جست‌وجو' }).click();
    const searchInput = page.getByLabel('جست‌وجو تو دفترت');
    await searchInput.fill('مي روم كتاب');
    await expect(page.locator('#list h2', { hasText: titleText }).first()).toBeVisible();
    await expect(page.locator('#list mark').first()).toContainText('می\u200Cروم');

    // Search with ASCII digits matching Persian digits in title
    await searchInput.fill('شمال 1405');
    await expect(page.locator('#list h2', { hasText: titleText }).first()).toBeVisible();
    await expect(page.locator('#list mark').first()).toContainText('۱۴۰۵');

    // Clear search and test Persian hashtag filter (#کار)
    await searchInput.fill('#کار');
    await expect(page.locator('#list h2', { hasText: titleText }).first()).toBeVisible();

    // Clear search before responsive checks
    await page.getByRole('button', { name: 'جست‌وجو' }).click();

    // Verify zero horizontal overflow at mobile 390px in Persian across Journal, Patterns & Settings
    await page.setViewportSize({ width: 390, height: 844 });
    const journalMobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(journalMobileOverflow).toBe(false);

    const mobileNav = page.getByRole('navigation', { name: 'اصلی' }).last();
    await mobileNav.getByRole('button', { name: 'الگوها', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'الگوها' })).toBeVisible();
    const patternsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(patternsOverflow).toBe(false);

    await mobileNav.getByRole('button', { name: 'تنظیمات', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'تنظیمات' })).toBeVisible();
    const settingsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(settingsOverflow).toBe(false);

    // Verify Gregorian toggle works too inside Persian
    await page.getByRole('radio', { name: 'میلادی' }).click();
    await expect(page.getByRole('radio', { name: 'میلادی' })).toHaveAttribute('aria-checked', 'true');
  });
});
