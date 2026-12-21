import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import {
  trackCreatedUser,
  deleteTrackedUsers,
  countSubscriptionsByUserEmail,
  deleteSubscriptionsByUserEmail,
} from '../helpers/db';

const API_BASE = 'http://localhost:8080';

const USER = {
  email: 'dashboard_e2e_user@example.com',
  password: 'Password123!',
};

const today = new Date().toISOString().slice(0, 10);

async function login(page: Page) {
  await page.goto('/login');
  await page.locator('#email').fill(USER.email);
  await page.locator('#password').fill(USER.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.describe('Проверка дашборда (Dashboard E2E)', () => {
  let authToken = '';
  let categoryIds: Map<string, number>;

  test.beforeAll(async ({ request }) => {
    await deleteTrackedUsers();

    const registerRes = await request.post(`${API_BASE}/api/auth/register`, {
      data: {
        email: USER.email,
        password: USER.password,
        confirmPassword: USER.password,
        personalDataConsent: true,
      },
    });
    expect(registerRes.status()).toBe(201);
    const regBody = await registerRes.json();
    trackCreatedUser(regBody.userId, USER.email);

    const loginRes = await request.post(`${API_BASE}/api/auth/login`, {
      data: {
        email: USER.email,
        password: USER.password,
      },
    });
    expect(loginRes.status()).toBe(200);
    const loginBody = await loginRes.json();
    authToken = loginBody.token;
    const response = await request.get(`${API_BASE}/api/categories`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    expect(response.status()).toBe(200);
    const rows: { name: string; categoryId: number }[] = await response.json();
    categoryIds = new Map(rows.map(row => [row.name, row.categoryId]));
  });

  test.beforeEach(async () => {
    await deleteSubscriptionsByUserEmail(USER.email);
  });

  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test.afterAll(async () => {
    await deleteTrackedUsers();
    const count = await countSubscriptionsByUserEmail(USER.email);
    expect(count).toBe(0);
  });

  // Docker serves the production build. Exercise the real session and dashboard API.
  const stats = (page: Page) => page.getByRole('region', { name: 'Карточки статистики подписок' });
  const categories = (page: Page) => page.getByRole('region', { name: 'Расходы по категориям' });
  const upcoming = (page: Page) => page.getByRole('region', { name: 'Ближайшие списания' });
  const details = (page: Page) => categories(page).getByRole('button', { name: /Подробнее/ });
  const showAll = (page: Page) => upcoming(page).getByRole('button', { name: 'Все ближайшие списания' });
  const monthly = (page: Page) => page.getByRole('article', { name: 'Подписки обходятся в месяц' });
  const scheduled = (page: Page) => page.getByRole('article', { name: /Реально спишется/ });
  const summaryUrl = '**/api/dashboard/summary*';
  const categoriesUrl = '**/api/dashboard/categories*';

  async function seed(request: APIRequestContext, {
    name = 'Музыкальный сервис', amount = 400, period = 'MONTHLY',
    periodDays = undefined as number | undefined,
    nextPaymentDate = today, category = 'Музыка',
  } = {}) {
    const categoryId = categoryIds.get(category);
    expect(categoryId, category).toBeDefined();
    const response = await request.post(`${API_BASE}/api/subscriptions`, {
      headers: { Authorization: `Bearer ${authToken}` },
      data: { name, amount, currency: 'RUB', period, periodDays, nextPaymentDate, categoryId },
    });
    expect(response.status()).toBe(201);
  }

  async function openModal(page: Page, request: APIRequestContext, kind: 'categories' | 'payments') {
    await seed(request);
    await login(page);
    await (kind === 'categories' ? details(page) : showAll(page)).click({ timeout: 5000 });
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAccessibleName(kind === 'categories' ? 'Расходы по категориям' : 'Все ближайшие списания');
    return dialog;
  }

  test('ID 1: Успешное открытие дашборда', async ({ page, request }) => {
    await seed(request);
    await login(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Дашборд' })).toBeVisible();
    await expect(stats(page)).toHaveAttribute('aria-busy', 'false');
    await expect(monthly(page)).toContainText(/400\s*₽/);
  });

  test('ID 2: Месячная стоимость годовой подписки', async ({ page, request }) => {
    await seed(request, { name: 'Годовая', amount: 1200, period: 'YEARLY' });
    await login(page);
    await expect(monthly(page)).toContainText(/100\s*₽/);
  });

  test('ID 3: Реальные списания за текущий месяц', async ({ page, request }) => {
    await seed(request, { name: 'Кино', amount: 3280 });
    await login(page);
    await expect(scheduled(page)).toContainText(/3\s*280\s*₽/);
  });

  for (const [id, label, card, amount] of [
    [4, 'месячной стоимости', monthly, /^100\s*₽$/],
    [5, 'календарной суммы списаний', scheduled, /^1\s*200\s*₽$/],
  ] as const) {
    test(`ID ${id}: Изменение ${label} после добавления подписки`, async ({ page, request }) => {
      await login(page);
      await expect(card(page)).toContainText(/0\s*₽/);
      await seed(request, { name: 'Годовая', amount: 1200, period: 'YEARLY' });
      await page.reload();
      await expect(card(page).locator('p').first()).toHaveText(amount);
    });
  }

  test('ID 6: Переключение месяца сводки', async ({ page, request }) => {
    await seed(request);
    await login(page);
    await expect(scheduled(page)).toContainText(/400\s*₽/);
    const previous = new Date(today.slice(0, 7) + '-01T00:00:00Z');
    previous.setUTCMonth(previous.getUTCMonth() - 1);
    await page.getByLabel('Месяц сводки').fill(previous.toISOString().slice(0, 7));
    await expect(scheduled(page).locator('p').first()).toHaveText(/0\s*₽/);
  });

  test('ID 7: Состав суммы по периодичности', async ({ page, request }) => {
    // Каждая группа даёт 52 ₽ в месяц (12 × 52 / 12 для еженедельной),
    // CUSTOM 90 дней (диапазон 85–95) относится к ежеквартальным.
    const groups = [
      ['MONTHLY', 'Ежемесячные', 52, undefined],
      ['WEEKLY', 'Еженедельные', 12, undefined],
      ['QUARTERLY', 'Ежеквартальные', 156, undefined],
      ['SEMI_ANNUALLY', 'Полугодовые', 312, undefined],
      ['YEARLY', 'Ежегодные', 624, undefined],
      ['CUSTOM', 'Свой квартал', 156, 90],
    ] as const;
    for (const [period, name, amount, periodDays] of groups) {
      await seed(request, { name, amount, period, periodDays });
    }
    await login(page);
    await expect(monthly(page)).toContainText(/312\s*₽/);
    const breakdown = page.getByRole('region', { name: /Из чего складывается сумма/ });
    const expected = [
      ['Ежемесячные', '1 подписка', /52\s*₽/, '17%'],
      ['Еженедельные', '1 подписка', /52\s*₽/, '17%'],
      ['Ежеквартальные', '2 подписки', /104\s*₽/, '33%'],
      ['Полугодовые', '1 подписка', /52\s*₽/, '17%'],
      ['Ежегодные', '1 подписка', /52\s*₽/, '16%'],
    ] as const;
    for (const [name, countText, sumPattern, share] of expected) {
      const row = breakdown.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
      await expect(row).toContainText(countText);
      await expect(row).toContainText(sumPattern);
      await expect(row).toContainText(share);
    }
  });

  test('Суммы только в рублях на дашборде и в формах подписки', async ({ page, request }) => {
    await seed(request);
    await login(page);
    await expect(monthly(page)).toContainText(/400\s*₽/);
    await expect(page.getByText(/курс валют|курс доллара|USD|EUR/i)).toHaveCount(0);
    await page.goto('/subscriptions');
    await page.getByRole('button', { name: 'Действия для подписки Музыкальный сервис' }).click();
    await page.getByRole('menuitem', { name: 'Изменить' }).click();
    await expect(page.locator('#subscription-price')).toHaveValue('400.00');
    for (const mode of ['edit', 'new']) {
      if (mode === 'new') await page.goto('/subscriptions/new');
      await expect(page.locator('label[for="subscription-price"]')).toContainText('₽');
      await expect(page.getByRole('combobox', { name: /валют/i })).toHaveCount(0);
      await expect(page.getByText(/курс валют|курс доллара|USD|EUR/i)).toHaveCount(0);
    }
  });

  test('ID 8: Расходы по категориям', async ({ page, request }) => {
    await seed(request);
    await login(page);
    await expect(categories(page).getByRole('list')).toContainText('Музыка');
    const chartSvg = categories(page).locator('svg').first();
    await expect(chartSvg).toBeVisible();
    const fills = await chartSvg.locator('path').evaluateAll(paths =>
      paths.map(p => (p.getAttribute('fill') || '').toLowerCase())
    );
    expect(fills.length).toBeGreaterThan(0);
    for (const fill of fills) {
      expect(fill).not.toBe('#ff4fe2');
    }
  });

  test('ID 9: Категория «Другое»', async ({ page, request }) => {
    await seed(request, { name: 'Основная', amount: 1000, category: 'Музыка' });
    await seed(request, { name: 'Кинозал', amount: 5, category: 'Кино' });
    await seed(request, { name: 'Мелочь', amount: 10, category: 'Другое' });
    await login(page);
    const otherItems = categories(page).getByRole('list').getByRole('listitem').filter({ hasText: 'Другое' });
    await expect(otherItems).toHaveCount(1);
    await expect(otherItems.first()).toContainText(/Другое\s*15,00\s*₽/);
  });

  test('ID 10: Открытие и закрытие расходов по категориям', async ({ page, request }) => {
    const dialog = await openModal(page, request, 'categories');
    await dialog.getByRole('button', { name: 'Закрыть окно' }).click();
    await expect(dialog).toBeHidden();
  });

  test('ID 11: Доля и сумма расходов по категории', async ({ page, request }) => {
    await seed(request, { name: 'Фильмы', amount: 600, category: 'Кино' });
    await seed(request);
    await login(page);
    await categories(page).getByRole('button', { name: /Музыка/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('progressbar', { name: /Музыка/ })).toHaveAttribute('aria-valuenow', '40');
    await expect(dialog.getByRole('progressbar', { name: /Кино/ })).toHaveAttribute('aria-valuenow', '60');
    await expect(dialog).toContainText(/Всего за месяц\s*1\s*000,00\s*₽/);
    await expect(dialog).toContainText(/400,00\s*₽/);
    await expect(dialog).toContainText(/600,00\s*₽/);
  });

  test('ID 12: Переключение периода расходов', async ({ page, request }) => {
    const dialog = await openModal(page, request, 'categories');
    const period = dialog.getByRole('combobox');
    await period.selectOption({ index: 1 });
    await expect(dialog).toContainText('За этот месяц расходов нет.');
    await period.selectOption({ index: 0 });
    await expect(dialog).toContainText('Музыка');
  });

  for (const [id, kind, title] of [[13, 'categories', 'расходов'], [18, 'payments', 'списаний']] as const) {
    test(`ID ${id}: Переход ко всем подпискам из окна ${title}`, async ({ page, request }) => {
      const dialog = await openModal(page, request, kind);
      await dialog.getByRole('link', { name: 'Все подписки' }).click();
      await expect(page).toHaveURL(/\/subscriptions$/);
      await expect(page.getByRole('row').filter({ hasText: 'Музыкальный сервис' })).toBeVisible();
    });
  }

  test('ID 14: Ближайшие списания', async ({ page, request }) => {
    const dates = [1, 2, 3, 4, 5].map(days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10));
    for (const i of [4, 1, 3, 0, 2]) await seed(request, { name: 'Платёж ' + i, nextPaymentDate: dates[i] });
    await login(page);
    const times = upcoming(page).getByRole('table').locator('time');
    await expect(times).toHaveCount(4);
    expect(await times.evaluateAll(nodes => nodes.map(n => n.getAttribute('datetime')))).toEqual(dates.slice(0, 4));
  });

  test('ID 15: Все ближайшие списания', async ({ page, request }) => {
    const dialog = await openModal(page, request, 'payments');
    await expect(dialog.getByRole('listitem')).toContainText('Музыкальный сервис');
  });

  test('ID 16: Итоговая сумма предстоящих платежей', async ({ page, request }) => {
    await seed(request, { name: 'Кино', amount: 199 });
    const dialog = await openModal(page, request, 'payments');
    await expect(dialog).toContainText(/Итого предстоящих платежей:\s*599,00\s*₽/);
  });

  test('ID 17: Фильтрация ближайших списаний по месяцу', async ({ page, request }) => {
    const next = new Date(today.slice(0, 7) + '-01T00:00:00Z');
    next.setUTCMonth(next.getUTCMonth() + 1);
    const date = next.toISOString().slice(0, 10);
    await seed(request, { name: 'Будущий платёж', amount: 200, nextPaymentDate: date });
    const dialog = await openModal(page, request, 'payments');
    await expect(dialog.getByRole('listitem')).toHaveCount(2);
    await dialog.getByRole('combobox').selectOption(date.slice(0, 7));
    await expect(dialog.getByRole('listitem')).toHaveCount(1);
    await expect(dialog.getByRole('listitem')).toContainText('Будущий платёж');
    await expect(dialog).toContainText(/Итого предстоящих платежей:\s*200,00\s*₽/);
  });

  test('ID 19: Нет подписок', async ({ page }) => {
    await login(page);
    await expect(categories(page)).toContainText('У вас пока нет подписок');
  });

  test('ID 20: Нулевые расходы', async ({ page }) => {
    await login(page);
    for (const card of [monthly(page), scheduled(page)]) {
      await expect(card.locator('p').first()).toHaveText(/0\s*₽/);
    }
  });

  test('ID 21: Нет ближайших списаний', async ({ page }) => {
    await login(page);
    await expect(upcoming(page)).toContainText('Предстоящих списаний нет.');
  });

  test('ID 22: Детализация расходов недоступна без данных', async ({ page }) => {
    await login(page);
    await expect(categories(page)).toHaveAttribute('aria-busy', 'false');
    await expect(details(page)).toBeDisabled();
  });

  test('ID 23: Все списания недоступны без данных', async ({ page }) => {
    await login(page);
    await expect(upcoming(page)).toHaveAttribute('aria-busy', 'false');
    await expect(showAll(page)).toBeDisabled();
  });

  test('ID 24: Повторная загрузка сводки после ошибки', async ({ page }) => {
    await page.route(summaryUrl, route => route.fulfill({ status: 500 }));
    await login(page);
    await expect(stats(page).getByRole('alert')).toBeVisible();
    await page.unroute(summaryUrl);
    await stats(page).getByRole('button', { name: 'Повторить загрузку сумм' }).click();
    await expect(monthly(page)).toContainText(/0\s*₽/);
  });

  test('ID 25: Ошибка загрузки категорий в окне расходов', async ({ page, request }) => {
    const dialog = await openModal(page, request, 'categories');
    await page.route(categoriesUrl, route => route.fulfill({ status: 500 }));
    await dialog.getByRole('combobox').selectOption({ index: 1 });
    await expect(dialog.getByRole('alert')).toContainText('Не удалось загрузить категории');
  });

  test('ID 26: Загрузка сводки', async ({ page }) => {
    const gate = Promise.withResolvers<void>();
    await page.route(summaryUrl, async route => { await gate.promise; await route.continue(); });
    try {
      await login(page);
      await expect(stats(page)).toHaveAttribute('aria-busy', 'true');
      await expect(stats(page).locator('.skeleton')).toHaveCount(2);
    } finally { gate.resolve(); }
    await expect(stats(page)).toHaveAttribute('aria-busy', 'false');
  });

  test('ID 27: Загрузка категорий в окне расходов', async ({ page, request }) => {
    const dialog = await openModal(page, request, 'categories');
    const gate = Promise.withResolvers<void>();
    await page.route(categoriesUrl, async route => { await gate.promise; await route.continue(); });
    try {
      await dialog.getByRole('combobox').selectOption({ index: 1 });
      await expect(dialog.getByRole('status')).toContainText('Загрузка категорий');
    } finally { gate.resolve(); }
    await expect(dialog).toContainText('За этот месяц расходов нет.');
  });

  test('ID 28: Прокрутка большого списка ближайших списаний', async ({ page, request }) => {
    for (let i = 1; i <= 15; i++) await seed(request, { name: 'Сервис ' + i });
    const dialog = await openModal(page, request, 'payments');
    const items = dialog.getByRole('listitem');
    await expect(items).toHaveCount(16);
    await items.last().scrollIntoViewIfNeeded();
    await expect(items.last()).toBeInViewport();
  });
});
