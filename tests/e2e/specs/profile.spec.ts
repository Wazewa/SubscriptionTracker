import { expect, login, test } from '../helpers/accounts';

test('Профиль доступен с клавиатуры и показывает email владельца', async ({ page, user }) => {
  await login(page, user);
  const profile = page.getByRole('link', { name: 'Аккаунт — настройки' });
  await profile.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/settings');
  await expect(page.locator('#settingsEmail')).toHaveValue(user.email);
  await expect(page.locator('#settingsEmail')).not.toBeEditable();
  await expect(page.getByRole('heading', { name: 'Смена пароля' })).toBeVisible();
});
