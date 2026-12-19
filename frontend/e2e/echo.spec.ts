import { test, expect } from '@playwright/test';
import { createUser, dismissAlphaModal, loginAsUser, goToSettings } from './fixtures';

const earlier = 'I keep working late to impress my boss.';

for (const action of ['Write about this', 'Not related', 'Not now', 'Explore in chat']) {
  test(`opt in, finish writing and choose ${action}`, async ({ page }) => {
    test.skip(process.env.ECHO_SMOKE !== '1', 'Uses the isolated Echo fixture server');
    test.setTimeout(65000);
    const user = await createUser(page);
    await loginAsUser(page, user);
    const saved = await page.request.post('/api/v0/journals', {
      data: {
        title: 'Yesterday',
        created_at: '2025-01-01T12:00:00Z',
        content_json: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: earlier }] }],
        },
      },
    });
    expect(saved.ok()).toBeTruthy();
    await goToSettings(page);
    await expect(page.locator('#echo-notice')).toContainText(
      'Groq or a provider reached through OpenRouter',
    );
    const toggle = page.getByRole('switch', { name: 'Echo', exact: true });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    const explanations = page.getByRole('switch', { name: 'Echo explanations' });
    await expect(explanations).toHaveAttribute('aria-checked', 'true');
    const quoteOnly = action === 'Not related' || action === 'Explore in chat';
    if (quoteOnly) {
      await explanations.click();
      await expect(explanations).toHaveAttribute('aria-checked', 'false');
      await page.reload();
      await dismissAlphaModal(page);
      await expect(explanations).toHaveAttribute('aria-checked', 'false');
      await expect(toggle).toHaveAttribute('aria-checked', 'true');
    }
    await page.getByRole('button', { name: 'Write', exact: true }).click();
    const text = page.locator('.ProseMirror');
    const pause = action === 'Not now';
    let delayed = false;
    await page.route('**/echoes/current', async (route) => {
      const response = await route.fetch();
      if (!delayed && (await response.json()).status === 'ready') {
        delayed = true;
        return route.fulfill({ json: { status: 'pending' } });
      }
      await route.fulfill({ response });
    });
    await text.fill(
      pause
        ? 'I always worry because I keep working late and overthinking everything.'
        : 'Working late for praise again.',
    );
    await expect(page.getByText('Write about this')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Back to journal' }).click();
    const echo = page.getByRole('region', { name: 'Echo' });
    if (pause) {
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await expect(page.getByText('Take a moment to notice something around you.')).toBeVisible();
      await expect(echo).toHaveCount(0);
      await page.getByRole('button', { name: 'Continue', exact: true }).click();
    }
    await expect(echo).toBeVisible({ timeout: 35000 });
    expect(delayed).toBe(true);
    await expect(echo.locator('blockquote')).toHaveText(earlier);
    const explanation = echo.getByText('Both mention working late.');
    const why = echo.locator('summary').filter({ hasText: 'Why this Echo?' });
    await expect(why).toHaveCount(quoteOnly ? 0 : 1);
    await expect(explanation).toBeHidden();
    if (action === 'Write about this') {
      await why.focus();
      await why.press('Enter');
      await expect(explanation).toBeVisible();
      await why.click();
      await expect(explanation).toBeHidden();
    }
    await echo.getByText(action).click();
    if (action === 'Write about this') {
      await expect(text.locator('blockquote')).toHaveText(earlier);
      await expect(text).not.toContainText('Both mention');
    } else if (action === 'Explore in chat') {
      await expect(page.getByLabel('Conversation about this passage')).toContainText(earlier);
    } else {
      await expect
        .poll(async () => (await (await page.request.get('/api/v0/echoes/current')).json()).status)
        .toBe('none');
      await expect(echo).toHaveCount(0);
    }
  });
}
