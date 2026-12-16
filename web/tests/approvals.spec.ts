import { selectDraftMaterial } from "./selectMaterial";
import { expect, test } from "@playwright/test";
import { saveDraft } from "./saveDraft";

test("gruppi di firma, rifiuto, nuova bozza e annullamento dopo la firma", async ({ page }) => {
	test.skip(!process.env.DRAFT_TEST_URL, "Richiede un server isolato con permesso RdS");
	await page.goto(process.env.DRAFT_TEST_URL!);
	await page.getByLabel("Nome utente").fill("admin");
	await page.getByLabel("Password", { exact: true }).fill(process.env.SMOKE_PASSWORD!);
	const button = (name: string) => page.getByRole("button", { name, exact: true });
	await button("Accedi").click();
	await page.getByTitle("Richieste di Spedizione").click();
	await page.getByText("Nuova RDS").click();
	await page.getByLabel("Sito", { exact: true }).press("ArrowDown");
	await page.getByLabel("Sito", { exact: true }).press("Enter");
	await page.getByLabel("Causale", { exact: true }).fill("vendita");
	await page.getByLabel("Causale", { exact: true }).press("Enter");
	const field = (name: string) => page.getByLabel(name, { exact: true });

	async function first (name: string) {
		await field(name).press("ArrowDown");
		await field(name).press("Enter");
	}

	await first("Tipologia");
	await field("Ubicazione del materiale").fill("Magazzino");
	await field("Data imballo").fill("2026-12-15");
	await field("Ragione sociale").fill("Destinatario prova");
	await field("Indirizzo").fill("Via Test");
	await first("Nazione");
	await field("Telefono").fill("+390612345678");
	await field("Ordine d’acquisto").fill("PO");
	await field("Contratto di vendita").fill("CT");
	await field("RDA").fill("RDA1");
	await first("Incoterms");
	await first("Porto");
	await field("Nominativo proprietario").fill("Proprietario prova");
	await field("All’attenzione di (proprietario)").fill("Ufficio");
	await first("Programma");
	await field("CdC").fill("TEST");
	await button("Aggiungi merce").click();
	for (const name of ["Part Number", "Serial Number", "Batch", "Quantità", "Peso netto unitario", "Valore unitario"]) {
		await field(name).fill("1");
	}
	await first("Paese di origine");
	for (const name of ["Dangerous", "Sottoponibile a raggi X"]) {
		await field(name).fill(name === "Dangerous" ? "No" : "Sì");
		await field(name).press("Enter");
	}
	await selectDraftMaterial(page, "RDS01");
	await page.getByLabel("Descrizione materiale").fill("Prova firma");
	await expect(button("Invia in firma")).toHaveCount(0);
	const tab = page.getByRole("tab", { name: /Approvazione/ });
	await tab.click();
	const divider = button("Aggiungi separatore");
	await divider.click();
	await expect(button("Invia in firma")).toHaveCount(0);
	const dialog = page.getByRole("dialog");
	const role = dialog.getByRole("combobox", { name: "Ruolo" });
	await button("Aggiungi approvatore").click();
	await expect(dialog.getByLabel("Divisione")).toHaveCount(0);
	await expect(dialog.getByRole("checkbox")).toHaveCount(0);
	await role.selectOption("urs");
	await dialog.getByRole("checkbox").first().check();
	await role.selectOption("rds");
	await expect(dialog.getByRole("checkbox")).toHaveCount(0);
	const user = dialog.getByLabel("Utente", { exact: true });
	await user.fill("adm");
	await dialog.getByRole("option", { name: "admin", exact: true }).click();
	await expect(role).toBeDisabled();
	await button("Cancella utente").click();
	await expect(role).toBeEnabled();
	await user.fill("admin");
	await expect(dialog.getByRole("option", { name: "admin", exact: true })).toBeVisible();
	await user.press("Enter");
	await button("Aggiungi").click();
	await button("Aggiungi approvatore").click();
	await role.selectOption("rds");
	await button("Aggiungi").click();
	await expect(button("Invia in firma")).toBeVisible();
	await divider.click();
	await button("Sposta RdS").dragTo(button("Sposta Separatore").last(), { targetPosition: { x: 8, y: 30 } });
	await divider.click();
	await saveDraft(page, 1, () => button("Salva bozza").click());
	await page.reload();
	await tab.click();
	await expect(button("Sposta Separatore")).toHaveCount(1);
	await button("Rimuovi RdS").click();
	await button("Invia in firma").click();
	await expect(page.getByText("In Firma", { exact: true })).toBeVisible();
	await page.goto(process.env.DRAFT_TEST_URL!);
	const signatures = page.getByRole("button", { name: /in attesa della tua firma/i });
	await expect(signatures).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByText("Nuova RDS")).toHaveCount(0);
	await signatures.click();
	await expect(page.getByRole("heading", { name: "Scrivania" })).toBeVisible();
	await expect(page.getByTitle("Approvazioni").locator("b")).toHaveCount(0);
	await page.getByRole("cell", { name: "Destinatario prova" }).first().click();
	await expect(dialog.getByLabel("Ragione sociale", { exact: true })).toHaveValue("Destinatario prova");
	await expect(button("Torna alla lista delle pratiche")).toHaveCount(0);
	await dialog.getByRole("tab", { name: /Merce/ }).click();
	await expect(dialog.getByText("Prova firma")).toBeVisible();
	await button("Rifiuta").click();
	await page.getByLabel("Motivo del rifiuto").fill("Controllare il destinatario");
	await button("Conferma rifiuto").click();
	await expect(page.getByText("Rifiuto registrato.")).toBeVisible();
	await expect(signatures.locator("strong")).toHaveText("0");
	await page.getByRole("button", { name: /RdS rifiutate/ }).click();
	await expect(signatures).toHaveCount(0);
	await page.getByRole("link", { name: /Destinatario prova/ }).first().click();
	await button("Crea nuova RdS in bozza").click();
	await expect(field("Ragione sociale")).toHaveValue("Destinatario prova");
	await tab.click();
	await divider.click();
	await button("Aggiungi approvatore").click();
	await role.selectOption("rds");
	await button("Aggiungi").click();
	await button("Invia in firma").click();
	await expect(page.getByText("In Firma", { exact: true })).toBeVisible();
	const url = page.url();
	const number = await page.locator("h1").evaluate((heading) => heading.firstChild!.textContent!.trim());
	const requests = page.getByRole("row").filter({ has: button(number) });
	await page.getByTitle("Approvazioni").click();
	await requests.getByText("Personale", { exact: true }).click();
	await button("Approva").click();
	const approved = requests.filter({ hasText: "Approvata da te" }).first();
	await approved.getByText("Approvata da te").click();
	await button("Rifiuta").click();
	await page.getByLabel("Motivo del rifiuto").fill("Verifica");
	await button("Conferma rifiuto").click();
	const refused = requests.filter({ hasText: "Rifiutata da te" }).first();
	await refused.getByText("Rifiutata da te").click();
	await button("Approva").click();
	await expect(approved).toBeVisible();
	await requests.getByText("rds", { exact: true }).click();
	await button("Approva").click();
	await expect(page.getByText("Autorizzata", { exact: true }).first()).toBeVisible();
	await expect(approved).toHaveCount(0);
	const endpoint = url.replace("/rds/", "/api/approvals/");
	const response = await page.request.get(endpoint);
	expect(response.ok()).toBeTruthy();
	const { record } = await response.json();
	expect(record.status).toBe("Autorizzata");
	const late = await page.request.post(endpoint, {
		data: { position: 1, version: record.version, decision: "reject", reason: "Fuori tempo" },
	});
	expect(late.status()).toBe(403);
	await page.goto(url);
	await button("Annulla RdS").click();
	await button("Torna alla RdS").click();
	await expect(button("Annulla RdS")).toBeVisible();
	await button("Annulla RdS").click();
	await button("Conferma annullamento").click();
	await expect(page.getByText("Annullata", { exact: true })).toBeVisible();
	await page.reload();
	await expect(page.getByText("Annullata", { exact: true })).toBeVisible();
	await expect(button("Annulla RdS")).toHaveCount(0);
});

