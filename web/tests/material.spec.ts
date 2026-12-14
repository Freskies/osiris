import { expect, test } from "@playwright/test";

const catalog = [{ code: "NR", label: "Numero" }, { code: "kg", label: "Chilogrammi" }];
for (const [scenario, units] of Object.entries({ missing: undefined, null: null, empty: [], available: catalog })) {
	test(`add and reopen material when the unit catalog is ${scenario}`, async ({ page }) => {
		const errors: Error[] = [];
		page.on("pageerror", (error) => errors.push(error));
		await page.route((url) => url.pathname === "/api/session", (route) =>
			route.fulfill({ json: { authenticated: true, username: "test", expiresAt: Date.now() / 1000 + 600 } }),
		);
		let saved: unknown;
		await page.route((url) => url.pathname === "/api/rds", async (route) => {
			if (route.request().method() === "POST") {
				saved = { ...route.request().postDataJSON(), id: "test", self: "/rds/test", actions: ["edit"], version: 1 };
				return route.fulfill({ json: saved });
			}
			return route.fulfill({ json: { sites: [{ id: "roma", name: "Roma", canCreate: true }], items: [], units } });
		});
		await page.route((url) => url.pathname === "/api/rds/test", (route) => route.fulfill({ json: saved }));
		const origin = process.env.DRAFT_TEST_URL ?? process.env.SMOKE_URL ?? "http://127.0.0.1:8080";
		await page.goto(origin + "/rds/nuova");
		await page.getByLabel("Sito", { exact: true }).selectOption("roma");
		await page.getByText("Aggiungi merce").click();
		expect(errors).toEqual([]);
		const unit = page.getByLabel("UM 1", { exact: true });
		await expect(unit).toHaveValue("NR");
		if (units?.length) await unit.selectOption("kg");
		else await expect(unit.locator("option")).toHaveText(["NR"]);
		const quantity = page.getByLabel("Quantità 1", { exact: true });
		await quantity.fill("3,25");
		await page.keyboard.press("Control+s");
		await page.waitForURL("**/rds/test");
		await page.reload();
		await page.getByText("Merce (1)", { exact: true }).click();
		await page.getByRole("button", { name: "Materiale 1" }).click();
		await expect(quantity).toHaveValue("3,25");
		await expect(unit).toHaveValue(units?.length ? "kg" : "NR");
		expect(errors).toEqual([]);
	});
}
