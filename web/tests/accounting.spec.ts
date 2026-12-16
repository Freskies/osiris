import { selectDraftMaterial } from "./selectMaterial";
import { expect, test } from "@playwright/test";

test("RDS opening date, project codes and program override survive save", async ({ page }) => {
	await page.route((url) => url.pathname === "/api/session", (route) =>
		route.fulfill({ json: { authenticated: true, username: "test", expiresAt: Date.now() / 1000 + 600 } }),
	);
	let saved: Record<string, unknown> | undefined;
	await page.route((url) => url.pathname === "/api/rds", async (route) => {
		if (route.request().method() === "POST") {
			saved = {
				...route.request().postDataJSON(),
				number: "RDS2026RM1",
				status: "Bozza",
				id: "test",
				self: "/rds/test",
				actions: ["edit"],
				version: 1
			};
			return route.fulfill({ json: saved });
		}
		return route.fulfill({
			json: {
				sites: [{ id: "roma", name: "Roma", canCreate: true, code: "RM", nextByYear: { "2025": "8" } },
					{ id: "torino", name: "Torino", canCreate: true, code: "TO", nextByYear: {} }], deskCount: 0
			}
		});
	});
	await page.route((url) => url.pathname === "/api/rds/catalogs", (route) => {
		return route.fulfill({
			json: {
				version: "1",
				catalogs: {
					materialTypes: [{ code: "001", name: "Cavi" }],
					causes: [
						{ code: "A", name: "ATTREZZATURA PER ATTIVITÀ PRESSO TERZI" },
						{ code: "B", name: "C/TO CALIBRAZIONE" },
						{ code: "C", name: "C/TO VENDITA" },
						{ code: "D", name: "RESO DA C/TO CALIBRAZIONE" },
					],
					incoterms: [
						{ code: "DAT", name: "Consegnata in Terminal" },
						{ code: "FCA", name: "Franco Vettore" },
					],
					currencies: [{ code: "EUR", name: "Euro" }, { code: "USD", name: "Dollaro statunitense" }],
					porto: [
						{ code: "Porto Franco", name: "Porto Franco" },
						{ code: "Porto Assegnato", name: "Porto Assegnato" },
					],
					kinds: [{ code: "Internazionale", name: "Internazionale" }],
					choices: [{ code: "Sì", name: "Sì" }],
					countries: [{ code: "IT", name: "ITALY" }],
					phones: [{ code: "IT", name: "Italia", prefix: "39" }, { code: "FR", name: "Francia", prefix: "33" }],
				},
				units: []
			}
		});
	});
	await page.route((url) => url.pathname === "/api/rds/test", (route) => {
		if (route.request().method() === "PUT") {
			saved = { ...saved, ...route.request().postDataJSON(), version: 2 };
		}
		return route.fulfill({ json: saved });
	});
	const origin = process.env.DRAFT_TEST_URL ?? process.env.SMOKE_URL ?? "http://127.0.0.1:8080";

	await page.route((url) => url.pathname === "/api/rds/accounting", (route) => route.fulfill({
		json: {
			projects: [
				{ code: "A", description: "Ricambi motore Torino", program: "P", pairs: [{ cig: "C1", cup: "U1" }] },
				{
					code: "B",
					description: "Progetto motore Roma",
					program: "P",
					pairs: [{ cig: "C2", cup: "U2" }, { cig: "C3", cup: "U3" }]
				},
			],
			centers: [{ code: "CDC", description: "Logistica" }],
			programs: [{ code: "P" }, { code: "XQ23", description: "Programma Alternativo città" }],
		}
	}));
	await page.route((url) => url.pathname === "/api/rds/parties", (route) => {
		const params = new URL(route.request().url()).searchParams;
		const q = params.get("q");
		const alpi = {
			name: "Alpi", code: "A2", email: "test@example.org", phone: "123", addresses: [
				{ id: "main", label: "Sede principale", address: "Via Test, Roma", countryCode: "IT", country: "Italia" },
				{
					id: "address:2",
					label: "Deposito",
					address: "Rue Test, Paris",
					countryCode: "FR",
					country: "Francia",
					contact: "Anna",
					phone: "456"
				},
			]
		};
		if (params.get("offset") === "25") return route.fulfill({ json: { items: [{ name: "Zeta", code: "Z" }] } });
		return route.fulfill({
			json: {
				items: q === "alp" ? [{ name: "Alpina", code: "A1" }, alpi] : [alpi, {
					name: "Beta", code: "B", addresses: [
						{
							id: "address:3",
							label: "Deposito",
							address: "Via Prova, Torino",
							countryCode: "IT",
							country: "Italia"
						},
					]
				},
					...Array.from({ length: 23 }, (_, i) => ({ name: "Test " + i, code: String(i) }))]
			}
		});
	});
	await page.goto(origin + "/rds/nuova");
	const field = (name: string) => page.getByLabel(name, { exact: true });
	await expect(field("Data apertura")).toHaveValue(new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" }));
	await expect(field("Sito")).toHaveValue("");
	const nation = page.getByRole("combobox", { name: "Nazione", exact: true });
	await expect(nation).toBeVisible();
	const reason = field("Causale");
	await expect(reason).toHaveValue("");
	const back = page.getByRole("button", { name: "Torna alla lista delle pratiche", exact: true });
	const save = page.getByRole("region", { name: "Azioni" }).getByRole("button", { name: "Salva bozza" });
	await expect(save).toBeHidden();
	await field("Ragione sociale").fill("Test");
	await expect(save).toBeVisible();
	await back.click();
	await page.keyboard.press("Escape");
	await expect(back).toBeFocused();
	await back.click();
	await page.getByRole("button", { name: "Salva ed esci" }).click();
	await expect(field("Sito")).toBeFocused();
	await field("Ragione sociale").fill("");
	await field("Sito").fill("oma");
	await field("Sito").press("Enter");
	await field("Incoterms").click();
	await expect(page.getByRole("listbox", { name: "Risultati Incoterms" }).getByRole("option")).toHaveCount(2);
	await field("Incoterms").fill("terminal");
	await field("Incoterms").press("Enter");
	await expect(field("Incoterms")).toHaveValue("DAT · Consegnata in Terminal");
	await field("Incoterms").fill("vettore");
	await field("Incoterms").press("Enter");
	await field("Tipologia").fill("ter naz");
	await field("Tipologia").press("Enter");
	await expect(field("Tipologia")).toHaveValue("Internazionale");
	await expect(field("Luogo Incoterms")).toHaveCount(0);
	await expect(field("Descrizione valuta")).toHaveCount(0);
	await expect(field("Valuta")).toHaveValue("EUR · Euro");
	await expect(field("Commessa")).toBeEnabled();
	await field("Valuta").click();
	await page.keyboard.press("Tab");
	await expect(field("Commessa")).toBeFocused();
	await field("Valuta").fill("statunitense");
	await field("Valuta").press("Enter");
	await expect(field("Valuta")).toHaveValue("USD · Dollaro statunitense");
	await expect(field("Porto")).toHaveValue("");
	await field("Porto").fill("franc");
	await field("Porto").press("Enter");
	await field("Porto").fill("segnat");
	await field("Porto").press("Enter");
	await expect(field("Completamento (%)")).toHaveCount(0);
	await reason.fill("vendita");
	await reason.press("Tab");
	await expect(field("Tipologia")).toBeFocused();
	await expect(reason).toHaveValue("");
	await reason.fill("libraz");
	await reason.press("ArrowDown");
	await reason.press("Tab");
	await expect(field("Tipologia")).toBeFocused();
	await expect(reason).toHaveValue("");
	await page.getByText("Salva bozza").click();
	await expect(field("Causale")).toBeFocused();
	await expect(field("Causale")).toHaveAttribute("aria-invalid", "true");
	expect(saved).toBeUndefined();
	await expect(page.getByText("Seleziona la causale della spedizione.")).toBeVisible();
	const options = page.getByRole("listbox", { name: "Risultati Causale" }).getByRole("option");
	await expect(options).toHaveCount(4);
	await reason.pressSequentially("libraz");
	await expect(options).toHaveText(["C/TO CALIBRAZIONE", "RESO DA C/TO CALIBRAZIONE"]);
	await reason.press("ArrowDown");
	await reason.press("ArrowDown");
	await reason.press("Enter");
	await expect(reason).toHaveValue("RESO DA C/TO CALIBRAZIONE");
	await reason.fill("terzi attivita");
	await expect(options).toHaveText(["ATTREZZATURA PER ATTIVITÀ PRESSO TERZI"]);
	await reason.press("Escape");
	await expect(reason).toHaveValue("RESO DA C/TO CALIBRAZIONE");
	await reason.fill("libraz");
	await reason.press("Enter");
	await expect(reason).toHaveValue("C/TO CALIBRAZIONE");
	await reason.fill("vendita");
	await reason.press("Tab");
	await expect(reason).toHaveValue("C/TO CALIBRAZIONE");
	expect(saved).toBeUndefined();
	await expect(field("Divisione")).toHaveCount(0);
	await expect(field("Altro")).toHaveCount(0);
	await expect(field("Sede di consegna")).toBeDisabled();
	await expect(field("Sede di consegna")).toHaveValue("");
	await expect(field("Indirizzo")).toHaveAttribute("type", "text");
	await expect(field("Dettagli collaudo")).toHaveAttribute("placeholder", "Dettagli collaudo");
	await expect(field("Richiedente")).toHaveCSS("background-color", "rgb(237, 240, 244)");
	await expect(field("Data apertura")).toHaveCSS("height", "38px");
	await expect(page.locator('[name="reason"]')).toHaveCSS("height", "38px");
	const inspection = field("Obbligo collaudo").locator("../..");
	const layout = () => inspection.evaluate((row) => {
		const [check, details] = Array.from(row.children, (child) => child.getBoundingClientRect());
		return {
			fullWidth: row.clientWidth === row.parentElement!.clientWidth,
			centered: Math.abs(check.top + check.height / 2 - details.top - details.height / 2) < 1,
			gap: details.left - check.right,
			stacked: details.top >= check.bottom,
		};
	});
	expect(await layout()).toMatchObject({ fullWidth: true, centered: true, gap: 0 });
	const desktop = page.viewportSize()!;
	await page.setViewportSize({ width: 390, height: 844 });
	expect(await layout()).toMatchObject({ fullWidth: true, stacked: true });
	await page.setViewportSize(desktop);
	await expect(field("Dettagli collaudo")).toBeDisabled();
	const checkbox = field("Obbligo collaudo");
	await checkbox.press("Enter");
	await expect(checkbox).toBeChecked();
	await field("Dettagli collaudo").fill("Test");
	await field("Dettagli collaudo").press("Enter");
	await expect(field("Dettagli collaudo")).toBeFocused();
	await checkbox.press("Enter");
	await expect(checkbox).not.toBeChecked();
	await expect(checkbox).toBeFocused();
	expect(saved).toBeUndefined();
	await expect(field("Dettagli collaudo")).toBeDisabled();
	await field("Obbligo collaudo").check();
	await expect(field("Dettagli collaudo")).toHaveValue("");
	for (const name of ["Ragione sociale", "Nominativo proprietario", "Nominativo cessionario", "Nominativo broker"]) {
		const picker = page.getByRole("combobox", { name, exact: true });
		await picker.fill("alp");
		await expect(page.getByRole("option", { name: "Alpi · A2" })).toBeVisible();
		await picker.press("ArrowDown");
		await picker.press("ArrowDown");
		await picker.press("Enter");
		await expect(picker).toHaveValue("Alpi");
		await expect(picker).toHaveAttribute("aria-expanded", "false");
		await picker.click();
		await expect(page.getByRole("option", { name: /Alpi · A2/, selected: true })).toBeVisible();
		await expect(page.getByRole("option", { name: /Beta · B/ })).toBeVisible();
		if (name === "Ragione sociale") {
			await page.getByRole("listbox").evaluate((el) => { el.parentElement!.scrollTop = 5000; });
			await expect(page.getByRole("option", { name: /Zeta · Z/ })).toHaveCount(1);
		}
		await picker.press("Escape");
	}
	await expect(field("Sede di consegna")).toHaveValue("");
	await expect(field("Indirizzo")).toHaveValue("");
	await field("Indirizzo").fill("Via Manuale, Milano");
	await nation.fill("ITALY");
	await nation.press("Enter");
	await field("Sede di consegna").fill("principale");
	await field("Sede di consegna").press("Enter");
	await expect(field("Indirizzo")).toHaveValue("Via Test, Roma");
	await expect(field("Indirizzo")).not.toBeEditable();
	await field("Sede di consegna").click();
	await page.getByRole("option", { name: "Inserimento manuale" }).click();
	await expect(field("Indirizzo")).toBeEditable();
	await expect(field("Indirizzo")).toHaveValue("Via Manuale, Milano");
	await expect(nation).toHaveValue("ITALY (IT)");
	await expect(field("Telefono")).toHaveValue("123");
	await expect(field("Email")).toHaveValue("test@example.org");
	await field("Sede di consegna").fill("paris");
	await field("Sede di consegna").press("Enter");
	await expect(field("Indirizzo")).toHaveValue("Rue Test, Paris");
	await expect(field("Codice nazione")).toHaveCount(0);
	await expect(nation).toHaveCount(0);
	await expect(field("Nazione")).not.toBeEditable();
	await expect(field("Nazione")).toHaveValue("Francia (FR)");
	await expect(field("Referente (POC)")).toHaveValue("Anna");
	await expect(field("Telefono")).toHaveValue("456");
	await expect(field("Paese telefono")).toHaveValue("FR +33");
	await expect(field("Telefono")).toHaveAttribute("aria-invalid", "true");
	await page.keyboard.press("Control+s");
	await expect(field("Telefono")).toBeFocused();
	await field("Telefono").fill("");
	await field("Email").fill("anna@");
	await page.keyboard.press("Control+s");
	await expect(field("Email")).toBeFocused();
	await field("Email").fill("");
	await field("Referente (POC)").fill("123");
	await page.keyboard.press("Control+s");
	await expect(field("Referente (POC)")).toBeFocused();
	expect(saved).toBeUndefined();
	await field("Referente (POC)").fill("Anna D’Angelo");
	await field("Paese telefono").fill("italia");
	await field("Paese telefono").press("Enter");
	await field("Telefono").fill("3331234567");
	await expect(field("Telefono")).toHaveValue("333 123 4567");
	await expect(field("Telefono")).toHaveAttribute("aria-invalid", "false");
	const title = page.locator("form header h1");
	await field("Data apertura").fill("2025-03-01");
	await expect(title).toHaveText("RDS2025RM8 Bozza");
	await field("Sito").fill("orin");
	await field("Sito").press("Enter");
	await field("Data apertura").fill("2026-03-01");
	await expect(title).toHaveText("RDS2026TO1 Bozza");
	await expect(title.locator("select")).toHaveCount(0);
	await field("Sito").fill("oma");
	await field("Sito").press("Enter");
	await field("Commessa").fill("CAMBI");
	await field("Commessa").press("Enter");
	await expect(field("Commessa")).toHaveValue("A · Ricambi motore Torino");
	await expect(field("CIG")).toHaveValue("C1");
	await expect(field("CUP")).toHaveValue("U1");
	await expect(field("Programma")).toHaveValue("P");
	await field("CdC").fill("CDC");
	await field("CdC").press("Enter");
	await expect(field("CdC")).toHaveValue("CDC · Logistica");
	for (const name of ["Commessa", "CIG", "CUP"]) await expect(field(name)).toHaveValue("");
	await field("Commessa").fill("motore");
	await field("Commessa").press("ArrowDown");
	await field("Commessa").press("ArrowDown");
	await field("Commessa").press("Enter");
	await expect(field("Commessa")).toHaveValue("B · Progetto motore Roma");
	for (const name of ["CdC", "CIG", "CUP"]) await expect(field(name)).toHaveValue("");
	await field("Commessa").click();
	await expect(page.getByRole("option", { name: /Progetto motore/, selected: true })).toBeVisible();
	await expect(page.getByRole("option", { name: /Ricambi motore/ })).toBeVisible();
	await field("CUP").fill("3");
	await field("CUP").press("Enter");
	await expect(field("CIG")).toHaveValue("C3");
	await field("Programma").fill("Q2");
	await expect(page.getByRole("option", { name: /XQ23/ })).toBeVisible();
	await field("Programma").press("Escape");
	await expect(field("Programma")).toHaveValue("P");
	await field("Programma").fill("ternat CITTA");
	await field("Programma").press("Enter");
	await expect(field("Programma")).toHaveValue("XQ23 · Programma Alternativo città");
	await page.getByRole("tab", { name: "Approvazione (0)" }).click();
	await page.getByRole("button", { name: "Aggiungi approvatore" }).click();
	const approver = page.getByRole("dialog", { name: "Aggiungi approvatore" });
	await approver.getByLabel("Ruolo").selectOption("urs");
	await approver.getByRole("checkbox", { name: "Torino" }).check();
	await approver.getByRole("button", { name: "Aggiungi" }).click();
	await page.getByRole("tab", { name: "Dati principali" }).click();
	await page.getByText("Aggiungi merce").click();
	await save.click();
	await expect(field("Codice materiale")).toBeFocused();
	expect(saved).toBeUndefined();
	await selectDraftMaterial(page, "SAP42");
	await expect(field("Codice materiale")).not.toHaveAttribute("aria-invalid", "true");
	await expect(field("Tipologia materiale")).not.toHaveAttribute("aria-invalid", "true");
	await expect(field("Valore unitario").locator("..")).toContainText("USD");
	await field("Dangerous").fill("si");
	await field("Dangerous").press("Enter");
	await expect(field("Dangerous")).toHaveValue("Sì");
	await expect(field("CIG")).toHaveValue("C3");
	await expect(field("CUP")).toHaveValue("U3");
	await expect(field("Programma")).toHaveValue("XQ23 · Programma Alternativo città");
	await field("Commessa").fill("A");
	const accounting = page.getByRole("dialog", { name: "Dati contabili diversi dalla testata" });
	await page.keyboard.press("Control+s");
	await expect(accounting).toContainText("Riga merce interessata · 1");
	await accounting.getByRole("button", { name: "Annulla" }).click();
	await expect(field("CUP")).toHaveValue("U1");
	expect(saved).toBeUndefined();
	await save.click();
	await accounting.getByRole("button", { name: "Salva comunque" }).click();
	await page.waitForURL("**/rds/test");
	await expect(save).toBeHidden();
	await page.reload();
	expect(saved).toMatchObject({
		approvers: [{ role: "urs", sites: ["torino"] }],
		siteId: "roma",
		recipientAddressId: "address:2"
	});
	expect(saved).toMatchObject({ incoterms: "FCA", incotermsName: "Franco Vettore", porto: "Porto Assegnato" });
	await expect(field("Incoterms")).toHaveValue("FCA · Franco Vettore");
	expect(saved).toMatchObject({ currency: "USD", currencyName: "Dollaro statunitense" });
	await expect(field("Valuta")).toHaveValue("USD · Dollaro statunitense");
	await expect(field("Porto")).toHaveValue("Porto Assegnato");
	await expect(title).toHaveText("RDS2026RM1 Bozza");
	await expect(page.locator("legend").first()).toHaveText("Pratica");
	await expect(field("Data apertura")).toHaveValue("2026-03-01");
	await expect(field("CIG")).toHaveValue("C3");
	await expect(field("Causale")).toHaveValue("C/TO CALIBRAZIONE");
	await expect(field("Ragione sociale")).toHaveValue("Alpi");
	await expect(field("Sede di consegna")).toHaveValue(/Rue Test, Paris/);
	await expect(field("Indirizzo")).not.toBeEditable();
	expect(saved).toMatchObject({ country: "Francia", countryCode: "FR", phone: "+393331234567" });
	expect(saved).not.toHaveProperty("phoneCountry");
	await expect(field("Paese telefono")).toHaveValue("IT +39");
	await expect(field("Telefono")).toHaveValue("333 123 4567");
	await expect(field("Indirizzo")).toHaveValue("Rue Test, Paris");
	await field("Sede di consegna").fill("principale");
	await field("Sede di consegna").press("Enter");
	await expect(field("Referente (POC)")).toHaveValue("");
	await expect(nation).toHaveCount(0);
	await expect(field("Nazione")).toHaveValue("Italia (IT)");
	await field("Ragione sociale").click();
	await page.getByRole("option", { name: /Beta · B/ }).click();
	await expect(field("Sede di consegna")).toHaveValue("");
	await expect(field("Indirizzo")).toBeEditable();
	await expect(nation).toBeVisible();
	await field("Sede di consegna").fill("Torino");
	await field("Sede di consegna").press("Enter");
	await expect(field("Sede di consegna")).toHaveValue(/Via Prova, Torino/);
	await expect(field("Indirizzo")).not.toBeEditable();
	await expect(field("Indirizzo")).toHaveValue("Via Prova, Torino");
	await expect(nation).toHaveCount(0);
	await expect(field("Email")).toHaveValue("");
	await expect(field("Telefono")).toHaveValue("");
	await field("Ragione sociale").fill("alp");
	await page.getByRole("option", { name: /Alpina · A1/ }).click();
	await expect(field("Sede di consegna")).toBeDisabled();
	await expect(field("Sede di consegna")).toHaveValue("");
	await nation.fill("taly");
	await field("Nazione").press("Enter");
	await expect(field("Nazione")).toHaveValue("ITALY (IT)");
	await field("Telefono").fill("+33123456789");
	await expect(field("Paese telefono")).toHaveValue("FR +33");
	await expect(field("Telefono")).toHaveValue("01 23 45 67 89");
	await expect(field("Nominativo broker")).toHaveValue("Alpi");
	await expect(field("Programma")).toHaveValue("XQ23 · Programma Alternativo città");
	await expect(page.getByLabel(/^Descrizione (commessa|programma|CdC)$/)).toHaveCount(0);
	await page.getByText("Merce (1)", { exact: true }).click();
	await page.getByRole("button", { name: "SAP42" }).click();
	await expect(field("Commessa")).toHaveValue("A · Ricambi motore Torino");
	await expect(page.getByLabel(/^Descrizione (commessa|programma|CdC) 1$/)).toHaveCount(0);
	await expect(field("CUP")).toHaveValue("U1");

	await field("Descrizione materiale").fill("Ricambio aggiornato");
	await back.click();
	await page.getByRole("button", { name: "Salva ed esci" }).click();
	await accounting.getByRole("button", { name: "Uniforma alla testata e salva" }).click();
	await page.waitForURL("**/rds");
	expect(saved).toMatchObject({
		version: 2,
		lines: [{ project: "B", program: "XQ23", cig: "C3", cup: "U3", costCenter: "" }],
	});
	await page.goto(origin + "/rds/test");
	await page.getByRole("tab", { name: /Merce/ }).click();
	await page.getByRole("button", { name: "SAP42" }).click();
	await expect(field("Descrizione materiale")).toHaveValue("Ricambio aggiornato");
	await expect(field("CUP")).toHaveValue("U3");
	await expect(save).toBeHidden();
	await back.click();
	await page.waitForURL("**/rds");
	await page.goto(origin + "/rds/nuova");
	await field("Ragione sociale").fill("Da scartare");
	await back.click();
	await page.getByRole("button", { name: "Esci senza salvare" }).click();
	await page.waitForURL("**/rds");
	expect(saved).toMatchObject({ version: 2 });
});
