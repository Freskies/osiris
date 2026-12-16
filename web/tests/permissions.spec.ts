import { expect, test } from "@playwright/test";

test("site roles separate desk work from manual access", async ({ page, browser }) => {
	const origin = process.env.PERMISSIONS_TEST_URL;
	test.skip(!origin, "Requires an isolated server with Roma and Torino");
	const user = "support-" + Date.now();
	const password = crypto.randomUUID();
	await page.goto(origin + "/admin");
	await page.getByLabel("Nome utente").fill("admin");
	await page.getByLabel("Password", { exact: true }).fill(process.env.SMOKE_PASSWORD!);
	await page.getByRole("button", { name: "Accedi" }).click();
	await page.getByRole("button", { name: "Aggiungi utente" }).click();
	await expect(page.getByRole("tab")).toHaveCount(0);
	const form = page.getByRole("form", { name: "Nuovo utente" });
	await form.getByLabel("Nome utente").fill(user);
	await form.getByLabel(/Password/).fill(password);
	await form.getByRole("button", { name: "Crea utente" }).click();
	await expect(page.getByText("Utente creato.")).toBeVisible();
	const checkbox = (name: string) => page.getByRole("checkbox", { name, exact: true });
	const office = "Ufficio Ricezione & Spedizione";
	const responsible = checkbox("Di competenza · RdS");
	await expect(checkbox("Amministratore")).not.toBeChecked();
	await expect(checkbox("RdS")).not.toBeChecked();
	await checkbox("RdS").check();
	await responsible.check();
	await expect(checkbox("Roma")).toHaveCount(0);
	await checkbox(office).check();
	await expect(page.getByRole("button", { name: "Salva permessi" })).toBeDisabled();
	await page.getByRole("button", { name: "Seleziona tutte" }).click();
	await expect(checkbox("Torino")).toBeChecked();
	await page.getByRole("button", { name: "Deseleziona tutte" }).click();
	await checkbox("Roma").check();
	await checkbox("Torino").check();
	await checkbox("Custom & Logistics").check();
	await checkbox("Di competenza · Roma").check();
	await page.getByRole("button", { name: "Salva permessi" }).click();
	await expect(page.getByText("Permessi salvati.")).toBeVisible();
	await page.getByRole("button", { name: "Tutti gli utenti" }).click();
	await page.reload();
	await page.getByRole("button", { name: "Permessi di " + user }).click();
	await expect(responsible).toBeChecked();
	await expect(checkbox("Di competenza · Roma")).toBeChecked();
	await expect(checkbox("Di competenza · Torino")).not.toBeChecked();
	await expect(checkbox("Torino")).toBeChecked();
	await expect(checkbox("Custom & Logistics")).toBeChecked();

	const operator = await browser.newPage();
	try {
		const login = await operator.request.post(origin + "/api/session", { data: { username: user, password } });
		expect(login.ok()).toBeTruthy();
		for (const siteId of ["roma", "torino"]) {
			const res = await operator.request.post(origin + "/api/rds", {
				data: { siteId, reason: "C/TO VENDITA", recipient: "Test-" + siteId },
			});
			expect(res.status()).toBe(201);
		}
		await operator.goto(origin + "/");
		await expect(operator.getByText("Test-roma").first()).toBeVisible();
		await expect(operator.getByText("Test-torino").first()).toBeVisible();
		await expect(operator.getByRole("heading", { name: "Admin" })).toHaveCount(0);
		expect((await operator.request.get(origin + "/api/users")).status()).toBe(403);
		await responsible.uncheck();
		await page.getByRole("button", { name: "Salva permessi" }).click();
		await expect(page.getByText("Permessi salvati.")).toBeVisible();
		await operator.reload();
		await expect(operator.getByRole("heading", { name: "Scrivania" })).toBeVisible();
		await expect(operator.getByText("Test-roma")).toHaveCount(0);
		await expect(operator.getByText("Test-torino")).toHaveCount(0);
		await operator.goto(origin + "/rds");
		await expect(operator.getByText("Test-torino").first()).toBeVisible();
	} finally {
		await operator.close();
	}
});
