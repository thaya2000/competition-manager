import type { Page } from "@playwright/test";

export const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? "admin@example.com",
  password: process.env.E2E_ADMIN_PASSWORD ?? "Admin#Comp2026!",
};

export async function loginAs(page: Page, user = ADMIN) {
  await page.goto("/login");
  await page.getByLabel(/email/i).fill(user.email);
  await page.locator("input[type=password]").fill(user.password);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20_000 });
}
