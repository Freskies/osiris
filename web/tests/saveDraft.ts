import { expect, type Page } from "@playwright/test";

export async function saveDraft (page: Page, version: number, save: () => Promise<void>) {
	const method = version === 1 ? "POST" : "PUT";
	const pending = page.waitForResponse(response =>
		response.request().method() === method && /^\/api\/rds(\/[^/]+)?$/.test(new URL(response.url()).pathname)
	);
	await save();
	const response = await pending;
	expect(response.ok()).toBeTruthy();
	expect(await response.json()).toMatchObject({ version });
	await expect(page.getByText("Richiesta di Spedizione", { exact: true })).toBeVisible();
}
