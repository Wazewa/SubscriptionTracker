import { randomUUID } from 'node:crypto';
import { expect, login, test } from '../helpers/accounts';
import { deleteTestTemplate } from '../helpers/db';
import { catalog, editTemplate } from '../helpers/templates';

test('Администратор создаёт черновик, публикует и архивирует шаблон', async ({ page, browser, admin, user }) => {
  const name = 'Каталог ' + randomUUID().slice(0, 8);
  const customer = await browser.newPage();
  let id: number | undefined;
  try {
    await login(customer, user);
    await login(page, admin, '/admin/templates');
    await page.getByRole('button', { name: 'Создать шаблон' }).click();
    await page.getByLabel('Название шаблона').fill(name);
    await page.getByRole('button', { name: 'Опубликовать' }).click();
    await expect(page.getByText('Для публикации выберите категорию и период оплаты.')).toBeVisible();
    const [created] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/api/admin/templates') && r.request().method() === 'POST'),
      page.getByRole('button', { name: 'Сохранить черновик' }).click(),
    ]);
    expect(created.status()).toBe(201);
    const draft = await created.json();
    id = draft.id;
    expect(draft.status).toBe('DRAFT');
    await expect(await catalog(customer, name)).toHaveCount(0);
    await expect(customer.getByText('Ничего не найдено')).toBeVisible();
    await expect(customer.getByRole('button', { name: 'Создать вручную' })).toBeVisible();

    await editTemplate(page, name);
    await page.getByLabel('Категория').selectOption({ label: 'Музыка' });
    await page.getByLabel('Период').selectOption('MONTHLY');
    await page.getByLabel('Стоимость, ₽').fill('320');
    await page.getByRole('button', { name: 'Опубликовать' }).click();
    const row = page.getByRole('row').filter({ hasText: name });
    await expect(row).toContainText('Опубликован');
    await expect(await catalog(customer, name)).toBeVisible();
    await row.getByLabel('Действия: ' + name).click();
    await expect(row.getByRole('button', { name: 'Удалить', exact: true })).toHaveCount(0);
    await row.getByRole('button', { name: 'Архивировать' }).click();
    await expect(row).toContainText('В архиве');
    await expect(await catalog(customer, name)).toHaveCount(0);
    await expect(customer.getByText('Ничего не найдено')).toBeVisible();
  } finally {
    await customer.close();
    if (id !== undefined) await deleteTestTemplate(id);
  }
});

test('Иконки неподдерживаемого формата и больше 1 МБ отклоняются', async ({ page, admin }) => {
  await login(page, admin, '/admin/templates');
  await page.getByRole('button', { name: 'Создать шаблон' }).click();
  const file = page.locator('input[type=file]');
  for (const invalid of [
    { name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('text') },
    { name: 'large.png', mimeType: 'image/png', buffer: Buffer.alloc(1048577) },
  ]) {
    await file.setInputFiles(invalid);
    await expect(page.getByText('Выберите PNG или WebP размером до 1 МБ.')).toBeVisible();
    await expect(file).toHaveValue('');
    await page.getByRole('button', { name: 'К списку' }).click();
    await page.getByRole('button', { name: 'Создать шаблон' }).click();
  }
});

test('Дублирующееся название вызывает предупреждение, удаление черновика требует подтверждения', async ({ page, admin }) => {
  const name = 'Дубликат ' + randomUUID().slice(0, 8);
  const ids: number[] = [];
  try {
    await login(page, admin, '/admin/templates');
    for (let i = 0; i < 2; i++) {
      await page.getByRole('button', { name: 'Создать шаблон' }).click();
      await page.getByLabel('Название шаблона').fill(name);
      const [response] = await Promise.all([
        page.waitForResponse(r => r.url().endsWith('/api/admin/templates') && r.request().method() === 'POST'),
        page.getByRole('button', { name: 'Сохранить черновик' }).click(),
      ]);
      expect(response.status()).toBe(201);
      ids.push((await response.json()).id);
      await expect(page.getByRole('row').filter({ hasText: name })).toHaveCount(i + 1);
    }
    await expect(page.getByText(/Название совпадает с другим шаблоном/)).toBeVisible();
    await page.getByLabel('Поиск по названию').fill(name);
    await page.getByLabel('Статус', { exact: true }).selectOption('DRAFT');
    const rows = page.getByRole('row').filter({ hasText: name });
    await expect(rows).toHaveCount(2);
    await rows.first().getByLabel('Действия: ' + name).click();
    const remove = rows.first().getByRole('button', { name: 'Удалить', exact: true });
    page.once('dialog', dialog => dialog.dismiss());
    await remove.click();
    await expect(rows).toHaveCount(2);
    page.once('dialog', dialog => dialog.accept());
    await remove.click();
    await expect(rows).toHaveCount(1);
  } finally {
    for (const id of ids) await deleteTestTemplate(id);
  }
});
