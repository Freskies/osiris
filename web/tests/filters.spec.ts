import { selectMaterial } from "./selectMaterial";
import { expect, test, type Route } from "@playwright/test";
import type { Filter } from "../src/shared/list/useColumnFilters";

function rdsQuery (route: Route, rows: { requester: string; materials: number; delivery?: string; status: string }[]) {
	const params = new URL(route.request().url()).searchParams;
	const filters: Record<string, Filter> = route.request().postDataJSON();
	const matches = rows.filter((row) => {
		if (!row.requester.includes(params.get("q") ?? "")) return false;
		if (Array.isArray(filters.requester) && !filters.requester.includes(row.requester)) return false;
		const { materials, delivery } = filters;
		if (materials && "kind" in materials && (
			(materials.min && row.materials < Number(materials.min.replace(",", "."))) ||
			(materials.max && row.materials > Number(materials.max.replace(",", ".")))
		)) return false;
		return !delivery || !("kind" in delivery) || (row.delivery &&
			(!delivery.min || row.delivery >= delivery.min) && (!delivery.max || row.delivery <= delivery.max));
	});
	const field = params.get("distinct");
	if (field) return route.fulfill({ json: { options: matches.map((row) => field === "status" ? row.status : row.requester) } });
	const offset = Number(params.get("offset"));
	return route.fulfill({ json: { items: matches.slice(offset, offset + 25), total: matches.length } });
}

