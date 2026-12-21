import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { trackCreatedUser } from "../helpers/tracker";

test("login shows the rate limit message when the local backend returns HTTP 429", async ({
  page,
  request,
}) => {
  const email = `e2e-login-limit-${randomUUID()}@example.com`;
  const password = "Password123!";
  const registration = await request.post("/api/auth/register", {
    data: {
      email,
      password,
      confirmPassword: password,
      personalDataConsent: true,
    },
  });
  expect(registration.status()).toBe(201);
  trackCreatedUser((await registration.json()).userId, email);

  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("IncorrectPassword123!");
  const submit = page.getByRole("button", { name: "Войти", exact: true });
  const error = page.getByRole("alert");
  const limit = Number(process.env.RATE_LIMIT_AUTH_PER_MINUTE || 10);
  let status = 0;

  for (let attempt = 1; attempt <= limit; attempt++) {
    const [response] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/auth/login" &&
          response.request().method() === "POST",
      ),
      submit.click(),
    ]);
    status = response.status();
    if (status === 429) {
      test
        .info()
        .annotations.push({
          type: "HTTP 429",
          description: `Login attempt ${attempt}`,
        });
      break;
    }
    expect(status).toBe(401);
    await expect(error).toHaveText("Неверный email или пароль.");
  }

  expect(status).toBe(429);
  await expect(error).toHaveText("Слишком много попыток. Подождите немного");
  await expect(page).toHaveURL(/\/login$/);
});
