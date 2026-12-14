import { expect, test } from "@playwright/test";

test("Le date occupano una sola tappa di Tab e Invio apre il calendario da ogni segmento", async ({ page }) => {
	const origin = process.env.DRAFT_TEST_URL ?? process.env.SMOKE_URL ?? "http://127.0.0.1:8080";
	await page.route("**/api/**", (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path === "/api/session") {
			return route.fulfill({ json: { authenticated: true, username: "test", expiresAt: Date.now() / 1000 + 600 } });
		}
		return route.fulfill({
			json: { sites: [{ id: "roma", name: "Roma", canCreate: true, nextByYear: {} }], items: [], units: [] }
		});
	});
	await page.goto(origin + "/rds/nuova");
	const date = page.getByLabel("Data apertura", { exact: true });
	await date.fill("2026-03-15");
	for (let segment = 0; segment < 3; segment++) {
		await date.focus();
		await page.keyboard.press("ArrowLeft");
		await page.keyboard.press("ArrowLeft");
		for (let i = 0; i < segment; i++) await page.keyboard.press("ArrowRight");
		await page.keyboard.press("Enter");
		await expect(page.locator("input[name=openingDate]:open")).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(date).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(page.getByLabel("Causale", { exact: true })).toBeFocused();
		await expect(date).toHaveValue("2026-03-15");
	}
	await page.keyboard.press("Shift+Tab");
	await expect(date).toBeFocused();
	await page.keyboard.press("ArrowUp");
	await expect(date).not.toHaveValue("2026-03-15");
	await page.keyboard.press("Shift+Tab");
	await expect(page.getByLabel("Compilatore", { exact: true })).toBeFocused();
	await page.getByLabel("Data consegna", { exact: true }).press("Tab");
	await expect(page.getByLabel("Orario ricezione merci")).toBeFocused();
});