test("Filtri per valori, numeri e date", async ({ page }) => {
	const base = process.env.FILTER_TEST_URL;
	test.skip(!base, "Richiede il frontend di prova");
	const items = [1, 2, 3, 4].map((n) => ({
		id: String(n),
		number: "R0" + n,
		requester: ["", "Anna", "Andrea", "Ada", "Anna"][n],
		materials: n,
		status: "Bozza",
		siteId: "A",
		self: "/rds/" + n,
		delivery: n === 4 ? "" : "2026-12-0" + n,
	}));
	await page.route("**/api/**", (route) => {
		const url = new URL(route.request().url());
		if (url.pathname === "/api/session")
			return route.fulfill({
				json: {
					authenticated: true,
					username: "admin",
					isAdmin: true,
					expiresAt: Date.now() / 1000 + 600,
				},
			});
		if (url.pathname === "/api/rds/query") return rdsQuery(route, items);
		if (url.searchParams.get("distinct") === "code")
			return route.fulfill({
				json: { options: Array.from({ length: 150 }, (_, n) => String(n).padStart(3, "0")) },
			});
		return route.fulfill({ json: { sites: [{ id: "A", name: "Roma", canCreate: true }], items, total: 4 } });
	});
	const button = (name: string) => page.getByRole("button", { name, exact: true });
	const panel = page.locator(":popover-open");
	const rows = page.locator("tbody tr");
	const geometry = () =>
		page.locator("thead th").evaluateAll((headers) =>
			headers.map((header) => {
				const { x, width } = header.getBoundingClientRect();
				return [x, width];
			}),
		);
	await page.goto(base + "/rds");
	await expect(rows).toHaveCount(4);
	const original = await geometry();
	await button("Richiedente").click();
	await expect(panel.getByRole("checkbox", { checked: true })).toHaveCount(3);
	await expect(button("Applica")).toHaveCount(0);
	await expect(panel.locator("label span")).toHaveText(["Ada", "Andrea", "Anna"]);
	await panel.getByText("Ada", { exact: true }).click();
	await expect(rows).toHaveCount(3);
	await expect(panel.getByRole("checkbox", { name: "Ada" })).not.toBeChecked();
	await button("Deseleziona tutto").click();
	await expect(rows).toHaveCount(0);
	await expect(page.locator("h1")).toHaveText("Richieste di Spedizione (0)");
	expect(await geometry()).toEqual(original);
	await button("Stato").click();
	await expect(panel.getByRole("checkbox")).toHaveCount(0);
	await button("Richiedente").click();
	await panel.getByRole("textbox").fill("an");
	await button("Solo risultati").click();
	await expect(panel.locator(":checked")).toHaveCount(2);
	await expect(rows).toHaveCount(3);
	await button("Righe").click();
	await panel.getByLabel("Minimo").fill("1,5");
	await panel.getByLabel("Massimo").fill("1");
	await expect(panel.getByRole("alert")).toBeVisible();
	await panel.getByLabel("Massimo").fill("4");
	await expect(rows).toHaveCount(2);
	await button("Consegna").click();
	const start = panel.getByLabel("Data inizio");
	await start.fill("2026-11-15");
	await start.press("Tab");
	await expect(panel.getByLabel("Data fine")).toBeFocused();
	await page.keyboard.press("Shift+Tab");
	await expect(start).toBeFocused();
	await page.keyboard.press("ArrowUp");
	await expect(start).not.toHaveValue("2026-11-15");
	await start.fill("");
	await panel.getByLabel("Data fine").fill("2026-12-02");
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText("R02");
	expect(await geometry()).toEqual(original);
	await button("Richiedente").click();
	await expect(panel.locator("label span")).toHaveText(["Andrea"]);
	await button("Consegna").click();
	await expect(panel).toBeVisible();
	await panel.getByLabel("Data inizio").fill("2026-12-03");
	await expect(panel.getByRole("alert")).toBeVisible();
	await button("Rimuovi filtro").click();
	await expect(rows).toHaveCount(2);
	await button("Richiedente").click();
	await expect(panel.locator(":checked")).toHaveCount(2);
	await button("Solo Anna").click();
	await expect(rows).toHaveCount(1);
	await button("Richiedente").click();
	await expect(panel).toHaveCount(0);
	await button("Richiedente").click();
	await expect(panel.locator(":checked")).toHaveCount(1);
	await button("Rimuovi filtro").click();
	await expect(rows).toHaveCount(3);
	await page.locator("h1").click();
	await expect(panel).toHaveCount(0);
	await page.goto(base + "/admin/tabelle");
	await page.setViewportSize({ width: 390, height: 844 });
	await button("Codice").click();
	const catalogGeometry = await geometry();
	await expect(panel.getByRole("checkbox")).toHaveCount(100);
	const list = panel.locator("label").filter({ hasText: "001" }).locator("../..");
	await expect.poll(() => list.evaluate((el) => el.clientHeight)).toBe(170);
	await list.evaluate((el) => {
		el.scrollTop = el.scrollHeight;
	});
	await expect(panel.getByRole("checkbox")).toHaveCount(150);
	await list.evaluate((el) => {
		el.scrollTop = 0;
	});
	await button("Solo 001").click();
	await panel.getByRole("textbox").fill("149");
	const pending = page.waitForRequest(
		(req) => req.url().includes("/query?") && req.postDataJSON().code.length === 2,
	);
	await panel.getByText("149", { exact: true }).click();
	const box = await panel.boundingBox();
	expect(box!.x).toBeGreaterThanOrEqual(0);
	expect(box!.x + box!.width).toBeLessThanOrEqual(390);
	await expect(panel).toBeVisible();
	expect((await pending).postDataJSON()).toEqual({ code: ["001", "149"] });
	expect(await geometry()).toEqual(catalogGeometry);
	await page.setViewportSize({ width: 1400, height: 900 });
	await page.goto(base + "/rds/nuova");
	await page.getByLabel("Sito", { exact: true }).fill("A");
	await page.getByLabel("Sito", { exact: true }).press("Enter");
	for (const i of [1, 2]) {
		await button("Aggiungi merce").click();
		await selectMaterial(page, "DEMO" + i);
		await page.getByLabel("Quantità", { exact: true }).fill(i + ",25");
		await button("Torna alla lista").click();
	}
	await button("Quantità").click();
	await panel.getByLabel("Minimo").fill("2,25");
	await panel.getByLabel("Massimo").fill("2.25");
	await panel.getByLabel("Massimo").press("Enter");
	await expect(rows).toHaveCount(1);
	await expect(panel).toBeVisible();
	await button("Materiale").click();
	await expect(panel.locator("label span")).toHaveText(["DEMO2 Ricambio"]);
	await button("Materiale").click();
	const materials = page.getByRole("tab", { name: "Merce (2)" });
	await materials.focus();
	await page.keyboard.press("Home");
	await expect(materials).toHaveAttribute("aria-selected", "true");
	await page.keyboard.press("Enter");
	await expect(page.getByRole("tab", { name: "Dati principali" })).toHaveAttribute("aria-selected", "true");
	await materials.click();
	await expect(rows).toHaveCount(1);
	await button("DEMO2").click();
	await expect(page.getByLabel("Quantità", { exact: true })).toHaveValue("2,25");
});

