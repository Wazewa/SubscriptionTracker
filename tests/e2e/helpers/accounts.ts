import { randomUUID } from 'node:crypto';
import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test';
import { deleteUserById, makeTestAdmin, trackCreatedUser } from './db';

export function credentials() {
  return { email: `e2e-${randomUUID()}@example.com`, password: 'Password123!' };
}

type Account = ReturnType<typeof credentials> & { id: number };

async function withAccount(request: APIRequestContext, use: (account: Account) => Promise<void>, admin = false) {
  const account = credentials();
  const result = await request.post('/api/auth/register', {
    data: { ...account, confirmPassword: account.password, personalDataConsent: true },
  });
  expect(result.status()).toBe(201);
  const { userId: id } = await result.json();
  trackCreatedUser(id, account.email);
  try {
    if (admin) await makeTestAdmin(id, account.email);
    await use({ ...account, id });
  } finally {
    await deleteUserById(id);
  }
}

export const test = base.extend<{ user: Account; admin: Account }>({
  user: async ({ request }, use) => withAccount(request, use),
  admin: async ({ request }, use) => withAccount(request, use, true),
});

export async function login(page: Page, account: ReturnType<typeof credentials>, target = '/dashboard') {
  await page.goto('/login');
  await page.locator('#email').fill(account.email);
  await page.locator('#password').fill(account.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(target);
}

export { expect };
