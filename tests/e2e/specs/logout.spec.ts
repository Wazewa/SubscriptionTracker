import { expect, login, test } from '../helpers/accounts';

test('После выхода закрытые страницы недоступны', async ({ page, user }) => {
  await login(page, user);
  await page.getByRole('button', { name: 'Выйти', exact: true }).click();
  await expect(page).toHaveURL('/login');
  expect(await page.evaluate(() => sessionStorage.getItem('subscription-tracker.token'))).toBeNull();
  await page.goto('/subscriptions');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('heading', { name: 'Вход в систему' })).toBeVisible();
});
