import { test, expect, Page } from '@playwright/test';
import { createJournalEntry, dismissAlphaModal, goToSettings, JOURNAL_HEADING } from './fixtures';

async function openEntryExploreInChat(page: Page, title: string, content: string) {
  await createJournalEntry(page, title, content);
  await page.locator('h2').filter({ hasText: title }).first().click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Entry options' }).click();
  await page.getByRole('button', { name: 'Explore in chat', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Conversation about this passage' });
  await expect(panel).toBeVisible({ timeout: 10000 });
  return panel;
}

test.describe('Anchored Chat & Past conversations flows', () => {
  test.beforeEach(async ({ page, request }) => {
    test.setTimeout(60000);
    const testUserEmail = `e2e-chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.com`;
    await request.post('/api/v0/auth/register', {
      data: { email: testUserEmail, password: 'TestPassword123!', confirm_password: 'TestPassword123!' },
    });
    const res = await request.post('/api/v0/auth/login', {
      data: { email: testUserEmail, password: 'TestPassword123!' },
    });
    const data = await res.json();

    await page.context().addCookies([
      { name: 'access_token', value: data.access_token, path: '/', domain: 'localhost' },
      { name: 'session_exists', value: 'true', path: '/', domain: 'localhost' },
    ]);
    await page.goto('/');
    await dismissAlphaModal(page);
    await expect(page.getByRole('heading', { name: JOURNAL_HEADING, level: 1 })).toBeVisible({ timeout: 10000 });
  });

  test('navigates to Past conversations from Settings and shows empty state', async ({ page }) => {
    await goToSettings(page);
    await page.getByRole('button', { name: 'Past conversations' }).click();

    await expect(page.getByRole('heading', { name: 'Past conversations', level: 1 })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('No conversations yet.')).toBeVisible();
  });

  test('opens anchored chat quietly without streaming until the writer speaks or requests a reflection', async ({ page }) => {
    let streamRequests = 0;
    await page.route('**/chat/stream', async route => {
      streamRequests += 1;
      await route.continue();
    });

    const panel = await openEntryExploreInChat(
      page,
      'Quiet entry',
      'I paused before answering the call.',
    );

    await expect(panel.getByText('Write a note or question about this passage.')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Offer a reflection' })).toBeVisible();
    expect(streamRequests).toBe(0);

    await panel.getByRole('button', { name: 'Close conversation' }).click();
    await expect(panel).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Conversations about this entry' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Entry options' }).click();
    await page.getByRole('button', { name: 'Explore in chat', exact: true }).click();
    await expect(panel).toBeVisible({ timeout: 10000 });
    expect(streamRequests).toBe(0);

    await panel.getByRole('button', { name: 'Offer a reflection' }).click();
    await expect.poll(() => streamRequests).toBe(1);
    await expect(panel.getByRole('button', { name: 'Offer a reflection' })).toHaveCount(0);
  });

  test('opens anchored conversation beside an entry, streams reply, and enforces Send disabled states', async ({ page }) => {
    const panel = await openEntryExploreInChat(
      page,
      'Not asking',
      'I held back the question through all of lunch.',
    );

    await expect(panel.getByText('About this passage')).toBeVisible();
    await expect(panel.getByText('I held back the question through all of lunch.')).toBeVisible();

    const sendBtn = panel.getByRole('button', { name: 'Send', exact: true });
    const textarea = panel.getByPlaceholder('Type a message...');
    await expect(sendBtn).toBeDisabled({ timeout: 25000 });

    await textarea.fill('   ');
    await expect(sendBtn).toBeDisabled();

    await textarea.fill('Why did I wait until after lunch?');
    await sendBtn.click();

    await expect(panel.getByText('Why did I wait until after lunch?')).toBeVisible({ timeout: 5000 });
    await expect(textarea).toHaveValue('');
  });

  test('keeps an acknowledged message visible and reuses its ID after interruption', async ({ page }) => {
    const panel = await openEntryExploreInChat(page, 'Rain', 'The rain stopped.');
    const send = panel.getByRole('button', { name: 'Send', exact: true });
    await expect(send).toBeAttached({ timeout: 25000 });
    const ids: string[] = [];
    await page.route('**/chat/stream', async route => {
      const { message_id } = route.request().postDataJSON();
      ids.push(message_id);
      const ack = JSON.stringify({ message_id, saved: true });
      const end = ids.length === 1
        ? 'event: error\ndata: {"content":"Interrupted"}\n\n'
        : 'event: token\ndata: {"content":"A reply"}\n\nevent: done\ndata: {}\n\n';
      await route.fulfill({ contentType: 'text/event-stream', body: 'event: ack\ndata: ' + ack + '\n\n' + end });
    });
    await panel.getByPlaceholder('Type a message...').fill('I stayed outside.');
    await send.click();
    const retry = panel.getByRole('button', { name: 'Retry' });
    await expect(retry).toBeVisible();
    const message = panel.getByText('I stayed outside.', { exact: true });
    await expect(message).toBeVisible();
    await retry.click();
    await expect(panel.getByText('A reply')).toBeVisible();
    await expect(message).toHaveCount(1);
    expect(ids[0]).toBeTruthy();
    expect(ids).toEqual([ids[0], ids[0]]);
  });

  test('retries a failed correction and persists just the latest edit', async ({ page }) => {
    const panel = await openEntryExploreInChat(page, 'The walk', 'We walked home.');
    const send = panel.getByRole('button', { name: 'Send', exact: true });
    const edit = panel.getByRole('button', { name: 'Edit last message' });
    for (const message of ['We talked.', 'I was worried.']) {
      await expect(send).toBeAttached({ timeout: 25000 });
      await panel.getByPlaceholder('Type a message...').fill(message);
      await send.click();
      await expect(edit).toHaveCount(1, { timeout: 25000 });
    }
    await edit.click();
    const save = panel.getByRole('button', { name: 'Save and resend' });
    await expect(save).toBeDisabled();
    await panel.getByLabel('Edit last message').fill('She was worried.');
    await page.route('**/chat/stream', route => route.abort(), { times: 1 });
    await save.click();
    await expect(panel.getByText('I was worried.', { exact: true })).toBeVisible();
    await panel.getByRole('button', { name: 'Retry' }).click();
    await expect(edit).toHaveCount(1, { timeout: 25000 });
    await expect(panel.getByText('She was worried.', { exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Retry' })).toHaveCount(0);
    await page.reload();
    await dismissAlphaModal(page);
    const linked = page.getByRole('region', { name: 'Conversations about this entry' });
    await linked.getByText('We talked.').click();
    await expect(panel.getByText('We talked.', { exact: true })).toHaveCount(1);
    await expect(panel.getByText('She was worried.', { exact: true })).toHaveCount(1);
    await expect(panel.getByText('I was worried.', { exact: true })).toHaveCount(0);
    await expect(edit).toHaveCount(1);
  });

  test('closes anchored panel into keep-reflection flow and saves a follow-up journal entry', async ({ page }) => {
    const panel = await openEntryExploreInChat(
      page,
      'Waiting at lunch',
      'Waiting still feels like it could go either way.',
    );

    const textarea = panel.getByPlaceholder('Type a message...');
    const sendBtn = panel.getByRole('button', { name: 'Send', exact: true });
    await expect(sendBtn).toBeAttached({ timeout: 25000 });
    await textarea.fill('I was scared of hearing no.');
    await sendBtn.click();
    await expect(panel.getByText('I was scared of hearing no.')).toBeVisible({ timeout: 5000 });

    await panel.getByRole('button', { name: 'Close conversation' }).click();
    const keepField = panel.getByLabel('Anything you want to keep?');
    await expect(keepField).toBeVisible();
    await keepField.fill('Hearing no hurts less than hanging in limbo. #waiting');
    const saved = page.waitForResponse(response =>
      response.url().endsWith('/journals') && response.request().method() === 'POST'
      && response.request().postDataJSON().title?.includes('#waiting'),
    );
    await panel.getByRole('button', { name: 'Save as an entry' }).click();
    const entry = await saved;
    expect((await entry.json()).tags).toContain('waiting');

    await expect(panel).toHaveCount(0);

    await page.getByRole('button', { name: 'Back to journal' }).click();
    await expect(
      page.locator('h2').filter({ hasText: 'Hearing no hurts less than hanging in limbo.' }).first(),
    ).toBeVisible({ timeout: 10000 });
  });

  test('lists linked conversations under the entry and supports reopening them', async ({ page }) => {
    const panel = await openEntryExploreInChat(
      page,
      'Morning Walk',
      'Walked by the bridge before work.',
    );

    const sendBtn = panel.getByRole('button', { name: 'Send', exact: true });
    await expect(sendBtn).toBeAttached({ timeout: 25000 });
    await panel.getByPlaceholder('Type a message...').fill('First thread on this entry');
    await sendBtn.click();
    await expect(panel.getByText('First thread on this entry')).toBeVisible({ timeout: 5000 });

    // Wait briefly for stream completion so linked chats list refreshes
    await expect(panel.getByRole('button', { name: 'Send', exact: true })).toBeAttached({ timeout: 25000 });
    await panel.getByRole('button', { name: 'Close conversation' }).click();
    await panel.getByRole('button', { name: 'Close without saving' }).click();

    const linkedSection = page.getByRole('region', { name: 'Conversations about this entry' });
    await expect(linkedSection).toBeVisible({ timeout: 10000 });
    await expect(linkedSection.getByText('First thread on this entry')).toBeVisible();

    await linkedSection.getByText('First thread on this entry').click();
    const reopened = page.getByRole('complementary', { name: 'Conversation about this passage' });
    await expect(reopened).toBeVisible({ timeout: 5000 });
    await expect(reopened.getByText('First thread on this entry')).toBeVisible();
  });

  test('lists anchored conversations in Settings > Past conversations and deletes them', async ({ page }) => {
    const panel = await openEntryExploreInChat(
      page,
      'The Call',
      'I keep putting off the ten-minute call.',
    );

    const sendBtn = panel.getByRole('button', { name: 'Send', exact: true });
    await expect(sendBtn).toBeAttached({ timeout: 25000 });
    await panel.getByPlaceholder('Type a message...').fill('Call anxiety reflection');
    await sendBtn.click();
    await expect(panel.getByText('Call anxiety reflection')).toBeVisible({ timeout: 5000 });
    await expect(panel.getByRole('button', { name: 'Send', exact: true })).toBeAttached({ timeout: 25000 });

    await goToSettings(page);
    await page.getByRole('button', { name: 'Past conversations' }).click();

    await expect(page.getByText('Call anxiety reflection')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/About "The Call"/i)).toBeVisible();

    await page.getByRole('button', { name: /Delete conversation Call anxiety reflection/i }).click({ force: true });
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();

    await expect(page.getByText('No conversations yet.')).toBeVisible({ timeout: 5000 });
  });
});
