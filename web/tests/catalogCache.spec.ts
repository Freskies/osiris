import { expect, test } from "@playwright/test";

test("I menu RDS controllano la versione e aggiornano le opzioni senza perdere la bozza", async ({ page }) => {
	const origin = process.env.DRAFT_TEST_URL ?? process.env.SMOKE_URL ?? "http://127.0.0.1:8080";
	await page.clock.install();
	const checks: (string | null)[] = [];
	let version = "1";
	let directoryReads = 0;
	let record: Record<string, unknown> = {};
	await page.route("**/api/**", (route) => {
		const request = route.request();
		const url = new URL(request.url());
		switch (url.pathname) {
			case "/api/session":
				return route.fulfill({
					json: {
						authenticated: true,
						username: "test",
						expiresAt: Date.now() / 1000 + 600
					}
				});
			case "/api/rds/catalogs": {
				const known = url.searchParams.get("version");
				checks.push(known);
				const versions = { version, accounting: "1", parties: "1", sites: "1" };
				if (known === version) return route.fulfill({ json: versions });
				return route.fulfill({
					json: {
						...versions,
						catalogs: {
							causes: [{ code: "V", name: "C/TO VENDITA" }],
							kinds: [{ code: "K", name: "Tipo " + version }],
						},
						units: [],
					},
				});
			}
			case "/api/rds":
				if (request.method() === "GET") {
					directoryReads++;
					return route.fulfill({ json: { sites: [{ id: "roma", name: "Roma", canCreate: true }], deskCount: 0 } });
				}
				record = {
					...request.postDataJSON(),
					id: "test",
					number: "RDS2026TEST1",
					self: "/rds/test",
					actions: ["edit"],
					version: 1
				};
				return route.fulfill({ json: record });
			case "/api/rds/test":
				return route.fulfill({ json: record });
			default:
				return route.fulfill({ json: { items: [] } });
		}
	});
	await page.goto(origin + "/rds/nuova");
	const site = page.getByLabel("Sito", { exact: true });
	const reason = page.getByLabel("Causale", { exact: true });
	const kind = page.getByLabel("Tipologia", { exact: true });
	await site.fill("Roma");
	await site.press("Enter");
	await reason.fill("vendita");
	await reason.press("Enter");
	await page.keyboard.press("Control+s");
	await page.waitForURL("**/rds/test");
	await expect(page.locator("form header h1")).toContainText("RDS2026TEST1");
	await expect.poll(() => directoryReads).toBeGreaterThan(1);
	expect(checks).toEqual([null]);
	const opening = page.getByLabel("Data apertura", { exact: true });
	await opening.fill("2026-03-15");
	await expect(opening).toHaveValue("2026-03-15");
	await page.clock.fastForward(31000);
	await expect.poll(() => checks).toEqual([null, "1"]);
	await expect(opening).toHaveValue("2026-03-15");
	await kind.fill("Tipo");
	await expect(page.getByRole("option", { name: "Tipo 1" })).toBeVisible();
	version = "2";
	await page.clock.fastForward(31000);
	await expect(page.getByRole("option", { name: "Tipo 2" })).toBeVisible();
	await expect(opening).toHaveValue("2026-03-15");
	await expect(reason).toHaveValue("C/TO VENDITA");
	await page.clock.fastForward(31000);
	await expect.poll(() => checks).toEqual([null, "1", "1", "2"]);
});
