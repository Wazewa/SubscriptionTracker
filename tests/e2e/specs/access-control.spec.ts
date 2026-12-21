import { expect, login, test } from '../helpers/accounts';

test('Обычный пользователь не может открыть админку и создать шаблон', async ({ page, user, request }) => {
  await login(page, user);
  await expect(page.locator('a[href="/admin/templates"]')).toHaveCount(0);
  await page.goto('/admin/templates');
  await expect(page).toHaveURL('/dashboard');
  const token = await page.evaluate(() => sessionStorage.getItem('subscription-tracker.token'));
  const headers = { Authorization: `Bearer ${token}` };
  const path = '/api/admin/templates';
  expect((await request.get(path, { headers })).status()).toBe(403);
  const result = await request.post(path, { headers, data: { name: 'Недоступный черновик' } });
  expect(result.status()).toBe(403);
});
