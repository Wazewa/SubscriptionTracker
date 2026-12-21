import { expect, login, test } from '../helpers/accounts';
import { countSubscriptionsByUserEmail } from '../helpers/db';

test('Остаться сохраняет черновик, Уйти отбрасывает изменения', async ({ page, user }) => {
  await login(page, user);
  await page.goto('/subscriptions/new');
  const name = page.locator('#subscription-name');
  await name.fill('Черновик');
  await page.locator('#subscription-price').fill('350');
  const settings = page.getByRole('link', { name: 'Аккаунт — настройки' });
  await settings.click();
  const dialog = page.getByRole('dialog', { name: 'Вы уверены, что хотите уйти?' });
  await dialog.getByRole('button', { name: 'Остаться' }).click();
  await expect(page).toHaveURL('/subscriptions/new');
  await expect(name).toHaveValue('Черновик');
  await expect(page.locator('#subscription-price')).toHaveValue('350');
  await settings.click();
  await dialog.getByRole('button', { name: 'Уйти' }).click();
  await expect(page).toHaveURL('/settings');
  expect(await countSubscriptionsByUserEmail(user.email)).toBe(0);
});
