import { expect, test } from "@playwright/test";

test("open a row, split a material between packages and reopen the saved draft", async ({ page }) => {
	test.skip(!process.env.DRAFT_TEST_URL, "Requires an isolated server with demo sites");
	await page.goto(process.env.DRAFT_TEST_URL!);
	await page.getByLabel("Nome utente").fill("admin");
	await page.getByLabel("Password", { exact: true }).fill(process.env.SMOKE_PASSWORD!);
	const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
	await click("Accedi");
	const cell = await page.locator("tbody tr").first().locator("td").last().boundingBox();
	if (!cell) throw new Error("Missing delivery cell");
	await page.mouse.click(cell.x + cell.width / 2, cell.y + cell.height / 2);
	await expect(page.getByText("Salva bozza")).toBeVisible();
	await page.getByTitle("Scrivania").click();
	await page.getByText("Nuova RDS").click();
	await page.getByLabel("Sito", { exact: true }).click();
	await expect(page.getByRole("listbox", { name: "Risultati Sito" }).getByRole("option")).toHaveText([
		"Aquila",
		"Gorgonzola",
		"Roma",
		"Torino",
	]);
	await page.getByLabel("Sito", { exact: true }).fill("oma");
	await page.getByLabel("Sito", { exact: true }).press("Enter");
	await page.getByLabel("Causale", { exact: true }).fill("vendita");
	await page.getByLabel("Causale", { exact: true }).press("Enter");
	await page.getByLabel("Ordine d’acquisto").fill("PO-505");
	await click("Aggiungi merce");
	await page.getByLabel("Codice materiale 1").fill("ABC");
	await page.getByLabel("Quantità 1").fill("3,3");
	await page.getByLabel("Peso netto unitario (kg) 1").fill("2");
	await page.getByLabel("Refrigerato").check();
	await page.getByRole("tab", { name: "Approvazione (0)", exact: true }).click();
	await click("Aggiungi approvatore");
	await page.getByLabel("Divisione 1", { exact: true }).fill("orin");
	await page.getByLabel("Divisione 1", { exact: true }).press("Enter");
	await page.getByLabel("Ruolo 1").fill("PM");
	await page.getByRole("tab", { name: "Colli / Imballi (0)", exact: true }).click();
	await click("Aggiungi collo");
	const part = page.getByLabel("Quantità nel collo per riga 1");
	await part.fill("1,1");
	await page.getByLabel("Tara (kg) 1").fill("1");
	await click("Calcola da contenuto");
	await expect(page.getByLabel("Peso lordo (kg) 1")).toHaveValue("3,2");
	await click("Torna alla lista");
	await click("Aggiungi collo");
	await part.fill("2,3");
	await expect(page.getByRole("alert")).toContainText("superiore");
	await part.fill("2,2");
	await page.keyboard.press("Control+s");
	await expect(page.getByText(/Versione 1$/)).toBeVisible();
	await page.reload();
	await expect(page.getByLabel("Sito", { exact: true })).toHaveValue("Roma");
	await expect(page.getByLabel("Ordine d’acquisto")).toHaveValue("PO-505");
	await page.getByRole("tab", { name: "Merce (1)", exact: true }).click();
	await click("ABC");
	await expect(page.getByLabel("Refrigerato")).toBeChecked();
	await page.getByRole("tab", { name: "Approvazione (1)", exact: true }).click();
	await expect(page.getByLabel("Ruolo 1")).toHaveValue("PM");
	await page.getByRole("tab", { name: "Colli / Imballi (2)", exact: true }).click();
	await click("Collo 2");
	await expect(part).toHaveValue("2,2");
	await part.fill("");
	await click("Salva bozza");
	await expect(page.getByText(/Versione 2$/)).toBeVisible();
	await page.reload();
	await page.getByRole("tab", { name: "Colli / Imballi (2)", exact: true }).click();
	await click("Collo 2");
	await expect(part).toHaveValue("");
});
