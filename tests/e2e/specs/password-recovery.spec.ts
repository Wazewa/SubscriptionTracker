import type { APIRequestContext, Page } from '@playwright/test';
import { expect, login, test } from '../helpers/accounts';
import { expireResetLink } from '../helpers/db';

const mailpit = process.env.MAILPIT_URL || 'http://127.0.0.1:8025';

async function requestLink(page: Page, request: APIRequestContext, email: string) {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Забыли пароль?' }).click();
  await page.locator('#recovery-email').fill(email);
  await page.getByRole('button', { name: 'Отправить ссылку для восстановления' }).click();
  await expect(page.getByRole('heading', { name: 'Проверьте почту' })).toBeVisible();

  let id: string | undefined;
  await expect.poll(async () => {
    const response = await request.get(mailpit + '/api/v1/search', { params: { query: 'to:' + email } });
    expect(response.ok()).toBe(true);
    const { messages } = await response.json();
    id = messages.find((m: { To: { Address: string }[] }) => m.To.some(to => to.Address === email))?.ID;
    return Boolean(id);
  }, { timeout: 15000, message: 'Ожидаем письмо в Mailpit для тестового пользователя' }).toBe(true);
  const message = await request.get(mailpit + '/api/v1/message/' + id);
  const { Text } = await message.json();
  const link = Text.match(/https?:\/\/\S+\/reset-password\?token=\S+/)?.[0];
  expect(link).toBeTruthy();
  const url = new URL(link);
  expect(url.pathname).toBe('/reset-password');
  expect(url.searchParams.get('token')).toBeTruthy();
  const removed = await request.delete(mailpit + '/api/v1/messages', { data: { IDs: [id] } });
  expect(removed.ok()).toBe(true);
  return url.pathname + url.search;
}

async function invalidLink(page: Page, link: string) {
  await page.goto(link);
  await expect(page.getByRole('heading', { name: /Ссылка.*недействительна/ })).toBeVisible();
  await expect(page.locator('#newPassword, #confirmNewPassword')).toHaveCount(0);
}

test('Восстановление по письму, вход с новым паролем и одноразовость ссылки', async ({ page, user, request }) => {
  const link = await requestLink(page, request, user.email);
  await page.goto(link);
  const password = 'Recovered456!';
  await page.locator('#newPassword').fill(password);
  await page.getByRole('button', { name: 'Показать новый пароль' }).click();
  await expect(page.locator('#newPassword')).toHaveAttribute('type', 'text');
  await page.locator('#confirmNewPassword').fill(password);
  await page.getByRole('button', { name: 'Сохранить новый пароль' }).click();
  await expect(page).toHaveURL('/login');
  await invalidLink(page, link);
  await login(page, { email: user.email, password });
});

test('Истёкшая ссылка не позволяет изменить пароль', async ({ page, user, request }) => {
  const link = await requestLink(page, request, user.email);
  await expireResetLink(user.id);
  await invalidLink(page, link);
  await login(page, user);
});

test('Ссылка без токена не открывает форму нового пароля', async ({ page }) => {
  await invalidLink(page, '/reset-password');
});
