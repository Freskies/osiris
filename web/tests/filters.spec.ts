import { expect, test } from "@playwright/test";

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
		await page.getByLabel("Codice materiale " + i).fill("DEMO" + i);
		await page.getByLabel("Quantità " + i, { exact: true }).fill(i + ",25");
		await button("Torna alla lista").click();
	}
	await button("Quantità").click();
	await panel.getByLabel("Minimo").fill("2,25");
	await panel.getByLabel("Massimo").fill("2.25");
	await panel.getByLabel("Massimo").press("Enter");
	await expect(rows).toHaveCount(1);
	await expect(panel).toBeVisible();
	await button("Materiale").click();
	await expect(panel.locator("label span")).toHaveText(["DEMO2"]);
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
	await expect(page.getByLabel("Quantità 2", { exact: true })).toHaveValue("2,25");
});

test("La lista filtra prima della paginazione e torna alla prima pagina", async ({ page }) => {
	const base = process.env.FILTER_TEST_URL;
	test.skip(!base, "Richiede il frontend di prova");
	const items = Array.from({ length: 8 }, (_, index) => ({
		id: String(index),
		number: "R-" + index,
		self: "/rds/" + index,
		siteId: "A",
		status: "Bozza",
		materials: 1,
		requester: index === 7 ? "Anna" : "Luca",
	}));
	await page.route("**/api/**", (route) =>
		route.fulfill({
			json: new URL(route.request().url()).pathname === "/api/session"
				? { authenticated: true, username: "admin", expiresAt: Date.now() / 1000 + 600 }
				: { sites: [{ id: "A", name: "Roma" }], items },
		}),
	);
	await page.goto(base + "/rds");
	const rows = page.locator("tbody tr");
	await expect(rows).toHaveCount(6);
	await page.getByRole("button", { name: "Pagina successiva" }).click();
	await expect(rows).toHaveCount(2);
	await page.getByRole("button", { name: "Richiedente", exact: true }).click();
	await page.getByRole("button", { name: "Solo Luca" }).click();
	await expect(rows).toHaveCount(6);
	await expect(page.getByRole("button", { name: "Pagina precedente" })).toBeDisabled();
	await page.getByRole("button", { name: "Solo Anna" }).click();
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText("R-7");
});
