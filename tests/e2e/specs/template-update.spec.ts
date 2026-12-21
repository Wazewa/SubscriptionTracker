import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, login, test } from "../helpers/accounts";
import { catalog, editTemplate } from "../helpers/templates";
import {
  deleteSubscriptionsByUserEmail,
  deleteTestTemplate,
  publishTestTemplate,
} from "../helpers/db";

const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

async function choose(page: Page, name: string) {
  await (await catalog(page, name)).click();
  await expect(page.locator("#subscription-name")).toHaveValue(name);
  await page.locator("#subscription-date").fill(date);
}

async function save(page: Page) {
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
}

test("Обновление шаблона сохраняет личное название и тариф, обновляет описание и иконку", async ({
  browser,
  page,
  user,
  admin,
}) => {
  const name = "Звук " + randomUUID().slice(0, 8);
  const updated = name + " Плюс";
  const custom = "Моя музыка";
  const editor = await browser.newPage();
  const template = await publishTestTemplate(name, "Музыка", "MONTHLY", 250);
  try {
    await login(page, user);
    for (const title of [name, custom]) {
      await choose(page, name);
      await page.locator("#subscription-name").fill(title);
      await save(page);
      await expect(page).toHaveURL("/subscriptions");
      await expect(
        page.getByRole("row").filter({ hasText: title }),
      ).toBeVisible();
    }

    await login(editor, admin, "/admin/templates");
    await editTemplate(editor, name);
    await editor.getByLabel("Название шаблона").fill(updated);
    await editor.getByLabel("Описание").fill("Новая медиатека");
    await editor.getByLabel("Стоимость, ₽").fill("800");
    await editor.getByLabel("Период").selectOption("YEARLY");
    await editor.getByLabel("Категория").selectOption({ label: "Кино" });

    await editor.locator("input[type=file]").setInputFiles({
      name: "music.webp",
      mimeType: "image/webp",
      buffer: Buffer.from(
        "UklGRjoAAABXRUJQVlA4IC4AAACQAQCdASoCAAIAAUAmJaACdLoAA5gA/vtV4/+lwf/S4P/pcH/pcH8bss4bpAAA",
        "base64",
      ),
    });
    await editor.getByRole("button", { name: "Сохранить изменения" }).click();
    await expect(
      editor.getByText("Шаблон сохранён.", { exact: true }),
    ).toBeVisible();

    await page.reload();
    for (const title of [updated, custom]) {
      const row = page.getByRole("row").filter({ hasText: title });
      await expect(row).toContainText("Новая медиатека");
      await expect(row).toContainText("Ежемесячно");
      await expect(
        row.getByRole("cell", { name: "Музыка", exact: true }),
      ).toBeVisible();
      await expect(row).toContainText(/250,00\s*₽/);
      await expect(row.locator("time")).toHaveAttribute("datetime", date);
      await expect(row.locator('img[src^="blob:"]')).toHaveJSProperty(
        "naturalWidth",
        2,
      );
    }
    await page.goto("/dashboard");
    const upcoming = page.getByRole("region", { name: "Ближайшие списания" });
    await expect(upcoming.locator('img[src^="blob:"]')).toHaveCount(2);
    await choose(page, updated);
    await expect(page.locator("#subscription-price")).toHaveValue("800");
    await expect(page.locator("#subscription-period")).toHaveValue("yearly");
    await expect(
      page.locator("#subscription-category option:checked"),
    ).toHaveText("Кино");
  } finally {
    await editor.close();
    await deleteSubscriptionsByUserEmail(user.email);
    await deleteTestTemplate(template.id);
  }
});

test("Архивация во время заполнения сохраняет черновик и позволяет отвязать шаблон", async ({
  page,
  browser,
  admin,
  user,
}) => {
  const name = "Кино " + randomUUID().slice(0, 8);
  const editor = await browser.newPage();
  const template = await publishTestTemplate(name, "Кино", "MONTHLY", 300);
  try {
    await login(page, user);
    await choose(page, name);
    await page.locator("#subscription-price").fill("450");
    await login(editor, admin, "/admin/templates");
    await editTemplate(editor, name);
    await editor.getByRole("button", { name: "Архивировать" }).click();
    await expect(
      editor.getByRole("row").filter({ hasText: name }),
    ).toContainText("В архиве");
    await save(page);
    await expect(
      page.getByText(/Шаблон больше недоступен/).first(),
    ).toBeVisible();
    await expect(page.locator("#subscription-price")).toHaveValue("450");
    await expect(page.locator("#subscription-date")).toHaveValue(date);
    await page
      .getByRole("button", { name: "Создать вручную без связи с шаблоном" })
      .click();
    await save(page);
    await expect(page).toHaveURL("/subscriptions");
    await expect(page.getByRole("row").filter({ hasText: name })).toHaveCount(
      1,
    );
  } finally {
    await editor.close();
    await deleteSubscriptionsByUserEmail(user.email);
    await deleteTestTemplate(template.id);
  }
});
