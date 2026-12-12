import { Page, expect } from '@playwright/test';

const API_BASE = '/api/v0/auth';
const TEST_PASSWORD = 'TestPassword123!';

export interface TestUser {
  email: string;
  password: string;
  access_token?: string;
}

export async function createUser(page: Page): Promise<TestUser> {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.com`;

  const res = await page.request.post(`${API_BASE}/register`, {
    data: { email, password: TEST_PASSWORD, confirm_password: TEST_PASSWORD },
  });

  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Failed to create user ${email}: ${res.status()} ${body}`);
  }

  return { email, password: TEST_PASSWORD };
}

export async function loginAsUser(page: Page, user: TestUser): Promise<void> {
  const res = await page.request.post(`${API_BASE}/login`, {
    data: { email: user.email, password: user.password },
  });

  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Login failed for ${user.email}: ${res.status()} ${body}`);
  }

  const data = await res.json();
  const token = data.access_token;

  // Extract refresh_token from response headers if present
  const cookies = await page.context().cookies();
  const refreshCookie = cookies.find(c => c.name === 'refresh_token');

  const cookieList = [
    { name: 'access_token', value: token, path: '/', domain: 'localhost' },
    { name: 'session_exists', value: '1', path: '/', domain: 'localhost' },
  ];
  if (refreshCookie) {
    cookieList.push({ name: 'refresh_token', value: refreshCookie.value, path: '/api/v0/auth/refresh', domain: 'localhost' });
  }
  await page.context().addCookies(cookieList);
  await page.goto('/');
  await dismissAlphaModal(page);
}

export const JOURNAL_HEADING = 'Journal';

export async function goToSettings(page: Page): Promise<void> {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings', exact: true }).click();
}

export async function createJournalEntry(page: Page, title: string, content: string): Promise<void> {
  const titleInput = page.locator('input[placeholder="Title..."]');
  if (!(await titleInput.isVisible({ timeout: 1000 }).catch(() => false))) {
    await page.getByRole('button', { name: 'Write', exact: true }).click();
  }
  await expect(titleInput).toBeVisible({ timeout: 5000 });

  await page.fill('input[placeholder="Title..."]', title);
  await page.locator('.ProseMirror').fill(content);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Back to journal' }).click();
  await expect(page.locator('h2').filter({ hasText: title }).first()).toBeVisible({ timeout: 5000 });
}

export async function dismissAlphaModal(page: Page): Promise<void> {
  try {
    const gotItBtn = page.getByRole('button', { name: 'Got it' });
    await gotItBtn.waitFor({ state: 'visible', timeout: 5000 });
    await gotItBtn.click();
    await expect(gotItBtn).not.toBeVisible();
  } catch {
    // Modal did not appear or was already closed
  }
}
