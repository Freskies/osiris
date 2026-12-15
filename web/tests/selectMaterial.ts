import type { Page } from "@playwright/test";

export async function selectMaterial (page: Page, code: string, unit = "NR") {
	await page.route("**/api/rds/materials?*", (route) =>
		route.fulfill({ json: { items: [{ code, unit, description: "Ricambio" }] } }), { times: 1 });
	await page.getByLabel("Codice materiale", { exact: true }).fill(code);
	await page.getByRole("option", { name: code + " · Ricambio" }).click();
}

export async function selectDraftMaterial (page: Page, code: string, unit = "NR") {
	await selectMaterial(page, code, unit);
	const type = page.getByLabel("Tipologia materiale", { exact: true });
	await type.press("ArrowDown");
	await type.press("Enter");
}
