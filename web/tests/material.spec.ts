import { selectMaterial } from "./selectMaterial";
import { expect, test } from "@playwright/test";

const catalog = [{ code: "NR", label: "Numero" }, { code: "kg", label: "Chilogrammi" }];
for (const [scenario, units] of Object.entries({ missing: undefined, null: null, empty: [], available: catalog })) {
	test(`add and reopen material when the unit catalog is ${scenario}`, async ({ page }) => {
		const errors: Error[] = [];
		page.on("pageerror", (error) => errors.push(error));
		await page.route((url) => url.pathname === "/api/session", (route) =>
			route.fulfill({ json: { authenticated: true, username: "test", expiresAt: Date.now() / 1000 + 600 } }),
		);
		let saved: unknown;
		await page.route((url) => url.pathname === "/api/rds", async (route) => {
			if (route.request().method() === "POST") {
				saved = { ...route.request().postDataJSON(), id: "test", self: "/rds/test", actions: ["edit"], version: 1 };
				return route.fulfill({ json: saved });
			}
			return route.fulfill({ json: { sites: [{ id: "roma", name: "Roma", canCreate: true }], deskCount: 0 } });
		});
		await page.route((url) => url.pathname === "/api/rds/catalogs", (route) => {
			return route.fulfill({
				json: {
					version: "1",
					units,
					catalogs: {
						licenses: [{ code: "LIC1", name: "Prova" }],
						exportNotes: [{ code: "N1", name: "Esempio", template: "Testo iniziale" }],
						causes: [{ code: "V", name: "C/TO VENDITA" }],
						choices: [{ code: "Sì", name: "Sì" }, { code: "No", name: "No" }],
						materialTypes: [{ code: "001", name: "Cavi" }],
						countries: [{ code: "IT", name: "Italia" }],
					},
				},
			});
		});
		await page.route((url) => url.pathname === "/api/rds/test", (route) => route.fulfill({ json: saved }));
		const origin = process.env.DRAFT_TEST_URL ?? process.env.SMOKE_URL ?? "http://127.0.0.1:8080";
		await page.goto(origin + "/rds/nuova");
		const field = (name: string) => page.getByLabel(name, { exact: true });
		const red = "rgb(188, 40, 70)";
		const orange = "rgb(212, 101, 9)";
		await expect(field("Sito")).toHaveCSS("border-top-color", red);
		await expect(field("Causale")).toHaveCSS("border-top-color", red);
		await expect(field("Telefono")).toHaveCSS("border-top-color", orange);
		await expect(field("Ragione sociale")).toHaveCSS("border-top-color", orange);
		await expect(field("Email")).not.toHaveAttribute("data-pending", "true");
		await field("Sito").fill("oma");
		await page.getByLabel("Sito", { exact: true }).press("Enter");
		await page.getByLabel("Causale", { exact: true }).fill("vendita");
		await page.getByLabel("Causale", { exact: true }).press("Enter");
		await expect(field("Sito")).not.toHaveAttribute("aria-invalid", "true");
		await expect(field("Causale")).not.toHaveAttribute("aria-invalid", "true");
		if (units?.length) {
			await field("Telefono").fill("123");
			await expect(field("Telefono")).toHaveCSS("border-top-color", red);
			await page.keyboard.press("Control+s");
			await expect(page.getByRole("alert").filter({ hasText: "Verifica il paese" })).toBeVisible();
			expect(saved).toBeUndefined();
			await field("Telefono").fill("");
			await expect(field("Telefono")).toHaveCSS("border-top-color", orange);
			await field("Email broker").fill("errore");
			await page.getByRole("button", { name: "Salva bozza" }).click();
			await expect(field("Email broker")).toBeFocused();
			expect(saved).toBeUndefined();
			await field("Email broker").fill("broker@example.org");
		}
		await page.getByText("Aggiungi merce").click();
		await expect(field("Codice materiale")).toHaveCSS("border-top-color", red);
		await expect(field("Tipologia materiale")).toHaveCSS("border-top-color", red);
		await expect(field("Batch")).toHaveCSS("border-top-color", orange);
		expect(errors).toEqual([]);
		const unit = page.getByLabel("UM", { exact: true });
		await expect(unit).toHaveValue("NR");

		const quantity = page.getByLabel("Quantità", { exact: true });
		const identification = page.getByRole("group", { name: "Identificazione", exact: true });
		expect(await identification.locator("input").evaluateAll((inputs) =>
			inputs.map((input) => input.getAttribute("name")?.split(".").pop()),
		)).toEqual(["code", "description", "materialType", "partNumber", "serialNumber", "lot", "origin"]);
		const detail = page.getByRole("group", { name: "Dettaglio", exact: true });
		const price = detail.getByLabel("Valore unitario", { exact: true });
		const weight = detail.getByLabel("Peso netto unitario", { exact: true });
		await expect(price).toBeEditable();
		await expect(weight).toBeEditable();
		await expect(detail.getByText("€", { exact: true })).toHaveCount(2);
		await expect(detail.getByLabel("Valore totale")).not.toBeEditable();
		await expect(detail.getByLabel("Valore totale")).toHaveValue("—");
		await quantity.fill("3x");
		await expect(quantity).toHaveCSS("border-top-color", red);
		await quantity.fill("3,25");
		await expect(quantity).not.toHaveAttribute("aria-invalid", "true");
		await weight.click();
		await page.keyboard.type("2,5");
		await expect(weight).toHaveValue("2,5");
		await price.click();
		await page.keyboard.type("4,20");
		await expect(detail.getByLabel("Valore totale")).toHaveValue("13,65");
		await expect(detail.getByText("kg", { exact: true })).toHaveCount(2);
		await expect(detail.getByLabel("Peso netto totale")).toHaveValue("8,125");
		if (units?.length) {
			await unit.fill("chilogrammi");
			await expect(page.getByRole("option", { name: "kg · Chilogrammi" })).toBeVisible();
			await unit.press("Enter");
			await expect(unit).toHaveValue("kg");
			await unit.fill("Numero");
			await unit.press("Enter");
		}
		await expect(page.getByText("Informazioni parziali")).toHaveCount(0);
		await expect(page.getByText(/Il sistema registra data e autore/)).toHaveCount(0);
		await selectMaterial(page, "SAP42", "kg");
		const description = page.getByLabel("Descrizione materiale", { exact: true });
		await expect(description).toHaveValue("Ricambio");
		await expect(unit).toHaveValue("kg");
		await description.fill("Ricambio modificato");
		for (const hint of ["Codice export", "Codice CAPEX", "Temperatura", "Livello di sicurezza", "Peso netto pericoloso", "Note sponda idraulica"]) {
			const joined = await page.getByPlaceholder(hint, { exact: true }).evaluate((input) => {
				const row = input.closest('[role="group"]')!;
				return row.clientWidth === row.parentElement!.clientWidth &&
					row.firstElementChild!.getBoundingClientRect().right === input.getBoundingClientRect().left;
			});
			expect(joined, hint).toBe(true);
		}
		for (const [label, hint, value] of [
			["Export Controlled", "Codice export", "EX42"],
			["Classificazione sicurezza", "Livello di sicurezza", "Test"],
			["Refrigerato", "Temperatura", "4 °C"],
			["Sponda idraulica", "Note sponda idraulica", "Scarico"],
			["Capex / Cespite", "Codice CAPEX", "CP42"],
		]) {
			const check = page.getByRole("checkbox", { name: label, exact: true });
			const detail = page.getByPlaceholder(hint, { exact: true });
			await expect(check.locator("..")).toHaveCSS("background-color", "rgb(255, 255, 255)");
			await expect(detail).toBeDisabled();
			await check.check();
			await expect(detail).toHaveCSS("border-top-color", orange);
			await detail.fill(value);
			await check.uncheck();
			await expect(detail).toBeDisabled();
			await check.check();
			await expect(detail).toHaveCSS("border-top-color", orange);
			await expect(detail).toBeEnabled();
			await expect(detail).toHaveValue("");
			await detail.fill(value);
		}
		const dangerous = page.getByRole("combobox", { name: "Dangerous", exact: true });
		const weightDetail = page.getByPlaceholder("Peso netto pericoloso");
		await dangerous.fill("si");
		await dangerous.press("Enter");
		await weightDetail.fill("2");
		await expect(weightDetail.locator("..")).toHaveText("kg");
		await dangerous.fill("no");
		await dangerous.press("Enter");
		await expect(weightDetail).toBeDisabled();
		await expect(weightDetail).toHaveValue("");

		const xray = page.getByRole("combobox", { name: "Sottoponibile a raggi X", exact: true });
		const notes = page.getByPlaceholder("Descrizione impedimento raggi X");
		await expect(notes).toBeHidden();
		await xray.fill("no");
		await xray.press("Enter");
		await expect(notes).toHaveCSS("border-top-color", orange);
		await notes.fill("Prova");
		await xray.fill("si");
		await xray.press("Enter");
		await expect(notes).toBeHidden();
		await xray.fill("no");
		await xray.press("Enter");
		await expect(notes).toHaveValue("");
		await notes.fill("Prova");
		const type = page.getByLabel("Tipologia materiale", { exact: true });
		await type.fill("cavi");
		await type.press("Enter");
		const originCountry = page.getByLabel("Paese di origine", { exact: true });
		await originCountry.fill("ita");
		await originCountry.press("Enter");
		const trade = page.getByRole("tab", { name: "Trade Compliance" });
		const controlled = page.getByRole("checkbox", { name: "Export Controlled", exact: true });
		const article = page.getByRole("checkbox", { name: "Ex Art. 28" });
		const law = page.getByRole("checkbox", { name: "Legge 185/90" });
		const text = page.getByLabel("Testo della nota");
		if (units?.length) {
			await article.check();
			await trade.click();
			await expect(controlled).toBeChecked();
			await expect(controlled).toBeDisabled();
			await expect(article).toBeChecked();
			await expect(law).not.toBeChecked();
			for (const [label, code] of [["Licenza", "LIC1"], ["Note Controlled", "N1"]]) {
				const picker = page.getByRole("combobox", { name: label, exact: true });
				await picker.fill(code);
				await picker.press("Enter");
			}
			await page.getByLabel("PECP/CECC").fill("A; B");
			await expect(text).toHaveValue("Testo iniziale");
			await text.fill("Testo personalizzato");
		}
		await page.keyboard.press("Control+s");
		await page.waitForURL("**/rds/test");
		await page.reload();
		if (units?.length) {
			await trade.click();
			expect(saved).toMatchObject({ license: "LIC1", exportNote: "N1", pecpCecc: "A; B" });
			await expect(text).toHaveValue("Testo personalizzato");
			await expect(article).toBeChecked();
		}
		await page.getByText("Merce (1)", { exact: true }).click();
		await page.getByRole("button", { name: "SAP42" }).click();
		expect(saved).toMatchObject({
			lines: [{ code: "SAP42", unit: "kg", capex: "CP42", materialType: "001", origin: "Italia", originCode: "IT" }],
		});
		await expect(notes).toHaveValue("Prova");
		await expect(page.getByPlaceholder("Peso netto pericoloso")).toHaveValue("");
		await expect(price).toHaveValue("4,20");
		await expect(weight).toHaveValue("2,5");
		await expect(page.getByPlaceholder("Codice export")).toHaveValue("EX42");
		await expect(detail.getByLabel("Valore totale")).toHaveValue("13,65");
		await expect(description).toHaveValue("Ricambio modificato");
		await expect(type).toHaveValue("001 · Cavi");
		await expect(originCountry).toHaveValue("Italia (IT)");
		await expect(page.getByPlaceholder("Temperatura")).toHaveValue("4 °C");
		await expect(quantity).toHaveValue("3,25");
		await expect(unit).toHaveValue("kg");

		if (units?.length) {
			await article.uncheck();
			await law.check();
			await trade.click();
			await expect(article).not.toBeChecked();
			await expect(law).toBeChecked();
			await expect(text).toHaveValue("Testo personalizzato");
			await page.getByRole("tab", { name: "Colli / Imballi (0)" }).click();
			await page.getByRole("button", { name: "Aggiungi collo" }).click();
			const length = page.getByLabel("Lunghezza 1", { exact: true });
			await length.fill("120");
			await expect(length.locator("..")).toHaveText("cm");
			await page.getByRole("button", { name: "Gestisci merce" }).click();
			const dialog = page.getByRole("dialog", { name: "Merce nel collo" });
			await dialog.getByLabel("Inserisci SAP42").check();
			await expect(dialog).toContainText("Peso del contenuto 8,125 kg");
			await dialog.getByRole("button", { name: "Conferma" }).click();
			await page.getByRole("button", { name: "Torna alla lista", exact: true }).click();
			await page.getByRole("button", { name: "Merce di Collo 1" }).click();
			const preview = page.getByRole("dialog", { name: "Merce di Collo 1 · 8,125 kg" });
			await expect(preview.getByRole("columnheader")).toHaveText([
				"Materiale", "Descrizione", "Quantità", "Peso unitario", "Peso netto",
			]);
			await expect(preview.getByRole("cell")).toHaveText(["Ricambio modificato", "3,25 kg", "2,5 kg", "8,125 kg"]);
		}
		expect(errors).toEqual([]);
	});
}
