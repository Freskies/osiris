import { useEffect, useState } from "react";
import { useCustom } from "@refinedev/core";
import { CatalogPicker } from "../../shared/catalog/CatalogPicker";

type Material = { code: string; description: string; unit: string | null };

type Props = {
	name: string;
	invalid: boolean;
	label: string;
	value: string;
	onSelect: (material?: Material) => void;
};

export function MaterialPicker (props: Props) {
	const [term, setTerm] = useState("");
	const [q, setQuery] = useState("");
	useEffect(() => {
		const timer = setTimeout(() => setQuery(term), 180);
		return () => clearTimeout(timer);
	}, [term]);
	const ready = !!term && term === q;
	const { query } = useCustom<{ items: Material[] }>({
		url: "/api/rds/materials",
		method: "get",
		config: { query: { q } },
		queryOptions: { enabled: ready, retry: false, staleTime: 30000 },
	});
	const entries = ready ? query.data?.data.items ?? [] : [];
	const message = !term ? "Digita un codice o una descrizione"
		: !ready || query.isLoading ? "Ricerca in corso…"
			: query.isError ? "Catalogo SAP non disponibile" : undefined;
	return (
		<CatalogPicker
			{...props}
			onSearch={setTerm}
			emptyMessage={message}
			entries={entries}
			onSelect={(code) => props.onSelect(entries.find((item) => item.code === code))}
		/>
	);
}
