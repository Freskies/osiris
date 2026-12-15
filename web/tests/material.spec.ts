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
		await page.getByLabel("Sito", { exact: true }).fill("oma");
		await page.getByLabel("Sito", { exact: true }).press("Enter");
		await page.getByLabel("Causale", { exact: true }).fill("vendita");
		await page.getByLabel("Causale", { exact: true }).press("Enter");
		await page.getByText("Aggiungi merce").click();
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
		await quantity.fill("3,25");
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
		for (const hint of ["Codice export", "Codice CAPEX", "Temperatura", "Livello di sicurezza", "Peso netto pericoloso (kg)", "Note raggi X", "Note sponda idraulica"]) {
			const joined = await page.getByPlaceholder(hint, { exact: true }).evaluate((input) => {
				const row = input.parentElement!;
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
			await detail.fill(value);
			await check.uncheck();
			await expect(detail).toBeDisabled();
			await check.check();
			await expect(detail).toBeEnabled();
			await expect(detail).toHaveValue("");
			await detail.fill(value);
		}
		for (const [label, hint, value] of [
			["Dangerous", "Peso netto pericoloso (kg)", "2"],
			["Sottoponibile a raggi X", "Note raggi X", "Prova"],
		]) {
			const choice = page.getByRole("combobox", { name: label, exact: true });
			const detail = page.getByPlaceholder(hint, { exact: true });
			await expect(choice.locator("../..")).toHaveCSS("background-color", "rgb(255, 255, 255)");
			await choice.fill("si");
			await choice.press("Enter");
			await detail.fill(value);
			await choice.fill("no");
			await choice.press("Enter");
			await expect(detail).toBeDisabled();
			await expect(detail).toHaveValue("");
		}
		const type = page.getByLabel("Tipologia materiale", { exact: true });
		await type.fill("cavi");
		await type.press("Enter");
		const originCountry = page.getByLabel("Paese di origine", { exact: true });
		await originCountry.fill("ita");
		await originCountry.press("Enter");
		await page.keyboard.press("Control+s");
		await page.waitForURL("**/rds/test");
		await page.reload();
		await page.getByText("Merce (1)", { exact: true }).click();
		await page.getByRole("button", { name: "SAP42" }).click();
		expect(saved).toMatchObject({
			lines: [{ code: "SAP42", unit: "kg", capex: "CP42", materialType: "001", origin: "Italia", originCode: "IT" }],
		});
		await expect(page.getByPlaceholder("Note raggi X")).toBeDisabled();
		await expect(page.getByPlaceholder("Peso netto pericoloso (kg)")).toHaveValue("");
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
		expect(errors).toEqual([]);
	});
}
