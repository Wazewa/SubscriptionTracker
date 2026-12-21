import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  deleteTestTemplate,
  deleteUserById,
  publishTestTemplate,
  trackCreatedUser,
} from "../helpers/db";

test("Добавление подписки из шаблона — каталог, автозаполнение и сохранение", async ({
  page,
  request,
}) => {
  const key = randomUUID();
  const email = `template-${key}@example.com`;
  const password = "Password123!";
  const name = `Музыка E2E ${key.slice(0, 8)}`;
  const category = "Музыка";
  const amount = 2490;
  const paymentDate = new Date(Date.now() + 7 * 86400000)
    .toISOString()
    .slice(0, 10);

  const registration = await request.post("/api/auth/register", {
    data: {
      email,
      password,
      confirmPassword: password,
      personalDataConsent: true,
    },
  });
  expect(registration.status()).toBe(201);
  const { userId } = await registration.json();
  trackCreatedUser(userId, email);

  let templateId: number | undefined;
  try {
    const template = await publishTestTemplate(
      name,
      category,
      "YEARLY",
      amount,
    );
    templateId = template.id;

    await page.goto("/login");
    await page.locator("#email").fill(email);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.getByRole("link", { name: "Добавить подписку" }).click();

    await page.getByLabel("Поиск шаблона").fill(name);
    const option = page
      .getByRole("button")
      .filter({ has: page.getByText(name, { exact: true }) });
    await expect(option).toContainText(category);
    await expect(option).toContainText("Ежегодно");
    await option.click();

    await expect(page.locator("#subscription-name")).toHaveValue(name);
    await expect(page.locator("#subscription-price")).toHaveValue(
      String(amount),
    );
    await expect(page.locator("#subscription-category")).toHaveValue(
      String(template.categoryId),
    );
    await expect(page.locator("#subscription-period")).toHaveValue("yearly");
    await page.locator("#subscription-date").fill(paymentDate);

    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          new URL(res.url()).pathname === "/api/subscriptions" &&
          res.request().method() === "POST",
      ),
      page.getByRole("button", { name: "Сохранить", exact: true }).click(),
    ]);
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON().templateId).toBe(templateId);
    expect(await response.json()).toMatchObject({
      templateId,
      name,
      categoryId: template.categoryId,
      amount,
      currency: "RUB",
      period: "YEARLY",
      nextPaymentDate: paymentDate,
      customName: false,
    });

    await expect(page).toHaveURL(/\/subscriptions$/);
    await page.reload();
    const row = page.getByRole("row").filter({ hasText: name });
    await expect(
      row.getByRole("cell", { name: "Ежегодно", exact: true }),
    ).toBeVisible();
    await expect(row.locator("time")).toHaveAttribute("datetime", paymentDate);
  } finally {
    await deleteUserById(userId);
    if (templateId !== undefined) await deleteTestTemplate(templateId);
  }
});
