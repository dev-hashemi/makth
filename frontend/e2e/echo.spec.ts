import {test,expect} from '@playwright/test';
import {createUser,loginAsUser,goToSettings} from './fixtures';

test('opt in, finish writing, and reflect on an exact earlier passage',async ({page})=>{
  test.skip(process.env.ECHO_SMOKE !== '1','Uses the isolated Echo fixture server');
  test.setTimeout(65000);
  const user=await createUser(page);
  await loginAsUser(page,user);
  const earlier='I keep working late to impress my boss.';
  const saved=await page.request.post('/api/v0/journals',{data:{
    title:'Yesterday',created_at:'2025-01-01T12:00:00Z',
    content_json:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:earlier}]}]}
  }});
  expect(saved.ok()).toBeTruthy();
  await goToSettings(page);
  await expect(page.locator('#echo-notice')).toContainText('Groq or a provider reached through OpenRouter');
  const toggle=page.getByRole('switch',{name:'Echo'});
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked','true');
  await page.getByRole('button',{name:'Write',exact:true}).click();
  const text=page.locator('.ProseMirror');
  await text.fill('Working late for praise again.');
  await expect(page.getByText('Write about this')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Back to journal'}).click();
  const echo=page.getByRole('region',{name:'Echo'});
  await expect(echo).toBeVisible({timeout:35000});
  await expect(echo.locator('blockquote')).toHaveText(earlier);
  await echo.getByText('Write about this').click();
  await expect(text.locator('blockquote')).toHaveText(earlier);
  await expect(text).not.toContainText('Both mention');
});
