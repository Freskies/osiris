import { expect, test } from "@playwright/test";

test("RDS opening date, project codes and program override survive save", async ({ page }) => {
	await page.route((url) => url.pathname === "/api/session", (route) =>
		route.fulfill({ json: { authenticated: true, username: "test", expiresAt: Date.now() / 1000 + 600 } }),
	);
	let saved: unknown;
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
					{ id: "torino", name: "Torino", canCreate: true, code: "TO", nextByYear: {} }], items: [], units: []
			}
		});
	});
	await page.route((url) => url.pathname === "/api/rds/test", (route) => route.fulfill({ json: saved }));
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
	await page.keyboard.press("Control+s");
	await expect(field("Sito")).toBeFocused();
	await field("Sito").selectOption("roma");
	await expect(field("Completamento (%)")).toHaveCount(0);
	await page.getByRole("group", {
		name: "Pratica",
		exact: true
	}).locator(":scope > div").getByLabel("Causale").fill("Reso");
	await expect(field("Divisione")).toHaveCount(0);
	await expect(field("Altro")).toHaveCount(0);
	await expect(field("Indirizzo")).toHaveAttribute("type", "text");
	await expect(field("Dettagli collaudo")).toHaveAttribute("placeholder", "Dettagli collaudo");
	await expect(field("Richiedente")).toHaveCSS("background-color", "rgb(226, 229, 234)");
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
	expect(await layout()).toMatchObject({ fullWidth: true, centered: true, gap: 14 });
	const desktop = page.viewportSize()!;
	await page.setViewportSize({ width: 390, height: 844 });
	expect(await layout()).toMatchObject({ fullWidth: true, stacked: true });
	await page.setViewportSize(desktop);
	await expect(field("Dettagli collaudo")).toBeDisabled();
	await field("Obbligo collaudo").check();
	await field("Dettagli collaudo").fill("Test");
	await field("Obbligo collaudo").uncheck();
	await expect(field("Dettagli collaudo")).toBeDisabled();
	await field("Obbligo collaudo").check();
	await expect(field("Dettagli collaudo")).toHaveValue("Test");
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
	await expect(field("Indirizzo")).toHaveValue("Via Test, Roma");
	await expect(field("Telefono")).toHaveValue("123");
	await expect(field("Email")).toHaveValue("test@example.org");
	await field("Sede di consegna").selectOption("address:2");
	await expect(field("Indirizzo")).toHaveValue("Rue Test, Paris");
	await expect(field("Codice nazione")).toHaveValue("FR");
	await expect(field("Nazione")).toHaveValue("Francia");
	await expect(field("Referente (POC)")).toHaveValue("Anna");
	await expect(field("Telefono")).toHaveValue("456");
	await field("Telefono").fill("789");
	const title = page.locator("form header h1");
	await field("Data apertura").fill("2025-03-01");
	await expect(title).toHaveText("RDS2025RM8 Bozza");
	await page.locator('[name="siteId"]').selectOption("torino");
	await field("Data apertura").fill("2026-03-01");
	await expect(title).toHaveText("RDS2026TO1 Bozza");
	await expect(title.locator("select")).toHaveCount(0);
	await page.locator('[name="siteId"]').selectOption("roma");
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
	await field("CUP").selectOption("U3");
	await expect(field("CIG")).toHaveValue("C3");
	await field("Programma").fill("Q2");
	await expect(page.getByRole("option", { name: /XQ23/ })).toBeVisible();
	await field("Programma").press("Escape");
	await expect(field("Programma")).toHaveValue("P");
	await field("Programma").fill("ternat CITTA");
	await field("Programma").press("Enter");
	await expect(field("Programma")).toHaveValue("XQ23 · Programma Alternativo città");
	await page.getByText("Aggiungi merce").click();
	await field("Commessa 1").fill("A");
	await page.keyboard.press("Control+s");
	await page.waitForURL("**/rds/test");
	await page.reload();
	await expect(title).toHaveText("RDS2026RM1 Bozza");
	await expect(page.locator("legend").first()).toHaveText("Pratica");
	await expect(field("Data apertura")).toHaveValue("2026-03-01");
	await expect(field("CIG")).toHaveValue("C3");
	await expect(field("Causale")).toHaveValue("Reso");
	await expect(field("Ragione sociale")).toHaveValue("Alpi");
	await expect(field("Sede di consegna")).toHaveValue("address:2");
	await expect(field("Telefono")).toHaveValue("789");
	await expect(field("Indirizzo")).toHaveValue("Rue Test, Paris");
	await field("Sede di consegna").selectOption("main");
	await expect(field("Referente (POC)")).toHaveValue("");
	await expect(field("Nazione")).toHaveValue("Italia");
	await field("Ragione sociale").click();
	await page.getByRole("option", { name: /Beta · B/ }).click();
	await expect(field("Sede di consegna")).toHaveCount(0);
	await expect(field("Indirizzo")).toHaveValue("Via Prova, Torino");
	await expect(field("Email")).toHaveValue("");
	await expect(field("Telefono")).toHaveValue("");
	await expect(field("Nominativo broker")).toHaveValue("Alpi");
	await expect(field("Programma")).toHaveValue("XQ23 · Programma Alternativo città");
	await expect(page.getByLabel(/^Descrizione (commessa|programma|CdC)$/)).toHaveCount(0);
	await page.getByText("Merce (1)", { exact: true }).click();
	await page.getByRole("button", { name: "Materiale 1" }).click();
	await expect(field("Commessa 1")).toHaveValue("A · Ricambi motore Torino");
	await expect(page.getByLabel(/^Descrizione (commessa|programma|CdC) 1$/)).toHaveCount(0);
	await expect(field("CUP 1")).toHaveValue("U1");
});