test("la Scrivania apre le due firme prima delle bozze e nasconde i blocchi vuoti", async ({ page }) => {
	const origin = process.env.DRAFT_TEST_URL ?? "http://127.0.0.1:8080";
	const site = { id: "roma", name: "Roma", canCreate: true, responsible: true };
	let unavailable = true;
	const items = [1, 2].map((id) => ({
		id: String(id), number: "Firma " + id, site: site.name, status: "In Firma", canSign: true,
		position: 1, version: 1, lines: [],
	}));
	await page.route("**/api/**", (route) => {
		const url = new URL(route.request().url());
		switch (url.pathname) {
			case "/api/session":
				return route.fulfill({
					json: {
						authenticated: true,
						username: "test",
						expiresAt: Date.now() / 1000 + 600
					}
				});
			case "/api/rds":
				return route.fulfill({ json: { sites: [site], deskCount: 1, approvalCount: items.length } });
			case "/api/desk":
			case "/api/rds/query":
				return route.fulfill({
					json: {
						total: 1,
						items: [{ id: "3", number: "Bozza 3", siteId: site.id, self: "/rds/3", status: "Bozza" }]
					},
				});
			case "/api/rds/catalogs":
				return route.fulfill({ json: { version: "1", catalogs: {}, units: [] } });
			case "/api/rds/3":
				return route.fulfill({
					json: {
						id: "3", number: "Bozza 3", siteId: site.id, status: "Bozza", actions: ["edit"],
						version: 1, lines: [], boxes: [], requester: "test",
					},
				});
			case "/api/approvals/1":
				if (unavailable) return route.fulfill({ status: 404 });
				return route.fulfill({
					json: {
						record: { ...items[0], siteId: site.id, requester: "test", recipient: "Prova", actions: ["read"] },
						site, catalogs: {}, units: [],
					},
				});
			case "/api/approvals":
				if (url.searchParams.get("firma") !== "scrivania") return route.fulfill({ status: 400 });
				return route.fulfill({ json: { items } });
			default:
				return route.fulfill({ status: 404 });
		}
	});
	await page.goto(origin);
	const pending = page.getByRole("button", { name: /in attesa della tua firma 2/ });
	const drafts = page.getByRole("button", { name: /RdS in bozza/ });
	const badge = page.getByTitle("Scrivania").locator("b");
	await expect(badge).toHaveText("3");
	await expect(pending).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByRole("button", { name: /RdS rifiutate/ })).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Approva", exact: true })).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Rifiuta", exact: true })).toHaveCount(0);
	await page.getByRole("button", { name: "Firma 1" }).press("Enter");
	const modal = page.getByRole("dialog");
	await expect(modal.getByRole("alert")).toContainText("RDS non disponibile");
	unavailable = false;
	await modal.getByRole("button", { name: "Riprova" }).click();
	await expect(modal.getByLabel("Ragione sociale", { exact: true })).toHaveValue("Prova");
	const approve = modal.getByRole("button", { name: "Approva", exact: true });
	const reject = modal.getByRole("button", { name: "Rifiuta", exact: true });
	await expect(approve).toBeVisible();
	await expect(reject).toBeVisible();
	const left = (await approve.boundingBox())!;
	const right = (await reject.boundingBox())!;
	expect(left.y).toBe(right.y);
	expect(Math.abs(left.width - right.width)).toBeLessThan(1);
	await page.keyboard.press("Escape");
	await expect(modal).toHaveCount(0);
	const open = page.getByRole("button", { name: "Firma 1" });
	await open.click();
	await page.mouse.click(4, 4);
	await expect(modal).toHaveCount(0);
	await open.click();
	await modal.getByRole("button", { name: "Chiudi", exact: true }).click();
	await expect(modal).toHaveCount(0);
	await drafts.click();
	await page.getByText("Bozza 3").click();
	await page.getByRole("button", { name: "Torna alla Scrivania" }).click();
	await expect(drafts).toHaveAttribute("aria-pressed", "true");
	await page.goForward();
	await expect(page).toHaveURL(new URL("/rds/3", origin).href);
	await page.goBack();
	await expect(drafts).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByText("Bozza 3")).toBeVisible();
	await pending.click();
	await expect(page.getByRole("button", { name: "Approva", exact: true })).toHaveCount(0);
	await expect(page).toHaveURL(new URL("/", origin).href);
	items.length = 0;
	await page.reload();
	await expect(badge).toHaveText("1");
	await expect(drafts).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByRole("button", { name: /in attesa della tua firma/ })).toHaveCount(0);

	await page.getByTitle("Richieste di Spedizione").click();
	await page.getByText("Bozza 3").click();
	await page.getByRole("button", { name: "Torna alla lista delle pratiche" }).click();
	await expect(page).toHaveURL(new URL("/rds", origin).href);
	await page.goBack();
	await expect(page).toHaveURL(new URL("/", origin).href);
});
