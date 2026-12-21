import { credentials, expect, login, test } from '../helpers/accounts';
import { deleteUserByEmail, getUserByEmail, trackCreatedUser } from '../helpers/db';

test('Регистрация через форму требует согласия и позволяет войти', async ({ page }) => {
  const account = credentials();
  await page.goto('/login');
  await page.getByRole('link', { name: 'Зарегистрироваться' }).click();
  await expect(page).toHaveURL('/register');
  await expect(page.getByRole('region', { name: 'Регистрация' })).toBeVisible();
  await page.locator('#email').fill(account.email);
  await page.locator('#password').fill(account.password);
  await page.locator('#repeatPassword').fill(account.password);
  const submit = page.getByRole('button', { name: 'Зарегистрироваться' });
  await submit.click();
  await expect(page.locator('#consent-error')).toBeVisible();
  expect(await getUserByEmail(account.email)).toBeNull();
  await page.locator('#personal-data-consent').check();
  await expect(page.locator('#email')).toHaveValue(account.email);
  try {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/api/auth/register') && r.request().method() === 'POST'),
      submit.click(),
    ]);
    expect(response.status()).toBe(201);
    trackCreatedUser((await response.json()).userId, account.email);
    await expect(page).toHaveURL('/login');
    await expect(page.getByText(/Аккаунт создан/)).toBeVisible();
    await login(page, account);
  } finally {
    await deleteUserByEmail(account.email);
  }
});

test('ID 7: Пароли не совпадают (UI)', async ({ page }) => {
  const account = credentials();
  await page.goto('/register');
  await page.locator('#email').fill(account.email);
  await page.locator('#password').fill(account.password);
  await page.locator('#repeatPassword').fill('OtherPassword456!');
  await page.locator('#personal-data-consent').check();

  let registerRequestSent = false;
  page.on('request', req => {
    if (req.url().endsWith('/api/auth/register') && req.method() === 'POST') {
      registerRequestSent = true;
    }
  });

  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await expect(page.getByText('Пароли не совпадают.')).toBeVisible();
  await expect(page).toHaveURL('/register');
  expect(registerRequestSent).toBe(false);
  expect(await getUserByEmail(account.email)).toBeNull();
});
