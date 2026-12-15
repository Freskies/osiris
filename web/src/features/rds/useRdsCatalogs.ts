import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { dataProvider } from "../../dataProvider";
import type { Catalogs, Unit } from "./types";

type Snapshot = {
	version: string;
	accounting: string;
	parties: string;
	sites: string;
	catalogs?: Catalogs | null;
	units?: Unit[] | null;
};

export function useRdsCatalogs (username: string, enabled: boolean) {
	const client = useQueryClient();
	const key = ["rds", "catalogs", username];
	const result = useQuery({
		queryKey: key,
		enabled,
		retry: false,
		refetchInterval: 30000,
		queryFn: async () => {
			const cached = client.getQueryData<Snapshot>(key);
			const { data } = await dataProvider.custom!<Snapshot>({
				url: "/api/rds/catalogs",
				method: "get",
				query: cached ? { version: cached.version } : {},
			});
			// A matching version omits both lists, but other sources may have changed.
			return cached && data.version === cached.version ? { ...cached, ...data } : data;
		},
	});

	const previous = useRef<Snapshot | undefined>(undefined);
	useEffect(() => {
		const next = result.data;
		if (!next) return;
		const prior = previous.current;
		previous.current = next;
		if (!prior) return;
		const invalidate = (name: string) => void client.invalidateQueries({ queryKey: ["rds", name] });
		if (prior.accounting !== next.accounting) invalidate("accounting");
		if (prior.sites !== next.sites) invalidate("directory");
		if (prior.parties !== next.parties) {
			invalidate("parties");
			invalidate("recipient");
		}
	}, [client, result.data]);

	return result;
}
