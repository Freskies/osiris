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

	await page.getByRole("link", { name: "Accesso e gestione utenti" }).click();
	await expect(page.getByRole("heading", { name: "Accedi a Osiris" })).toBeVisible();
	await page.reload();
	await expect(page.getByRole("heading", { name: "Accedi a Osiris" })).toBeVisible();
	await expect(page.locator("body")).toHaveCSS("background-color", "rgb(0, 0, 0)");

	if (process.env.SMOKE_PASSWORD) {
		await page.getByLabel("Nome utente").fill("admin");
		await page.getByLabel("Password", { exact: true }).fill("incorrect-test-password");
		await page.getByRole("button", { name: "Accedi" }).click();
		await expect(page.getByRole("alert")).toHaveText("Nome utente o password non validi.");
		await page.getByLabel("Password", { exact: true }).fill(process.env.SMOKE_PASSWORD);
		await page.getByRole("button", { name: "Accedi" }).click();
		await expect(page.getByRole("heading", { name: "Gestione utenti", exact: true })).toBeVisible();
		await expect(page.getByRole("form", { name: "Nuovo utente" })).toBeVisible();
		await expect(page.getByRole("checkbox", { name: "External" })).toBeVisible();
		await page.reload();
		await expect(page.getByRole("heading", { name: "Gestione utenti", exact: true })).toBeVisible();
		await page.getByRole("button", { name: "Esci" }).click();
		await expect(page.getByRole("heading", { name: "Accedi a Osiris" })).toBeVisible();
	}
});
