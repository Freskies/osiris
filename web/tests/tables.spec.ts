import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { saveDraft } from "./saveDraft";

test("Modifica nominativo con rotella e conferma di chiusura", async ({ page }) => {
	const base = process.env.FILTER_TEST_URL;
	test.skip(!base, "Richiede il frontend di prova");
	const writes: unknown[] = [];
	await page.route("**/api/**", (route) => {
		const request = route.request();
		if (new URL(request.url()).pathname === "/api/session") {
			return route.fulfill({
				json: { authenticated: true, username: "admin", isAdmin: true, expiresAt: Date.now() / 1000 + 600 },
			});
		}
		if (request.method() === "PUT") writes.push(request.postDataJSON());
		const items = [{ code: "TEST", name: "Prova", city: "Torino" }];
		return route.fulfill({ json: { sites: [], items, total: 1 } });
	});
	await page.setViewportSize({ width: 1280, height: 480 });
	await page.goto(base + "/admin/tabelle?tabella=parties");
	const edit = page.getByRole("button", { name: "Modifica TEST" });
	const dialog = page.getByRole("dialog", { name: /Modifica · Nominativi/ });
	const confirm = page.getByRole("dialog", { name: "Modifiche non salvate" });
	const city = dialog.getByLabel("Città");
	const outside = () => page.mouse.click(10, 10);
	await edit.click();
	await expect(dialog).toBeVisible();
	const position = await page.evaluate(() => window.scrollY);
	await page.mouse.move(640, 240);
	await page.mouse.wheel(0, 1200);
	await expect.poll(() => dialog.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
	await page.mouse.wheel(0, 1200);
	await page.mouse.move(10, 10);
	await page.mouse.wheel(0, 1200);
	await expect(page.locator("html")).toHaveCSS("overflow", "hidden");
	expect(await page.evaluate(() => window.scrollY)).toBe(position);
	await outside();
	await expect(dialog).toBeHidden();
	await edit.click();
	await city.fill("Milano");
	await outside();
	await expect(confirm).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(confirm).toBeHidden();
	await expect(city).toHaveValue("Milano");
	await page.keyboard.press("Escape");
	await confirm.getByText("Annulla modifiche").click();
	await expect(dialog).toBeHidden();
	expect(writes).toHaveLength(0);
	await edit.click();
	await expect(city).toHaveValue("Torino");
	await city.fill("Roma");
	const name = dialog.getByLabel("Ragione sociale", { exact: true });
	await name.fill("");
	await outside();
	await confirm.getByRole("button", { name: "Salva" }).click();
	await expect(name).toBeFocused();
	await expect(city).toHaveValue("Roma");
	await name.fill("Prova");
	await outside();
	await confirm.getByRole("button", { name: "Salva" }).click();
	await expect(dialog).toBeHidden();
	expect(writes).toEqual([expect.objectContaining({ code: "TEST", city: "Roma" })]);
});

test("Il menu Tabelle conserva posizione e ricerca quando cambia la lista", async ({ page }) => {
	const base = process.env.FILTER_TEST_URL;
	test.skip(!base, "Richiede il frontend di prova");
	await page.route("**/api/**", (route) => {
		const path = new URL(route.request().url()).pathname;
		const json = path === "/api/session"
			? { authenticated: true, username: "admin", isAdmin: true, expiresAt: Date.now() / 1000 + 600 }
			: { sites: [], items: [], total: 0 };
		return route.fulfill({ json });
	});
	await page.setViewportSize({ width: 1280, height: 600 });
	await page.goto(base + "/admin/tabelle");
	const search = page.getByRole("searchbox", { name: "Cerca tabella" });
	const group = page.getByRole("group", { name: "Elenco tabelle" });
	await expect(group.getByRole("button")).toHaveCount(21);
	const icons = await group.locator("button > svg:first-child").evaluateAll((nodes) => nodes.map((node) => node.innerHTML));
	expect(new Set(icons).size).toBe(icons.length);
	for (const name of ["Materiali SAP", "Tipologie materiale", "Tipi imballo", "Licenze", "Note Export Controlled"]) {
		await group.getByRole("button", { name, exact: true }).click();
		await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
	}
	await expect(group.getByRole("button", { name: /Vettori|Ubicazioni|Intrastat/ })).toHaveCount(0);
	await search.fill("t");
	const heading = page.getByRole("heading", { name: "Tabelle di base" });
	const headingBox = await heading.boundingBox();
	const searchBox = await search.boundingBox();
	const menu = group;
	const scroll = await menu.evaluate((element) => {
		element.scrollTop = element.scrollHeight;
		return element.scrollTop;
	});
	expect(scroll).toBeGreaterThan(0);
	await expect(page.getByRole("button", { name: "Valute", exact: true })).toBeInViewport();
	expect(await heading.boundingBox()).toEqual(headingBox);
	expect(await search.boundingBox()).toEqual(searchBox);
	for (const name of ["Valute", "Unità di misura"]) {
		const button = page.getByRole("button", { name, exact: true });
		await button.click();
		await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
		await expect(button).toBeFocused();
		await expect(search).toHaveValue("t");
		expect(await menu.evaluate((element) => element.scrollTop)).toBe(scroll);
	}
	await page.goBack();
	await expect(page.getByRole("heading", { name: "Valute" })).toBeVisible();
	expect(await menu.evaluate((element) => element.scrollTop)).toBe(scroll);
});

test("Ricerca per registro e tabella da tastiera", async ({ page }) => {
	const base = process.env.FILTER_TEST_URL;
	test.skip(!base, "Richiede il frontend di prova");
	let saved: unknown;
	await page.route("**/api/**", (route) => {
		const request = route.request();
		if (new URL(request.url()).pathname === "/api/session") {
			return route.fulfill({
				json: { authenticated: true, username: "admin", isAdmin: true, expiresAt: Date.now() / 1000 + 600 },
			});
		}
		if (request.method() === "POST") saved = request.postDataJSON();
		return route.fulfill({ json: { sites: [], items: [], total: 0 } });
	});
	await page.goto(base + "/admin/tabelle?tabella=intrastat");
	await page.getByRole("button", { name: "Nuova tipologia" }).click();
	const dialog = page.getByRole("dialog");
	await dialog.getByLabel("Codice").fill("TEST");
	await dialog.getByLabel("Descrizione").fill("Prova");
	const registry = dialog.getByLabel("Registro", { exact: true });
	await registry.fill("arico");
	await registry.press("ArrowDown");
	await registry.press("ArrowDown");
	await registry.press("Enter");
	await expect(registry).toHaveValue("Scarico");
	await registry.fill("ness");
	await registry.press("Escape");
	await dialog.getByRole("button", { name: "Salva" }).click();
	await expect(dialog).toHaveCount(0);
	expect(saved).toMatchObject({ registry: "Scarico" });
	await page.setViewportSize({ width: 390, height: 844 });
	const catalog = page.getByLabel("Tabella di base", { exact: true });
	await catalog.fill("aesi");
	await catalog.press("Enter");
	await expect(page.getByRole("heading", { name: "Paesi" })).toBeVisible();
});

test("Admin gestisce i nominativi e distingue le tipologie Intrastat", async ({ page }) => {
	test.skip(!process.env.TABLES_TEST_URL, "Richiede un database di prova dedicato");
	await page.goto(process.env.TABLES_TEST_URL + "/admin/tabelle?tabella=intrastat");
	await page.getByLabel("Nome utente").fill("admin");
	await page.getByLabel("Password", { exact: true }).fill(process.env.SMOKE_PASSWORD ?? "admin");
	await page.getByRole("button", { name: "Accedi" }).click();
	const nav = page.getByRole("navigation", { name: "Principale" });
	await expect(nav.getByRole("link", { name: "Tabelle" })).toHaveAttribute("aria-current", "page");
	await expect(nav.getByRole("button", { name: "Giacenze" })).toBeDisabled();
	await expect(page.getByRole("heading", { name: "Tipologie Intrastat" })).toBeVisible();
	await page.getByRole("tab", { name: /^Import/ }).click();
	await expect(page.getByText(/tipologie di importazione/)).toBeVisible();
	await page.getByRole("button", { name: "Nominativi" }).click();
	await page.getByRole("button", { name: "Nuovo nominativo" }).click();
	const code = "DEMO-" + Date.now();
	const dialog = page.getByRole("dialog");
	await dialog.getByLabel("Codice", { exact: true }).fill(code);
	await dialog.getByLabel("Ragione sociale", { exact: true }).fill("Officina prova");
	await dialog.getByLabel("Città").fill("Torino");
	await dialog.getByRole("button", { name: "Salva" }).click();
	await expect(dialog).toHaveCount(0);
	await page.getByLabel("Cerca nei dati").fill(code);
	await page.getByRole("button", { name: "Modifica " + code }).click();
	await dialog.getByLabel("Città").fill("Milano");
	await dialog.getByRole("button", { name: "Salva" }).click();
	await expect(dialog).toHaveCount(0);
	await page.reload();
	await page.getByRole("button", { name: "Codice", exact: true }).click();
	const popup = page.locator(":popover-open");
	await popup.getByRole("textbox").fill(code);
	await popup.getByRole("button", { name: "Solo " + code }).click();
	await page.getByRole("button", { name: "Codice", exact: true }).click();
	await expect(page.getByRole("button", { name: "Modifica " + code })).toBeVisible();
	await page.getByRole("button", { name: "Città", exact: true }).click();
	await expect(popup.locator("label span")).toHaveText(["Milano"]);
	await page.getByRole("button", { name: "Città", exact: true }).click();
	await page.getByLabel("Cerca nei dati").fill(code);
	await expect(page.getByRole("row").filter({ hasText: code }).getByRole("cell", { name: "Milano" })).toBeVisible();
	const event = page.waitForEvent("download");
	const exported = page.waitForRequest(req => req.method() === "POST" && req.url().includes("/api/tables/parties/export?"));
	await page.getByRole("button", { name: "Esporta", exact: true }).click();
	const file = await event;
	expect(file.suggestedFilename()).toMatch(/Nominativi.*\.csv/);
	expect(new URL((await exported).url()).searchParams.get("q")).toBe(code);
	const csv = await readFile(await file.path(), "utf8");
	const lines = csv.split("\r\n");
	expect(lines).toHaveLength(2);
	expect(lines[0]).toContain('"Ragione sociale"');
	expect(lines[1]).toContain('"' + code + '"');
	expect(lines[1]).toContain('"Milano"');
	await page.setViewportSize({ width: 390, height: 844 });
	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await nav.getByRole("link", { name: "Tabelle" }).click();
	await expect(nav).toBeHidden();
	await expect(page).toHaveURL(/\/admin\/tabelle$/);
	await page.getByLabel("Tabella di base", { exact: true }).fill("aesi");
	await page.getByLabel("Tabella di base", { exact: true }).press("Enter");
	await expect(page.getByRole("heading", { name: "Paesi" })).toBeVisible();
});

test("Una tipologia modificata in Admin è disponibile nella nuova RDS", async ({ page }) => {
	const origin = process.env.TABLES_TEST_URL;
	test.skip(!origin || !process.env.DRAFT_TEST_URL, "Richiede Admin e un sito di prova abilitato");
	await page.goto(origin + "/admin/tabelle?tabella=kinds");
	await page.getByLabel("Nome utente").fill("admin");
	await page.getByLabel("Password", { exact: true }).fill(process.env.SMOKE_PASSWORD ?? "admin");
	await page.getByRole("button", { name: "Accedi" }).click();
	const code = "CAT-" + Date.now();
	const name = "Spedizione dimostrativa " + code;
	const dialog = page.getByRole("dialog");
	await page.getByRole("button", { name: "Nuova tipologia spedizione" }).click();
	await dialog.getByLabel("Codice").fill(code);
	await dialog.getByLabel("Descrizione").fill("Prova");
	await dialog.getByRole("button", { name: "Salva" }).click();
	await page.getByLabel("Cerca nei dati").fill(code);
	await page.getByRole("button", { name: "Modifica " + code }).click();
	await dialog.getByLabel("Descrizione").fill(name);
	await dialog.getByRole("button", { name: "Salva" }).click();
	await expect(page.getByText(name, { exact: true })).toBeVisible();
	await page.getByTitle("Richieste di Spedizione").click();
	await page.getByText("Nuova RDS").click();
	const kind = page.getByLabel("Tipologia", { exact: true });
	await kind.fill(code);
	await page.getByRole("option", { name }).click();
	await expect(kind).toHaveValue(name);
	await page.getByLabel("Sito", { exact: true }).press("ArrowDown");
	await page.getByLabel("Sito", { exact: true }).press("Enter");
	await page.getByLabel("Causale", { exact: true }).fill("vendita");
	await page.getByLabel("Causale", { exact: true }).press("Enter");
	await saveDraft(page, 1, () => page.keyboard.press("Control+s"));
	await page.reload();
	await expect(kind).toHaveValue(name);
});
