import { expect, test } from "@playwright/test";

const origin = process.env.SMOKE_URL ?? "http://127.0.0.1:8080";

test("the frontend shows API health and loads admin status", async ({ page }) => {
  const healthResponse = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/health",
  );
  await page.goto(origin);
  expect((await healthResponse).ok()).toBe(true);
  await expect(page.getByRole("status")).toHaveText("API status: Online");
  await expect.poll(async () => (await page.request.get(new URL("/api/ready", origin).href)).ok()).toBe(true);

  await page.getByRole("link", { name: "Admin status" }).click();
  await expect(page.getByRole("heading", { name: "You are not an admin" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "You are not an admin" })).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(0, 0, 0)");

  if (process.env.SMOKE_PASSWORD) {
    await page.getByLabel("Username").fill("admin");
    await page.getByLabel("Password").fill("incorrect-test-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toHaveText("Invalid username or password.");
    await page.getByLabel("Password").fill(process.env.SMOKE_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "You are an admin", exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "You are an admin", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "You are not an admin" })).toBeVisible();
  }
});
