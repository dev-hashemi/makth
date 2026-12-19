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

    // Check Login page inputs in RTL: theme-aligned background, horizontal text margin, and non-overlapping password toggle
    await page.getByRole('button', { name: 'ورود' }).click();
    await expect(page.locator('#email')).toBeVisible();
    await page.locator('#email').fill('user@example.com');
    await page.locator('#password').fill('SecretPassword123');
    const loginChecks = await page.evaluate(() => {
      const email = document.querySelector('#email') as HTMLInputElement;
      const pwd = document.querySelector('#password') as HTMLInputElement;
      const toggle = pwd.parentElement!.querySelector('button') as HTMLButtonElement;
      const es = getComputedStyle(email);
      const ps = getComputedStyle(pwd);
      const pwdRect = pwd.getBoundingClientRect();
      const toggleRect = toggle.getBoundingClientRect();
      return {
        emailBg: es.backgroundColor,
        emailPaddingLeft: parseFloat(es.paddingLeft),
        pwdPaddingLeft: parseFloat(ps.paddingLeft),
        pwdPaddingRight: parseFloat(ps.paddingRight),
        pwdLeft: pwdRect.left,
        pwdRight: pwdRect.right,
        toggleLeft: toggleRect.left,
        toggleRight: toggleRect.right,
      };
    });
    expect(loginChecks.emailBg).not.toBe('rgba(0, 0, 0, 0)');
    expect(loginChecks.emailPaddingLeft).toBeGreaterThanOrEqual(12);
    expect(loginChecks.pwdPaddingLeft).toBeGreaterThanOrEqual(12);
    expect(loginChecks.pwdPaddingRight).toBeGreaterThanOrEqual(40);
    expect(loginChecks.toggleLeft).toBeGreaterThan(loginChecks.pwdLeft + 100);
    expect(loginChecks.toggleRight).toBeLessThanOrEqual(loginChecks.pwdRight);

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
    await expect(page.getByRole('button', { name: 'متوجه شدم' })).toHaveCount(0);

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

    // Exit quiet mode, verify custom themed Jalali date picker, then return to timeline
    await page.keyboard.press('Escape');
    await expect(page.locator('input[type="datetime-local"]')).toHaveCount(0);
    await page.getByRole('button', { name: /ویرایش تاریخ:/ }).click();
    const dateDialog = page.getByRole('dialog', { name: 'انتخاب تاریخ و ساعت' });
    await expect(dateDialog).toBeVisible();
    await expect(dateDialog.getByText('ش', { exact: true })).toBeVisible();
    await dateDialog.getByRole('button', { name: '۱', exact: true }).click();
    await dateDialog.getByRole('button', { name: 'امروز', exact: true }).click();
    await dateDialog.getByRole('button', { name: 'تموم', exact: true }).click();
    await expect(dateDialog).toHaveCount(0);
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
    await page.getByRole('button', { name: 'جست‌وجو', exact: true }).click();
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
    await page.getByRole('button', { name: 'جست‌وجو', exact: true }).click();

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

    // Verify scrolled-down Settings Logout confirmation modal stays centered in viewport with full-viewport scrim (desktop + rail)
    await page.setViewportSize({ width: 1280, height: 600 });
    const logoutBtn = page.getByRole('button', { name: 'خروج' });
    await logoutBtn.scrollIntoViewIfNeeded();
    await page.waitForTimeout(450);
    await logoutBtn.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const modalRects = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]') as HTMLElement;
      const scrim = dlg.firstElementChild as HTMLElement;
      const card = scrim.nextElementSibling as HTMLElement;
      return {
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        scrim: scrim.getBoundingClientRect(),
        card: card.getBoundingClientRect(),
      };
    });
    expect(modalRects.scrim.top).toBeLessThanOrEqual(1);
    expect(modalRects.scrim.height).toBeGreaterThanOrEqual(modalRects.innerH - 1);
    expect(modalRects.scrim.width).toBeGreaterThanOrEqual(modalRects.innerW - 1);
    expect(modalRects.card.top).toBeGreaterThanOrEqual(0);
    expect(modalRects.card.bottom).toBeLessThanOrEqual(modalRects.innerH);
    await page.getByRole('button', { name: 'انصراف' }).click();
    await expect(dialog).toHaveCount(0);
  });
});