test("La lista RDS carica a blocchi e filtra anche le richieste non caricate", async ({ page }) => {
	const base = process.env.FILTER_TEST_URL;
	test.skip(!base, "Richiede il frontend di prova");
	const items = Array.from({ length: 51 }, (_, index) => ({
		id: String(index),
		number: "R-" + index,
		self: "/rds/" + index,
		siteId: "A",
		status: "Bozza",
		materials: 1,
		requester: index === 50 ? "Anna" : "Luca",
	}));
	await page.route("**/api/**", (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path === "/api/rds/query") return rdsQuery(route, items);
		return route.fulfill({
			json: path === "/api/session"
				? { authenticated: true, username: "admin", expiresAt: Date.now() / 1000 + 600 }
				: { sites: [{ id: "A", name: "Roma" }], deskCount: 0 },
		});
	});
	await page.goto(base + "/rds");
	const rows = page.locator("tbody tr");
	await expect(rows).toHaveCount(25);
	await expect(page.locator("h1")).toHaveText("Richieste di Spedizione (51)");
	await rows.last().scrollIntoViewIfNeeded();
	await expect(rows).toHaveCount(50);
	await expect(page.getByRole("button", { name: /Pagina successiva|Pagina precedente/ })).toHaveCount(0);
	await page.getByRole("button", { name: "Richiedente", exact: true }).click();
	await page.getByRole("button", { name: "Solo Luca" }).click();
	await expect(rows).toHaveCount(25);
	await page.getByRole("button", { name: "Solo Anna" }).click();
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText("R-50");
	await expect(page.locator("h1")).toHaveText("Richieste di Spedizione (1)");
});

test("Lo scorrimento aggiunge i risultati e consente di riprovare dopo un errore", async ({ page }) => {
	const base = process.env.FILTER_TEST_URL;
	test.skip(!base, "Richiede il frontend di prova");
	const offsets: number[] = [];
	const records = Array.from({ length: 53 }, (_, i) => ({ code: String(i), name: "Ditta " + i }));
	await page.route("**/api/**", (route) => {
		const url = new URL(route.request().url());
		if (url.pathname === "/api/session")
			return route.fulfill({
				json: { authenticated: true, username: "admin", isAdmin: true, expiresAt: Date.now() / 1000 + 600 },
			});
		if (url.pathname !== "/api/tables/parties") return route.fulfill({ json: { sites: [], items: [] } });
		const offset = Number(url.searchParams.get("offset"));
		offsets.push(offset);
		if (offsets.length === 2) return route.fulfill({ status: 503 });
		const items = records.filter((row) => row.name.includes(url.searchParams.get("q") ?? ""));
		return route.fulfill({ json: { items: items.slice(offset, offset + 25), total: items.length } });
	});
	await page.setViewportSize({ width: 1280, height: 600 });
	await page.goto(base + "/admin/tabelle");
	const rows = page.locator("tbody tr");
	await expect(rows).toHaveCount(25);
	await rows.last().scrollIntoViewIfNeeded();
	const retry = page.getByRole("button", { name: /Riprova/ });
	await expect(retry).toBeVisible();
	await expect(rows).toHaveCount(25);
	await retry.click();
	await expect(rows).toHaveCount(50);
	await rows.last().scrollIntoViewIfNeeded();
	await expect(rows).toHaveCount(53);
	await expect(rows.first()).toContainText("Ditta 0");
	await expect(rows.last()).toContainText("Ditta 52");
	await page.getByLabel("Cerca nei dati").fill("Ditta 51");
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText("Ditta 51");
	expect(offsets).toEqual([0, 25, 25, 50, 0]);
});

test("La Scrivania usa solo le attività assegnate dal server", async ({ page }) => {
	const base = process.env.FILTER_TEST_URL;
	test.skip(!base, "Richiede il frontend di prova");
	const paths: string[] = [];
	await page.route("**/api/**", (route) => {
		const path = new URL(route.request().url()).pathname;
		paths.push(path);
		if (path === "/api/session")
			return route.fulfill({ json: { authenticated: true, username: "admin", expiresAt: Date.now() / 1000 + 600 } });
		if (path === "/api/desk")
			return route.fulfill({
				json: {
					items: [
						{ id: "1", number: "R-1", self: "/rds/1", siteId: "A", materials: 1, status: "Bozza" },
					]
				}
			});
		if (path === "/api/approvals") return route.fulfill({ json: { items: [] } });
		return route.fulfill({ json: { sites: [{ id: "A", name: "Roma", responsible: true }], deskCount: 1 } });
	});
	await page.goto(base + "/");
	await expect(page.locator("tbody tr")).toContainText("R-1");
	await expect(page.getByRole("link", { name: /Scrivania/ })).toContainText("1");
	expect(paths).not.toContain("/api/rds/query");
});

