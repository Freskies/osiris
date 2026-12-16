import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { dataProvider } from "../../dataProvider";
import { ListView } from "../../shared/list/ListView";
import app from "../../App.module.css";

export type DispatchRow = {
	id: string;
	self: string;
	source: string;
	number: string;
	site: string;
	recipient: string;
	count: number;
	status: string;
	creator?: string;
};

export function useDispatchList (user: string, desk: boolean, enabled: boolean) {
	return useQuery({
		queryKey: ["ddc", user, desk],
		enabled,
		refetchInterval: 30000,
		refetchOnMount: "always",
		retry: false,
		queryFn: async () => (await dataProvider.custom!<DispatchRow[]>({
			url: "/api/ddc", method: "get", query: { desk }
		})).data,
	});
}

export function DispatchList ({ rows, queue, desk = false }: { rows: DispatchRow[]; queue: boolean; desk?: boolean }) {
	const label = queue ? "Uscite merce da fare" : desk ? "Le mie DDC in bozza" : "Documenti di consegna";
	return <section className={app.box}>
		<h2>{label}</h2>
		<ListView label={label} rows={rows} rowKey={row => row.id} openRow unit={queue ? "RDS" : "DDC"}
		          empty={<p className={app.empty}>Nessun risultato.</p>}
		          columns={[
			          {
				          key: "number",
				          label: queue ? "RDS consolidata" : "DDC",
				          width: 200,
				          rowHeader: true,
				          value: row => row.number,
				          render: row => <Link to={row.self} state={{ from: desk ? "/" : "/ddc" }}>{row.number}{queue &&
					          <em>Crea DDC</em>}</Link>
			          },
			          { key: "site", label: "Sito", width: 125, value: row => row.site },
			          { key: "recipient", label: "Destinatario", width: 215, value: row => row.recipient },
			          {
				          key: "count",
				          label: queue ? "Colli liberi" : "Colli",
				          kind: "number",
				          width: 115,
				          value: row => row.count
			          },
			          ...queue ? [] : [
				          { key: "source", label: "RDS", width: 185, value: (row: DispatchRow) => row.source },
				          { key: "creator", label: "Compilatore", width: 135, value: (row: DispatchRow) => row.creator },
				          {
					          key: "status", label: "Stato", width: 125, value: (row: DispatchRow) => row.status,
					          render: (row: DispatchRow) => <span className={app.badge}
					                                              data-status={row.status}>{row.status}</span>
				          },
			          ]
		          ]}/>
	</section>;
}
