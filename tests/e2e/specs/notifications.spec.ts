import { test, expect, Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import {
  createSubscriptionInDb,
  deleteUserById,
  getSubscriptionById,
  trackCreatedUser,
} from "../helpers/db";

const API_BASE = "http://localhost:8080";
const USER = {
  email: `notifications_${randomUUID()}@example.com`,
  password: "Password123!",
};

const db = new Pool({
  host: process.env.POSTGRES_HOST || "localhost",
  port: Number(process.env.POSTGRES_PORT) || 5432,
  database: process.env.POSTGRES_DB || "subscriptions",
  user: process.env.POSTGRES_USER || "postgres",
  password: process.env.POSTGRES_PASSWORD || "postgres",
});

function dateInDays(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const authLimit = Number(process.env.RATE_LIMIT_AUTH_PER_MINUTE) || 10;
const apiLimit = Number(process.env.RATE_LIMIT_API_PER_MINUTE) || 120;
const loginInterval = Math.ceil(60_000 / authLimit) + 100;
const scenarioInterval = Math.max(
  loginInterval,
  Math.ceil((60_000 * 18) / apiLimit),
);
let nextLogin = 0;

async function login(page: Page) {
  if (nextLogin > Date.now()) await delay(nextLogin - Date.now());
  nextLogin = Date.now() + scenarioInterval;
  await page.goto("/login");
  await page.locator("#email").fill(USER.email);
  await page.locator("#password").fill(USER.password);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

const bell = (page: Page) =>
  page.getByRole("button", { name: /Открыть уведомления/ });
const cards = (page: Page) => page.locator("article.inbox-card");
const tab = (page: Page, name: string) =>
  page.locator(".inbox-filters button").filter({ hasText: name });

async function openInbox(page: Page) {
  await login(page);
  const response = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/notifications" &&
      r.request().method() === "GET",
  );
  await bell(page).click();
  const res = await response;
  expect(res.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Уведомления", exact: true }),
  ).toBeVisible();
  return await res.json();
}

async function checkCounters(page: Page, count: number) {
  await expect(
    tab(page, "Непрочитанные").locator(".inbox-filter-count"),
  ).toHaveText(String(count));
  await page
    .getByRole("button", { name: "Закрыть уведомления", exact: true })
    .click();
  await expect(bell(page)).toHaveAccessibleName(
    `Открыть уведомления. Непрочитанных: ${count}`,
  );
  const badge = bell(page).locator(".inbox-bell-count");
  if (count) await expect(badge).toHaveText(String(count));
  else await expect(badge).toHaveCount(0);
}

async function removeNotification(page: Page) {
  await cards(page)
    .getByRole("button", { name: /Управление уведомлением/ })
    .click();
  await page
    .getByRole("button", { name: "Удалить уведомление", exact: true })
    .click();
  await expect(cards(page)).toHaveCount(0);
}

async function confirmPayment(page: Page, id: number, status = 200) {
  const response = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      r.url().endsWith(`/api/subscriptions/${id}/confirm-payment`),
  );
  await page.getByRole("button", { name: "Да, оплата прошла" }).click();
  const res = await response;
  expect(res.status()).toBe(status);
  if (status === 200) {
    expect(await res.json()).toMatchObject({ id, status: "ACTIVE" });
    await expect(
      cards(page).getByText("Списание успешно", { exact: true }),
    ).toBeVisible();
  }
}

test.describe("Уведомления (Notifications E2E)", () => {
  test.use({ timezoneId: "UTC" });
  let testUserId: number;

  test.beforeAll(async ({ request }) => {
    const res = await request.post(`${API_BASE}/api/auth/register`, {
      data: {
        ...USER,
        confirmPassword: USER.password,
        personalDataConsent: true,
      },
    });
    expect(res.status()).toBe(201);
    nextLogin = Date.now() + loginInterval;
    testUserId = (await res.json()).userId;
    trackCreatedUser(testUserId, USER.email);
  });

  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "wait" });

    await db.query("DELETE FROM subscriptions WHERE user_id = $1", [
      testUserId,
    ]);
  });

  test.afterAll(async () => {
    if (testUserId) await deleteUserById(testUserId);
    await db.end();
  });

  async function seed(
    type: "PAYMENT_REMINDER" | "PAYMENT_SUCCESS" | "PAYMENT_PROBLEM" | "SYSTEM",
    name = "Кинопоиск",
    read = false,
    daysAgo = 0,
  ) {
    const problem = type === "PAYMENT_PROBLEM";
    const date = dateInDays(
      problem ? -1 : type === "PAYMENT_REMINDER" ? 2 : 14,
    );
    const sub = await createSubscriptionInDb({
      userId: testUserId,
      name,
      nextPaymentDate: date,
      period: "WEEKLY",
      status: problem ? "UNPAID" : "ACTIVE",
    });
    const title = {
      PAYMENT_REMINDER: "Скоро списание",
      PAYMENT_SUCCESS: "Оплата подтверждена",
      PAYMENT_PROBLEM: "Проблема с оплатой",
      SYSTEM: "Обновление сервиса",
    }[type];
    const message = `${title}: «${name}» на 500.00 RUB (${date})`;
    const result = await db.query(
      `INSERT INTO notifications
       (user_id, subscription_id, type, message, is_read, status, scheduled_at, created_at)
       VALUES ($1, $2, $3, $4, $5, 'PENDING', now(), now() - $6::int * interval '1 day')
       RETURNING notification_id`,
      [testUserId, sub.subscription_id, type, message, read, daysAgo],
    );
    return {
      id: sub.subscription_id,
      notificationId: result.rows[0].notification_id,
      date,
    };
  }

  async function openProblem(page: Page, action: "Да" | "Нет") {
    const item = await seed("PAYMENT_PROBLEM");
    await openInbox(page);
    await cards(page)
      .getByRole("button", { name: action, exact: true })
      .click();
    return item;
  }

  async function checkSubscription(id: number, status: string, date: string) {
    const result = await db.query(
      "SELECT status, next_payment_date::text AS date FROM subscriptions WHERE subscription_id = $1 AND user_id = $2",
      [id, testUserId],
    );
    expect(result.rows).toEqual([{ status, date }]);
  }

  test("ID 1: Открытие уведомлений и группировка по датам", async ({
    page,
  }) => {
    const today = await seed("PAYMENT_SUCCESS");
    const yesterday = await seed("SYSTEM", "Новости", true, 1);
    const rows = await openInbox(page);
    expect(rows).toEqual([
      expect.objectContaining({
        id: today.notificationId,
        type: "PAYMENT_SUCCESS",
        read: false,
      }),
      expect.objectContaining({
        id: yesterday.notificationId,
        type: "SYSTEM",
        read: true,
      }),
    ]);
    await expect(
      page.getByRole("button", { name: "Закрыть уведомления" }),
    ).toBeVisible();
    await expect(page.locator(".inbox-filters button")).toHaveText([
      "Все",
      /Непрочитанные/,
      "Платежи",
    ]);
    await expect(page.locator(".inbox-day")).toHaveText(["Сегодня", "Вчера"]);
  });

  test("ID 2: Карточка «Скоро списание»", async ({ page }) => {
    const { date } = await seed("PAYMENT_REMINDER");
    await openInbox(page);
    const card = cards(page);
    await expect(card).toHaveAccessibleName("Скоро списание");
    const reminder = card.locator(".inbox-type-reminder");
    await expect(reminder).toBeVisible();
    await expect(reminder).toHaveText("!");
    await expect(card).toContainText(/Кинопоиск.*500,00\s*₽/);
    await expect(card).toContainText(date);
    await expect(card.locator("time")).toHaveText(/\d{2}:\d{2}/);
    await expect(card.locator(".inbox-menu-trigger")).toBeVisible();
  });

  test("ID 3: Карточка «Списание успешно»", async ({ page }) => {
    await seed("PAYMENT_SUCCESS");
    await openInbox(page);
    await expect(cards(page)).toHaveAccessibleName("Списание успешно");
    await expect(cards(page).locator(".inbox-type-success")).toHaveText("✓");
    await expect(cards(page)).toContainText("Кинопоиск");
    await expect(cards(page).locator("time")).toBeVisible();
    await expect(cards(page).locator(".inbox-menu-trigger")).toBeVisible();
    await expect(cards(page).locator(".inbox-actions")).toHaveCount(0);
  });

  test("ID 4: Карточка «Проблема с подпиской»", async ({ page }) => {
    await seed("PAYMENT_PROBLEM");
    await openInbox(page);
    await expect(cards(page)).toHaveAccessibleName("Проблема с подпиской");
    await expect(cards(page).locator(".inbox-type-warning svg")).toBeVisible();
    await expect(cards(page)).toContainText("Проблема с оплатой");
    await expect(cards(page).locator(".inbox-actions button")).toHaveText([
      "Да",
      "Нет",
    ]);
    await expect(cards(page).locator(".inbox-menu-trigger")).toBeVisible();
  });

  test("ID 5: Фильтр «Все»", async ({ page }) => {
    await seed("SYSTEM", "Новости", true);
    await seed("PAYMENT_SUCCESS");
    await openInbox(page);
    await tab(page, "Непрочитанные").click();
    await expect(cards(page)).toHaveCount(1);
    await tab(page, "Все").click();
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(page).locator(".inbox-read-status")).toHaveCount(1);
  });

  test("ID 6: Фильтр «Непрочитанные»", async ({ page }) => {
    for (let i = 1; i <= 5; i++) await seed("SYSTEM", `Сервис ${i}`, i > 3);
    await openInbox(page);
    await expect(cards(page)).toHaveCount(5);
    await tab(page, "Непрочитанные").click();
    await expect(cards(page)).toHaveCount(3);
    await expect(cards(page).locator(".inbox-unread-status")).toHaveCount(3);
    await checkCounters(page, 3);
  });

  test("ID 7: Фильтр «Платежи» скрывает системные сообщения", async ({
    page,
  }) => {
    await seed("SYSTEM", "Новости");
    await seed("PAYMENT_SUCCESS", "Музыка");
    await seed("PAYMENT_PROBLEM");
    await openInbox(page);
    await expect(cards(page)).toHaveCount(3);
    await tab(page, "Платежи").click();
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(page).filter({ hasText: "Новости" })).toHaveCount(0);
    await expect(cards(page).filter({ hasText: "Музыка" })).toHaveCount(1);
    await expect(cards(page).filter({ hasText: "Кинопоиск" })).toHaveCount(1);
  });

  test("ID 8: Прочтение по клику, PATCH и сохранение после обновления", async ({
    page,
  }) => {
    const { notificationId } = await seed("PAYMENT_SUCCESS");
    await openInbox(page);
    await expect(cards(page).locator(".inbox-unread-status")).toBeVisible();
    const response = page.waitForResponse(
      (r) =>
        r.request().method() === "PATCH" &&
        r.url().endsWith(`/api/notifications/${notificationId}/read`),
    );
    await cards(page).locator(".inbox-card-open").click();
    const res = await response;
    expect(res.request().postDataJSON()).toEqual({ read: true });
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ read: true });
    await page.getByRole("button", { name: "К уведомлениям" }).click();
    await expect(cards(page)).toHaveClass(/is-read/);
    await expect(cards(page).locator(".inbox-unread-status")).toHaveCount(0);
    await checkCounters(page, 0);
    const list = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/notifications") &&
        r.request().method() === "GET",
    );
    await page.reload();
    expect(await (await list).json()).toEqual([
      expect.objectContaining({ id: notificationId, read: true }),
    ]);
    await bell(page).click();
    await expect(cards(page).locator(".inbox-read-status")).toBeVisible();
  });

  test("ID 9: Прочтение кнопкой на карточке и обновление счётчиков", async ({ page }) => {
    await seed("PAYMENT_SUCCESS");
    await openInbox(page);
    await checkCounters(page, 1);
    await bell(page).click();
    const readButton = cards(page).getByRole("button", { name: "Прочитать", exact: true });
    await readButton.click();
    await expect(readButton).toHaveCount(0);
    await expect(cards(page).locator(".inbox-unread-status")).toHaveCount(0);
    await expect(cards(page)).toHaveClass(/is-read/);
    await checkCounters(page, 0);
  });

  test("ID 10: Удаление уведомления сохраняет подписку", async ({ page }) => {
    const { id, notificationId } = await seed("PAYMENT_SUCCESS");
    await openInbox(page);
    const response = page.waitForResponse(
      (r) =>
        r.request().method() === "DELETE" &&
        r.url().endsWith(`/api/notifications/${notificationId}`),
    );
    await removeNotification(page);
    expect((await response).status()).toBe(204);
    await checkCounters(page, 0);
    expect(await getSubscriptionById(id)).not.toBeNull();
  });

  test("ID 11: Детали подписки из напоминания", async ({ page }) => {
    await seed("PAYMENT_REMINDER");
    await openInbox(page);
    await cards(page).locator(".inbox-card-open").click();
    await expect(
      page.getByRole("heading", { name: "Информация о подписке" }),
    ).toBeVisible();
    await expect(page.locator(".inbox-subscription-info")).toContainText(
      "Кинопоиск",
    );
    await page.getByRole("button", { name: "К уведомлениям" }).click();
    await expect(cards(page)).toHaveClass(/is-read/);
  });

  test("ID 12: Досрочная оплата с сохранением плановой даты", async ({
    page,
  }) => {
    const { id } = await seed("PAYMENT_REMINDER");
    await openInbox(page);
    await cards(page)
      .getByRole("button", { name: "Подтвердить", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Подтвердить списание?" }),
    ).toBeVisible();
    await confirmPayment(page, id);
    await checkSubscription(id, "ACTIVE", dateInDays(9));
    await expect(cards(page).filter({ hasText: "Скоро списание" })).toHaveCount(
      0,
    );
  });

  test("ID 13: Отмена досрочного подтверждения", async ({ page }) => {
    const { id, date } = await seed("PAYMENT_REMINDER");
    await openInbox(page);
    await cards(page)
      .getByRole("button", { name: "Подтвердить", exact: true })
      .click();
    await page.getByRole("button", { name: "Отмена", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Подтвердить списание?" }),
    ).toBeHidden();
    await expect(cards(page)).toContainText("Скоро списание");
    await checkSubscription(id, "ACTIVE", date);
  });

  test("ID 14: Подтверждение оплаты проблемной подписки", async ({ page }) => {
    const { id } = await openProblem(page, "Да");
    await confirmPayment(page, id);
    await checkSubscription(id, "ACTIVE", dateInDays(7));
    await expect(
      cards(page).filter({ hasText: "Проблема с подпиской" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Закрыть уведомления" }).click();
    await page.goto("/subscriptions");
    await expect(
      page.getByRole("button", {
        name: "Изменить статус подписки Кинопоиск: Активна",
      }),
    ).toBeVisible();
  });

  test("ID 15: Выбор действия при отказе от оплаты", async ({ page }) => {
    await openProblem(page, "Нет");
    await expect(
      page.getByRole("heading", { name: "Что делать с подпиской?" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Удалить подписку" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Редактировать подписку" }),
    ).toBeVisible();
  });

  test("ID 16: Удаление подписки из уведомления", async ({ page }) => {
    const { id } = await openProblem(page, "Нет");
    await page.getByRole("button", { name: "Удалить подписку" }).click();
    await page
      .locator("dialog")
      .getByRole("button", { name: "Удалить", exact: true })
      .click();
    await expect(
      page.getByText("Подписка удалена", { exact: true }),
    ).toBeVisible();
    expect(await getSubscriptionById(id)).toBeNull();
    await bell(page).click();
    await expect(page.getByText("Пока нет уведомлений")).toBeVisible();
  });

  test("ID 17: Переход к редактированию из уведомления", async ({ page }) => {
    const { id, date } = await openProblem(page, "Нет");
    await page.getByRole("button", { name: "Редактировать подписку" }).click();
    await expect(page).toHaveURL(`/subscriptions/${id}/edit`);
    await expect(page.locator("#subscription-name")).toHaveValue("Кинопоиск");
    await expect(page.locator("#subscription-price")).toHaveValue("500.00");
    await expect(page.locator("#subscription-date")).toHaveValue(date);
    await expect(page.locator("#subscription-period")).toHaveValue("weekly");
  });

  test("ID 18: Пауза через попап статуса в «Подписках» исключает подписку из прогноза", async ({
    page,
  }) => {
    const { id, date } = await openProblem(page, "Нет");
    await page.getByRole("button", { name: "Редактировать подписку" }).click();
    await page.goto("/subscriptions");
    const statusButton = page.getByRole("button", {
      name: "Изменить статус подписки Кинопоиск: Не оплачена",
    });
    await statusButton.click();
    await page.getByRole("radio", { name: "Неактивна" }).click();
    await page.getByRole("button", { name: "Приостановить" }).click();
    await expect(
      page.getByRole("button", {
        name: "Изменить статус подписки Кинопоиск: Неактивна",
      }),
    ).toBeVisible();
    await checkSubscription(id, "PAUSED", date);
    await page.goto("/dashboard");
    await expect(
      page.locator('article[aria-labelledby="monthly-equivalent-title"]'),
    ).toContainText(/0\s*₽/);
    await expect(page.getByText("Предстоящих списаний нет.")).toBeVisible();
  });

  test("ID 19: Счётчики на вкладке и колокольчике совпадают", async ({
    page,
  }) => {
    await seed("PAYMENT_SUCCESS");
    await seed("SYSTEM", "Новости");
    const rows = await openInbox(page);
    expect(rows.filter((item: { read: boolean }) => !item.read)).toHaveLength(
      2,
    );
    await expect(cards(page)).toHaveCount(2);
    await checkCounters(page, 2);
  });

  test("ID 20: Закрытие уведомлений возвращает на дашборд", async ({
    page,
  }) => {
    await openInbox(page);
    await page.getByRole("button", { name: "Закрыть уведомления" }).click();
    await expect(page.locator("#notification-center-title")).toHaveCount(0);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Дашборд" })).toBeVisible();
  });

  test("ID 21: Пустая лента", async ({ page }) => {
    expect(await openInbox(page)).toEqual([]);
    await expect(page.getByText("Пока нет уведомлений")).toBeVisible();
    await checkCounters(page, 0);
  });

  test("ID 22: Все уведомления прочитаны", async ({ page }) => {
    await seed("SYSTEM", "Новости", true);
    await openInbox(page);
    await expect(cards(page)).toHaveCount(1);
    await tab(page, "Непрочитанные").click();
    await expect(page.getByText("У вас нет новых уведомлений")).toBeVisible();
  });

  test("ID 23: Удаление последнего непрочитанного уведомления", async ({
    page,
  }) => {
    await seed("PAYMENT_SUCCESS");
    await openInbox(page);
    await tab(page, "Непрочитанные").click();
    await removeNotification(page);
    await expect(page.getByText("У вас нет новых уведомлений")).toBeVisible();
    await checkCounters(page, 0);
  });

  test("ID 24: Переключение вкладок сохраняет прочитанность", async ({
    page,
  }) => {
    await seed("PAYMENT_SUCCESS");
    await openInbox(page);
    await cards(page).locator(".inbox-card-open").click();
    await page.getByRole("button", { name: "К уведомлениям" }).click();
    await expect(cards(page)).toHaveClass(/is-read/);
    await tab(page, "Непрочитанные").click();
    await expect(page.getByText("У вас нет новых уведомлений")).toBeVisible();
    await tab(page, "Все").click();
    await expect(cards(page)).toHaveClass(/is-read/);
  });

  test("ID 25: Неоплаченная подписка и прогноз на дашборде", async ({
    page,
  }) => {
    await seed("PAYMENT_PROBLEM");
    await login(page);
    await expect(page.getByText("Предстоящих списаний нет.")).toBeVisible();
    await page.goto("/subscriptions");
    await expect(
      page.getByRole("button", {
        name: "Изменить статус подписки Кинопоиск: Не оплачена",
      }),
    ).toBeVisible();
    await bell(page).click();
    await expect(cards(page)).toHaveAccessibleName("Проблема с подпиской");
  });

  test("ID 26: Нет бейджа после прочтения последнего сообщения", async ({
    page,
  }) => {
    await seed("SYSTEM");
    await openInbox(page);
    await cards(page)
      .getByRole("button", { name: "Прочитать", exact: true })
      .click();
    await expect(cards(page).locator(".inbox-read-status")).toBeVisible();
    await checkCounters(page, 0);
  });

  test("ID 27: Ежедневная проверка переводит просроченную подписку в «Не оплачена»", async ({
    page,
  }) => {
    // Только для стенда с отдельным запуском планировщика в пределах минуты.
    test.skip(
      process.env.E2E_NOTIFICATION_SCHEDULER !== "1",
      "Нужен запуск планировщика во время теста",
    );
    test.setTimeout(100_000);
    const sub = await createSubscriptionInDb({
      userId: testUserId,
      name: "Кинопоиск",
      nextPaymentDate: dateInDays(-1),
    });
    expect(sub.status).toBe("ACTIVE");
    await expect
      .poll(
        async () => (await getSubscriptionById(sub.subscription_id))?.status,
        { timeout: 75_000, intervals: [1000, 3000] },
      )
      .toBe("UNPAID");
    const rows = await openInbox(page);
    expect(rows).toContainEqual(
      expect.objectContaining({
        type: "PAYMENT_PROBLEM",
        subscriptionId: sub.subscription_id,
      }),
    );
    await expect(cards(page)).toHaveAccessibleName("Проблема с подпиской");
    await page.getByRole("button", { name: "Закрыть уведомления" }).click();
    await expect(page.getByText("Предстоящих списаний нет.")).toBeVisible();
  });

  test("ID 28: Счётчики учитывают новое уведомление об успешной оплате", async ({
    page,
  }) => {
    await seed("SYSTEM", "Новости");
    const { id } = await seed("PAYMENT_PROBLEM");
    await openInbox(page);
    await checkCounters(page, 2);
    await bell(page).click();
    await cards(page).getByRole("button", { name: "Да", exact: true }).click();
    await confirmPayment(page, id);
    await checkSubscription(id, "ACTIVE", dateInDays(7));
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(page).filter({ hasText: "Проблема с подпиской" })).toHaveCount(0);
    const success = cards(page).filter({ hasText: "Списание успешно" });
    await expect(success).toHaveClass(/is-unread/);
    await expect(cards(page).locator(".inbox-unread-status")).toHaveCount(2);
    await checkCounters(page, 2);

    await bell(page).click();
    await success.getByRole("button", { name: "Прочитать", exact: true }).click();
    await expect(success).toHaveClass(/is-read/);
    await checkCounters(page, 1);
  });

  test("ID 29: Ошибка 500 при оплате сохраняет статус и непрочитанность", async ({
    page,
  }) => {
    await page.route("**/api/subscriptions/*/confirm-payment", (route) =>
      route.fulfill({
        status: 500,
        json: { message: "Internal server error" },
      }),
    );
    const { id, date } = await openProblem(page, "Да");
    await confirmPayment(page, id, 500);
    await expect(
      page.getByText("Ошибка сервера. Попробуйте позже."),
    ).toBeVisible();
    await checkSubscription(id, "UNPAID", date);
    await page.reload();
    await bell(page).click();
    await expect(cards(page)).toHaveClass(/is-unread/);
    await checkCounters(page, 1);
  });

  test("ID 30: После удаления подписки исчезают только её уведомления", async ({
    page,
  }) => {
    await seed("PAYMENT_SUCCESS");
    await seed("SYSTEM", "Новости");
    await login(page);
    await page.goto("/subscriptions");
    await page
      .getByRole("button", { name: "Действия для подписки Кинопоиск" })
      .click();
    await page.getByRole("menuitem", { name: "Удалить", exact: true }).click();
    await page
      .locator("dialog")
      .getByRole("button", { name: "Удалить", exact: true })
      .click();
    await expect(
      page.getByText("Подписка удалена", { exact: true }),
    ).toBeVisible();
    await bell(page).click();
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page)).toContainText("Новости");
    await checkCounters(page, 1);
  });
});