test("Opzioni a cursore, esclusione singola e ricerca remota", async ({ page }) => {
	const base = process.env.FILTER_TEST_URL;
	test.skip(!base, "Richiede il frontend di prova");
	const options = Array.from({ length: 250 }, (_, i) => "MAT" + String(i).padStart(3, "0"));
	const queries: string[] = [];
	const filters: unknown[] = [];
	await page.route("**/api/**", route => {
		const req = route.request();
		const { pathname, searchParams: p } = new URL(req.url());
		if (pathname === "/api/session") return route.fulfill({
			json: {
				authenticated: true,
				username: "admin",
				isAdmin: true,
				expiresAt: Date.now() / 1000 + 600
			}
		});
		if (!pathname.startsWith("/api/tables/materials")) return route.fulfill({ json: { sites: [], items: [] } });
		if (p.has("distinct")) {
			const values = options.filter(v => v > (p.get("optionAfter") ?? "") && v.includes(p.get("optionQuery") ?? ""));
			return route.fulfill({ json: { options: values.slice(0, 100), hasMore: values.length > 100 } });
		}
		if (req.method() === "POST") filters.push(req.postDataJSON());
		queries.push(p.get("q") ?? "");
		return route.fulfill({ json: { items: [{ code: "MAT000", name: "Valve" }], total: 1, nextCursor: null } });
	});
	await page.goto(base + "/admin/tabelle?tabella=materials");
	await page.getByRole("button", { name: "Codice", exact: true }).click();
	const panel = page.locator(":popover-open");
	const boxes = panel.getByRole("checkbox");
	await expect(boxes).toHaveCount(100);
	await panel.getByText("MAT000", { exact: true }).click();
	await expect.poll(() => filters.at(-1)).toEqual({ code: { contains: "", exclude: ["MAT000"], include: [] } });
	await panel.getByText("MAT099", { exact: true }).scrollIntoViewIfNeeded();
	await expect(boxes).toHaveCount(200);
	await panel.getByRole("textbox").fill("MAT1");
	await panel.getByRole("button", { name: "Solo risultati" }).click();
	await expect.poll(() => filters.at(-1)).toEqual({ code: { contains: "MAT1", exclude: [], include: [] } });
	await page.keyboard.press("Escape");
	const field = page.getByLabel("Cerca nei dati");
	await field.pressSequentially("Valve");
	await expect.poll(() => queries.at(-1)).toBe("Valve");
	expect(queries.filter(Boolean)).toEqual(["Valve"]);
});

test("La lista lunga conserva il focus e ripristina i blocchi scorrendo indietro", async ({ page }) => {
	const base = process.env.FILTER_TEST_URL;
	test.skip(!base, "Richiede il frontend di prova");
	const total = process.env.LONG_LIST_TEST ? 10000 : 350;
	if (total === 10000) test.setTimeout(180000);
	const cursors: string[] = [];
	await page.route("**/api/**", route => {
		const { pathname, searchParams: p } = new URL(route.request().url());
		if (pathname === "/api/session") return route.fulfill({
			json: {
				authenticated: true,
				username: "admin",
				isAdmin: true,
				expiresAt: Date.now() / 1000 + 600
			}
		});
		if (pathname !== "/api/tables/parties") return route.fulfill({ json: { sites: [], items: [] } });
		const after = p.get("after") ?? "";
		cursors.push(after);
		const start = Number(after);
		const items = Array.from({ length: 25 }, (_, i) => ({
			code: String(start + i + 1),
			name: "Ditta " + (start + i + 1)
		}));
		return route.fulfill({
			json: {
				items,
				total: after ? null : total,
				nextCursor: start + 25 < total ? String(start + 25) : null
			}
		});
	});
	await page.setViewportSize({ width: 1280, height: 600 });
	await page.goto(base + "/admin/tabelle");
	const edit = (n: number) => page.getByRole("button", { name: "Modifica " + n, exact: true });
	await edit(1).focus();
	for (let n = 25; n <= total; n += 25) await edit(n).scrollIntoViewIfNeeded();
	await expect(edit(1)).toBeFocused();
	await expect(edit(101)).toHaveCount(0);
	await edit(total).focus();
	await expect(edit(1)).toHaveCount(0);
	expect(await page.locator("tbody tr").count()).toBeLessThan(150 + total / 50);
	await page.locator("thead").scrollIntoViewIfNeeded();
	await expect(edit(1)).toBeVisible();
	expect(cursors).toEqual(Array.from({ length: total / 25 }, (_, i) => i ? String(i * 25) : ""));
});
