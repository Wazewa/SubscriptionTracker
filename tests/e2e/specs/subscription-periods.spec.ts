import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { trackCreatedUser } from '../helpers/tracker';

const periods = [
  { value: 'quarterly', label: 'Каждые 3 месяца', api: 'QUARTERLY' },
  { value: 'semi_annually', label: 'Каждые 6 месяцев', api: 'SEMI_ANNUALLY' },
] as const;

test('calendar periods can be created, filtered and changed using the local API', async ({ page, request }) => {
  const email = `e2e-periods-${randomUUID()}@example.com`;
  const password = 'Password123!';
  const registration = await request.post('/api/auth/register', {
    data: { email, password, confirmPassword: password, personalDataConsent: true },
  });
  expect(registration.status()).toBe(201);
  trackCreatedUser((await registration.json()).userId, email);

  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  const now = new Date();
  const paymentDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 0)).toISOString().slice(0, 10);
  const formPeriod = page.locator('#subscription-period');
  const filter = page.getByRole('combobox', { name: 'Период', exact: true });
  const row = (name: string) => page.getByRole('row').filter({ has: page.getByText(name, { exact: true }) });
  const subscriptions: { id: number; name: string; period: (typeof periods)[number] }[] = [];

  for (const period of periods) {
    const name = `Подписка — ${period.label}`;
    await page.goto('/subscriptions/new');
    await page.locator('#subscription-name').fill(name);
    await page.locator('#subscription-price').fill('1200');
    await formPeriod.selectOption({ label: period.label });
    await expect(page.getByLabel('Количество дней')).toHaveCount(0);
    await page.locator('#subscription-date').fill(paymentDate);
    await page.locator('#subscription-category').selectOption({ label: 'Музыка' });

    const [response] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === '/api/subscriptions'
        && response.request().method() === 'POST'),
      page.getByRole('button', { name: 'Сохранить', exact: true }).click(),
    ]);
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON()).toMatchObject({ period: period.api, periodDays: null, nextPaymentDate: paymentDate });
    const result = await response.json();
    expect(result).toMatchObject({ period: period.api, periodDays: null, nextPaymentDate: paymentDate });
    subscriptions.push({ id: result.id, name, period });

    await expect(page).toHaveURL(/\/subscriptions$/);
    await expect(row(name).getByRole('cell', { name: period.label, exact: true })).toBeVisible();
    await expect(row(name).locator('time')).toHaveAttribute('datetime', paymentDate);
  }

  await page.reload();
  await expect(filter.locator('option')).toHaveText([
    'Все периоды', 'Ежедневно', 'Еженедельно', 'Ежемесячно', periods[0].label, periods[1].label, 'Ежегодно', 'Свой период',
  ]);
  for (const subscription of subscriptions) {
    await filter.selectOption(subscription.period.value);
    await expect(row(subscription.name)).toBeVisible();
    await expect(page.getByRole('row').filter({ has: page.getByText(/^Подписка — /) })).toHaveCount(1);
  }

  for (const subscription of subscriptions) {
    const updatedPeriod = subscription.period === periods[0] ? periods[1] : periods[0];
    await page.goto(`/subscriptions/${subscription.id}/edit`);
    await expect(formPeriod).toHaveValue(subscription.period.value);
    await expect(page.locator('#subscription-price')).toHaveValue('1200.00');
    await expect(page.locator('#subscription-date')).toHaveValue(paymentDate);
    await formPeriod.selectOption(updatedPeriod.value);

    const [response] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === `/api/subscriptions/${subscription.id}`
        && response.request().method() === 'PUT'),
      page.getByRole('button', { name: 'Сохранить изменения', exact: true }).click(),
    ]);
    expect(response.ok()).toBe(true);
    expect(response.request().postDataJSON()).toMatchObject({ period: updatedPeriod.api, periodDays: null, nextPaymentDate: paymentDate });
    expect(await response.json()).toMatchObject({ period: updatedPeriod.api, periodDays: null, nextPaymentDate: paymentDate });

    await expect(page).toHaveURL(/\/subscriptions$/);
    await page.reload();
    await expect(row(subscription.name).getByRole('cell', { name: updatedPeriod.label, exact: true })).toBeVisible();
    await page.goto(`/subscriptions/${subscription.id}/edit`);
    await expect(formPeriod).toHaveValue(updatedPeriod.value);
  }

  await page.goto('/dashboard');
  for (const [heading, monthlyAmount] of [['Ежеквартальные', 400], ['Полугодовые', 200]] as const) {
    const group = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: heading, exact: true }) });
    await expect(group).toContainText('1 подписка');
    await expect(group).toContainText(new RegExp(`\\b${monthlyAmount}\\s*₽`));
  }
});
