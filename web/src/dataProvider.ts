import simpleRest from "@refinedev/simple-rest";
import type { DataProvider } from "@refinedev/core";

const rest = simpleRest("/api");

export const dataProvider: DataProvider = {
	...rest,
	async custom (request) {
		const signal = request.meta?.signal;
		const csv = request.meta?.responseType === "csv";
		if (!signal && !csv) return rest.custom!(request);
		// Simple REST does not pass through AbortSignal or the binary response type.
		const url = new URL(request.url, window.location.origin);
		for (const [key, value] of Object.entries(request.query ?? {})) {
			url.searchParams.set(key, String(value));
		}
		const response = await fetch(url, {
			method: request.method,
			signal,
			headers: request.payload ? { "Content-Type": "application/json" } : undefined,
			body: JSON.stringify(request.payload),
		});
		if (!response.ok) throw new Error("Richiesta non riuscita (" + response.status + ")");
		if (csv && !response.headers.get("content-type")?.startsWith("text/csv")) throw new Error("CSV non valido");
		return { data: csv ? await response.blob() : await response.json() };
	},
};
