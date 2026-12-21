import { expect, type Page } from '@playwright/test';

export async function editTemplate(page: Page, name: string) {
  await page.getByLabel('Поиск по названию').fill(name);
  const row = page.getByRole('row').filter({ hasText: name });
  await row.getByLabel('Действия: ' + name).click();
  await row.getByRole('button', { name: 'Изменить' }).click();
  await expect(page.getByLabel('Название шаблона')).toHaveValue(name);
}

export async function catalog(page: Page, name: string) {
  const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/templates');
  await page.goto('/subscriptions/new');
  expect((await response).status()).toBe(200);
  await page.getByLabel('Поиск шаблона').fill(name);
  await expect(page.getByText('Загружаем шаблоны…')).toHaveCount(0);
  return page.getByRole('button').filter({ has: page.getByText(name, { exact: true }) });
}
