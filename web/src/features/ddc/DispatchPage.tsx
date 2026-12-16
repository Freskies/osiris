import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useParams, useSearchParams } from "react-router";
import { dataProvider } from "../../dataProvider";
import { Tabs } from "../../shared/tabs/Tabs";
import type { Catalogs, Unit } from "../rds/types";
import { DispatchList, useDispatchList } from "./DispatchList";
import { DispatchEditor, type Dispatch } from "./DispatchEditor";

export type PageProps = {
	user: string;
	fresh: boolean;
	locked: boolean;
	catalogs: Catalogs;
	units: Unit[];
	refresh: () => void;
};

export function DispatchPage (props: PageProps) {
	const { id } = useParams();
	const { state } = useLocation();
	const [params, change] = useSearchParams();
	const [initial, setInitial] = useState<Dispatch>();
	const list = useDispatchList(props.user, false, !id && !props.locked);
	const url = "/api/ddc/" + (props.fresh ? "new/" : "") + id;
	const detail = useQuery({
		queryKey: ["ddc", props.user, url],
		enabled: !!id && !props.locked,
		refetchOnMount: "always",
		retry: false,
		queryFn: async () => (await dataProvider.custom!<Dispatch>({ url, method: "get" })).data,
	});
	useEffect(() => { if (detail.data && !detail.isFetching && !detail.isError) setInitial(detail.data); }, [detail.data, detail.isFetching, detail.isError]);
	if (id) {
		if (detail.isError && [403, 404].includes((detail.error as {
			statusCode?: number
		}).statusCode ?? 0) && !props.fresh) return <p role="alert">Accesso alla DDC non consentito.</p>;
		if (initial) return <DispatchEditor {...props} initial={initial} url={url}/>;
		if (detail.isError) return <p role="alert">Pratica non disponibile o senza colli liberi.
			<button onClick={() => void detail.refetch()}>Riprova</button></p>;
		return <p>Caricamento…</p>;
	}
	const queue = params.get("vista") === "rds";
	const available = (list.data ?? []).filter(row => row.status === "Da spedire");
	const documents = (list.data ?? []).filter(row => row.status !== "Da spedire");
	return <>
		<header><h1>Uscita Merce</h1></header>
		<Tabs label="Uscita Merce" active={queue ? "rds" : "ddc"} items={[
			{ id: "ddc", label: "DDC", count: documents.length }, {
				id: "rds",
				label: "RDS consolidate",
				count: available.length
			}
		]} onChange={id => change(id === "rds" ? { vista: "rds" } : {}, { replace: true, state })}>
			{list.isError ? <button onClick={() => void list.refetch()}>Caricamento non riuscito. Riprova</button> :
				list.isPending ? <p>Caricamento…</p> :
					<DispatchList key={String(queue)} rows={queue ? available : documents} queue={queue}/>}
		</Tabs>
	</>;
}
