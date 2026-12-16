import { expect, test } from "@playwright/test";

test("errori di firma su più sezioni e blocco dopo l'invio", async ({ page }) => {
	const origin = process.env.DRAFT_TEST_URL ?? "http://127.0.0.1:8080";
	const draft = {
		id: "test", siteId: "roma", reason: "Reso", version: 1, status: "Bozza", actions: ["edit"],
		lines: [
			{ id: "z", code: "M1", materialType: "A" },
			{ id: "a", code: "M2", materialType: "A" },
		],
		approvers: [{ username: "test", role: "", division: "" }],
	};
	await page.route("**/api/**", (route) => {
		const request = route.request();
		switch (new URL(request.url()).pathname) {
			case "/api/session":
				return route.fulfill({
					json: {
						authenticated: true,
						username: "test",
						expiresAt: Date.now() / 1000 + 600
					}
				});
			case "/api/rds":
				return route.fulfill({ json: { sites: [{ id: "roma", name: "Roma" }], deskCount: 0 } });
			case "/api/rds/catalogs":
				return route.fulfill({ json: { version: "1", units: [], catalogs: {} } });
			case "/api/rds/test":
				if (request.method() === "GET") return route.fulfill({ json: draft });
				const body = request.postDataJSON();
				expect(body.submit).toBe(true);
				const fieldErrors: Record<string, string> = {};
				if (!body.location) fieldErrors.location = "Campo obbligatorio.";
				if (!body.lines[1].lot) fieldErrors["lines.a.lot"] = "Campo obbligatorio.";
				if (!body.lines[0].lot) fieldErrors["lines.z.lot"] = "Campo obbligatorio.";
				if (Object.keys(fieldErrors).length) return route.fulfill({
					status: 422,
					json: { code: "required_fields", fieldErrors },
				});
				expect(body.lines[0].lot).toBe("B1");
				return route.fulfill({ json: { ...draft, ...body, actions: ["read"], status: "In Firma", version: 2 } });
			default:
				return route.fulfill({ json: { items: [] } });
		}
	});
	await page.goto(origin + "/rds/test");
	const submit = page.getByRole("button", { name: "Invia in firma" });
	await submit.click();
	const location = page.getByLabel("Ubicazione del materiale");
	await expect(location).toHaveAttribute("aria-invalid", "true");
	await location.fill("Roma");
	await expect(location).not.toHaveAttribute("aria-invalid", "true");
	await submit.click();
	const code = page.getByLabel("Codice materiale", { exact: true });
	await expect(code).toHaveValue("M1");
	await expect(page.getByText("Controlla i materiali M1, M2.")).toBeVisible();
	const batch = page.getByLabel("Batch");
	await expect(batch).toHaveAttribute("aria-invalid", "true");
	await batch.fill("B1");
	await submit.click();
	await expect(code).toHaveValue("M2");
	await expect(page.getByText("Controlla il materiale M2.")).toBeVisible();
	await expect(batch).toHaveAttribute("aria-invalid", "true");
	await batch.fill("B2");
	await submit.click();
	await expect(batch).toBeDisabled();
	await expect(submit).toHaveCount(0);
	await page.getByRole("tab", { name: "Dati principali" }).click();
	await expect(location).toBeDisabled();
});

test("il server blocca merce senza codice e firma con testata incompleta", async ({ page }) => {
	test.skip(!process.env.DRAFT_TEST_URL || !process.env.SMOKE_PASSWORD, "Richiede un server locale con ruolo RdS");
	await page.goto(process.env.DRAFT_TEST_URL!);
	await page.getByLabel("Nome utente").fill("admin");
	await page.getByLabel("Password", { exact: true }).fill(process.env.SMOKE_PASSWORD!);
	const button = (name: string) => page.getByRole("button", { name, exact: true });
	const field = (name: string) => page.getByLabel(name, { exact: true });
	await button("Accedi").click();
	await page.getByTitle("Richieste di Spedizione").click();
	await page.getByText("Nuova RDS").click();
	await field("Sito").press("ArrowDown");
	await field("Sito").press("Enter");
	await field("Causale").fill("vendita");
	await field("Causale").press("Enter");
	await button("Aggiungi merce").click();
	await field("Descrizione materiale").fill("Prova senza codice");
	await button("Salva bozza").click();
	await expect(field("Codice materiale")).toHaveAttribute("aria-invalid", "true");
	await expect(field("Tipologia materiale")).toHaveAttribute("aria-invalid", "true");
	await page.getByRole("tab", { name: /Approvazione/ }).click();
	await button("Aggiungi approvatore").click();
	await page.getByRole("dialog").getByLabel("Ruolo").selectOption("rds");
	await button("Aggiungi").click();
	await button("Invia in firma").click();
	await expect(field("Ubicazione del materiale")).toHaveAttribute("aria-invalid", "true");
	await expect(field("Telefono")).toHaveAttribute("aria-invalid", "true");
	await expect(field("Nominativo proprietario")).toHaveAttribute("aria-invalid", "true");
	await expect(field("Email")).not.toHaveAttribute("aria-invalid", "true");
	await expect(field("Programma")).not.toHaveAttribute("aria-invalid", "true");
	await expect(page).toHaveURL(/rds\/nuova$/);
	await page.getByRole("tab", { name: /Merce/ }).click();
	await button("Materiale 1").click();
	await expect(field("Descrizione materiale")).toHaveValue("Prova senza codice");
	for (const name of ["Codice materiale", "Tipologia materiale", "Dangerous", "Sottoponibile a raggi X", "Programma"]) {
		await expect(field(name)).toHaveAttribute("aria-invalid", "true");
	}
});
