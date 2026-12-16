import { selectDraftMaterial } from "./selectMaterial";
import { expect, test } from "@playwright/test";
import { saveDraft } from "./saveDraft";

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
	await expect(page.getByRole("heading", { name: "Riepilogo RDS" })).toBeVisible();
	await expect(page.getByText("Salva bozza")).toBeHidden();
	await page.getByTitle("Richieste di Spedizione").click();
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
	await selectDraftMaterial(page, "ABC");
	await page.getByLabel("Quantità").fill("3,3");
	await page.getByLabel("Peso netto unitario").fill("2");
	await page.getByLabel("Refrigerato", { exact: true }).check();
	await page.getByRole("tab", { name: "Approvazione (0)", exact: true }).click();
	await click("Aggiungi approvatore");
	const approverDialog = page.getByRole("dialog");
	await approverDialog.getByLabel("Ruolo").selectOption("rds");
	await approverDialog.getByRole("button", { name: "Aggiungi", exact: true }).click();
	await page.getByRole("tab", { name: "Colli / Imballi (0)", exact: true }).click();
	await click("Aggiungi collo");
	await expect(page.getByLabel("Bollini MEM 1")).not.toBeEditable();
	const packaging = page.getByLabel("Tipo imballo", { exact: true });
	await packaging.fill("plt");
	const pallet = page.getByRole("option", { name: "PALLET", exact: true });
	await expect(pallet.locator("svg")).toBeVisible();
	await packaging.press("Enter");
	await expect(packaging).toHaveValue("PALLET");
	const boxNotes = page.getByRole("group", { name: "Identificazione collo" }).getByLabel("Note", { exact: true });
	await page.getByLabel("Box ID 1").fill("TEST-10-C03");
	await boxNotes.fill("Tenere asciutto");
	const stackable = page.getByRole("checkbox", { name: "Colli sovrapponibili" });
	await stackable.check();
	const notes = page.getByPlaceholder("Note sovrapposizione");
	await notes.fill("Prova");
	await stackable.uncheck();
	await expect(notes).toHaveValue("");
	await click("Gestisci merce");
	const contentsDialog = page.getByRole("dialog", { name: "Merce nel collo" });
	await contentsDialog.getByLabel("Inserisci ABC").check();
	const part = contentsDialog.getByLabel("Quantità nel collo per riga 1");
	await part.fill("1,1");
	await contentsDialog.getByRole("button", { name: "Conferma", exact: true }).click();
	const net = page.getByLabel("Peso netto 1");
	await expect(net).toHaveValue("2,2");
	await expect(net.locator("..")).toHaveText("kg");
	await expect(net).not.toBeEditable();
	await expect(page.getByRole("group", { name: "Contenuto", exact: true })).toContainText("Ricambio");
	const gross = page.getByLabel("Peso lordo 1");
	await gross.fill("1");
	await expect(gross).toHaveAttribute("aria-invalid", "true");
	await expect(page.getByRole("alert")).toContainText("TEST-10-C03 · Il peso lordo non può essere inferiore al netto");
	await expect(page.getByLabel("Tara 1")).toHaveValue("");
	await page.keyboard.press("Control+s");
	await expect(gross).toBeFocused();
	await page.getByLabel("Tara 1").fill("-1");
	await expect(page.getByRole("alert")).toContainText("non negativo");
	await page.getByLabel("Tara 1").fill("1");
	await expect(page.getByLabel("Peso lordo 1")).toHaveValue("3,2");
	await page.getByLabel("Peso lordo 1").fill("4");
	await expect(page.getByLabel("Tara 1")).toHaveValue("1,8");
	await click("Gestisci merce");
	await part.fill("1");
	await page.keyboard.press("Escape");
	await click("Continua a modificare");
	await expect(part).toHaveValue("1");
	await page.mouse.click(4, 4);
	await click("Esci senza salvare");
	await expect(net).toHaveValue("2,2");
	await click("Gestisci merce");
	await part.fill("1,10");
	await click("Annulla");
	await click("Salva");
	await click("Gestisci merce");
	await expect(part).toHaveValue("1,10");
	await page.keyboard.press("Escape");
	await expect(contentsDialog).toBeHidden();

	async function size (index: number, values: string[]) {
		for (const [i, label] of ["Lunghezza", "Larghezza", "Altezza"].entries()) {
			await page.getByLabel(label + " " + index).fill(values[i]);
		}
	}

	await size(1, ["4", "3", "2"]);
	await click("Torna alla lista");
	await expect(page.getByRole("button", { name: "TEST-10-C03", exact: true }).locator("svg")).toBeVisible();
	await click("Merce di TEST-10-C03");
	const preview = page.getByRole("dialog", { name: "Merce di TEST-10-C03 · 2,2 kg", exact: true });
	await expect(preview).toContainText("Ricambio");
	await expect(preview.getByRole("columnheader")).toHaveText([
		"Materiale", "Descrizione", "Quantità", "Peso unitario", "Peso netto",
	]);
	await expect(preview.getByRole("cell").last()).toHaveText("2,2 kg");
	await expect(preview.getByText("2 kg", { exact: true })).toBeVisible();
	await expect(preview.getByText("Contenuto", { exact: true })).toHaveCount(0);
	await page.keyboard.press("Escape");
	await click("Aggiungi collo");
	await click("Gestisci merce");
	const secondContents = page.getByRole("dialog", { name: "Merce nel collo" });
	await secondContents.getByLabel("Inserisci ABC").check();
	const secondPart = secondContents.getByLabel("Quantità nel collo per riga 1");
	await secondPart.fill("2,3");
	await expect(secondContents.getByRole("alert")).toContainText("entro il disponibile");
	await secondPart.fill("2,2");
	await secondContents.getByRole("button", { name: "Conferma", exact: true }).click();
	await page.getByLabel("Tara 2").fill("0,6");
	await size(2, ["3", "5", "2"]);
	await click("Torna alla lista");
	const first = page.getByRole("button", { name: "TEST-10-C03", exact: true });
	const second = page.getByRole("button", { name: "Collo 2", exact: true });
	await first.hover();
	await expect(first).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
	await second.dragTo(first);
	await expect(page.getByRole("alert")).toContainText("TEST-10-C03 · Gli imballi non entrano");
	await click("Chiudi messaggio");
	await expect(page.getByRole("alert")).toHaveCount(0);
	await second.dragTo(first);
	await expect(page.getByRole("alert")).toContainText("TEST-10-C03 · Gli imballi non entrano");
	await expect(page.getByLabel("Sposta Collo 2")).toHaveCount(0);
	await click("Collo 2");
	await page.getByLabel("Larghezza 2").fill("4");
	await click("Torna alla lista");
	await second.dragTo(first);
	const nested = page.locator("article article");
	await expect(nested).toHaveCount(1);
	await second.dragTo(page.getByRole("region", { name: "Gerarchia colli e imballi" }), {
		targetPosition: {
			x: 6,
			y: 6
		}
	});
	await expect(nested).toHaveCount(0);
	await second.dragTo(first);
	await expect(nested).toHaveCount(1);
	await click("TEST-10-C03");
	await expect(net).toHaveValue("5");
	await expect(net).not.toBeEditable();
	await gross.fill("6,8");
	await saveDraft(page, 1, () => page.keyboard.press("Control+s"));
	await page.reload();
	await expect(page.getByLabel("Sito", { exact: true })).toHaveValue("Roma");
	await expect(page.getByLabel("Ordine d’acquisto")).toHaveValue("PO-505");
	await page.getByRole("tab", { name: "Merce (1)", exact: true }).click();
	await click("ABC");
	await expect(page.getByLabel("Refrigerato", { exact: true })).toBeChecked();
	await page.getByRole("tab", { name: "Approvazione (1)", exact: true }).click();
	await expect(page.getByRole("button", { name: "Modifica RdS" })).toBeVisible();
	await page.getByRole("tab", { name: "Colli / Imballi (2)", exact: true }).click();
	await expect(nested).toHaveCount(1);
	await click("TEST-10-C03");
	await expect(boxNotes).toHaveValue("Tenere asciutto");
	await expect(packaging).toHaveValue("PALLET");
	await expect(net).toHaveValue("5");
	await expect(page.getByLabel("Tara 1")).toHaveValue("1,8");
	await expect(page.getByLabel("Peso lordo 1")).toHaveValue("6,8");
	await click("Torna alla lista");
	await click("Collo 2");
	await click("Gestisci merce");
	const reopenedContents = page.getByRole("dialog", { name: "Merce nel collo" });
	const reopenedPart = reopenedContents.getByLabel("Quantità nel collo per riga 1");
	await expect(reopenedPart).toHaveValue("2,2");
	await reopenedPart.fill("");
	await reopenedContents.getByRole("button", { name: "Conferma", exact: true }).click();
	await expect(page.getByLabel("Peso netto 2")).toHaveValue("");
	await saveDraft(page, 2, () => click("Salva bozza"));
	await page.reload();
	await page.getByRole("tab", { name: "Colli / Imballi (2)", exact: true }).click();
	await click("Collo 2");
	await click("Gestisci merce");
	await expect(page.getByRole("dialog", { name: "Merce nel collo" }).getByLabel("Quantità nel collo per riga 1")).toBeDisabled();
});
