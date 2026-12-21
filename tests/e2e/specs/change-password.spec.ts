import { expect, login, test } from '../helpers/accounts';

test('Смена пароля завершает старую сессию и позволяет войти с новым паролем', async ({ page, user, request }) => {
  await login(page, user);
  const token = await page.evaluate(() => sessionStorage.getItem('subscription-tracker.token'));
  expect(token).toBeTruthy();
  await page.goto('/settings');
  const password = 'Changed456!';
  await page.locator('#currentPassword').fill(user.password);
  await page.locator('#newPassword').fill(password);
  await page.locator('#confirmNewPassword').fill(password);
  await page.getByRole('button', { name: 'Изменить пароль' }).click();
  await expect(page).toHaveURL('/login');
  const oldSession = await request.get('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } });
  expect(oldSession.status()).toBe(401);
  const oldLogin = await request.post('/api/auth/login', { data: { email: user.email, password: user.password } });
  expect(oldLogin.status()).toBe(401);
  await login(page, { email: user.email, password });
});
