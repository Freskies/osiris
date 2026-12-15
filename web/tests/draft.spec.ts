import { selectDraftMaterial } from "./selectMaterial";
import { expect, test } from "@playwright/test";
import { saveDraft } from "./saveDraft";

test("draft saves, conflict, expiration and logout", async ({ page, context }) => {
	test.skip(!process.env.DRAFT_TEST_URL, "Requires an isolated test server with a draft grant");
	const origin = process.env.DRAFT_TEST_URL!;

	async function login () {
		await page.getByLabel("Nome utente").fill("admin");
		await page.getByLabel("Password", { exact: true }).fill(process.env.SMOKE_PASSWORD!);
		await page.getByRole("button", { name: "Accedi" }).click();
	}

	await page.goto(origin);
	await login();
	await expect(page.getByRole("heading", { name: "Scrivania" })).toBeVisible();
	await page.getByTitle("Richieste di Spedizione").click();
	await page.getByText("Nuova RDS").click();
	await page.getByLabel("Sito", { exact: true }).press("ArrowDown");
	await page.getByLabel("Sito", { exact: true }).press("Enter");
	await page.getByLabel("Causale", { exact: true }).fill("vendita");
	await page.getByLabel("Causale", { exact: true }).press("Enter");
	await page.getByLabel("Ragione sociale").fill("Officina Prova");
	await page.getByText("Aggiungi merce").click();
	await selectDraftMaterial(page, "RDS01");
	await page.getByLabel("Descrizione materiale").fill("Test");
	const quantity = page.getByLabel("Quantità");
	await quantity.fill("3,25");
	await saveDraft(page, 1, () => page.keyboard.press("Control+s"));
	const url = page.url();
	await page.goto(url);
	await page.getByRole("tab", { name: /Merce \(/ }).click();
	await page.getByRole("button", { name: "RDS01" }).click();
	await expect(quantity).toHaveValue("3,25");
	await quantity.fill("4");
	await saveDraft(page, 2, () => page.getByText("Salva bozza").click());
	await page.reload();
	await page.getByRole("tab", { name: /Merce \(/ }).click();
	await page.getByRole("button", { name: "RDS01" }).click();
	await expect(quantity).toHaveValue("4");
	await quantity.fill("5");
	await context.clearCookies();
	await page.keyboard.press("Control+s");
	await login();
	await expect(quantity).toHaveValue("5");
	const other = await context.newPage();
	await other.goto(url);
	await other.getByLabel("Ragione sociale").fill("Azienda Test");
	await saveDraft(other, 3, () => other.getByText("Salva bozza").click());
	await page.getByText("Salva bozza").click();
	await expect(page.getByRole("alert")).toContainText("Un altro operatore");
	await expect(quantity).toHaveValue("5");
	await other.getByRole("button", { name: "Esci" }).click();
	await expect(page.getByLabel("Nome utente")).toBeVisible();
});
