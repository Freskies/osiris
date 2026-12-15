import { expect, test } from "@playwright/test";

const origin = process.env.SMOKE_URL ?? "http://127.0.0.1:8080";

test("health and protected admin link", async ({ page }) => {
	for (const path of ["/api/health", "/api/ready"]) {
		await expect.poll(async () => (await page.request.get(origin + path)).ok()).toBe(true);
	}
	await page.goto(origin + "/admin");
	await expect(page.getByRole("heading", { name: "Accedi a Osiris" })).toBeVisible();
	if (process.env.SMOKE_PASSWORD) {
		await page.getByLabel("Nome utente").fill("admin");
		await page.getByLabel("Password", { exact: true }).fill("incorrect-test-password");
		await page.getByRole("button", { name: "Accedi" }).click();
		await expect(page.getByRole("alert")).toHaveText("Nome utente o password non validi.");
		await page.getByLabel("Password", { exact: true }).fill(process.env.SMOKE_PASSWORD);
		await page.getByRole("button", { name: "Accedi" }).click();
		await expect(page.getByRole("heading", { name: "Gestione utenti", exact: true })).toBeVisible();
		const create = page.getByRole("button", { name: "Aggiungi utente" });
		const form = page.getByRole("form", { name: "Nuovo utente" });
		await expect(form).toHaveCount(0);
		await expect(page.getByRole("tab")).toHaveCount(0);
		await create.click();
		await expect(form).toBeVisible();
		await expect(form.getByLabel("Nome utente")).toBeFocused();
		await expect(form.getByRole("checkbox", { name: "Amministratore" })).not.toBeChecked();
		await expect(form.getByRole("combobox")).toHaveCount(0);
		await page.getByRole("button", { name: "Annulla" }).click();
		await expect(form).toHaveCount(0);
		await expect(create).toBeVisible();
		await page.reload();
		await expect(page.getByRole("heading", { name: "Gestione utenti", exact: true })).toBeVisible();
		await page.getByRole("button", { name: "Esci" }).click();
		await expect(page.getByRole("heading", { name: "Accedi a Osiris" })).toBeVisible();
	}
});
