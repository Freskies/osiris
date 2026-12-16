import { useCustom } from "@refinedev/core";
import { ClipboardCheck, RefreshCw, X } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { dataProvider } from "../../dataProvider";
import { ListView } from "../../shared/list/ListView";
import app from "../../App.module.css";
import s from "./Approvals.module.css";
import { FormProvider, useForm } from "react-hook-form";
import { PracticeForm } from "../../shared/practice/PracticeForm";
import { Shipment } from "./Shipment";
import type { Catalogs, Site, Unit } from "./types";
import { DraftContext, type RecordData, values } from "./DraftFields";

type Request = Pick<RecordData, "id" | "number" | "version" | "requester" | "recipient"> & {
	position: number | null;
	status: string;
	canSign: boolean;
	site: string;
	role: string | null;
	decision: "approve" | "reject" | null;
};

export function useApprovals (user: string, enabled: boolean, filter: "mia" | "scrivania" | undefined) {
	const { query } = useCustom<{ items: Request[] }>({
		url: "/api/approvals",
		config: filter ? { query: { firma: filter } } : undefined,
		method: "get",
		queryOptions: { queryKey: ["approvals", user, filter], enabled, retry: false, refetchInterval: 30000 },
	});
	return query;
}

export function Approvals ({ locked, user, refresh }: { locked: boolean; user: string; refresh: () => void }) {
	const [params] = useSearchParams();
	const mine = params.get("firma") === "mia";
	const query = useApprovals(user, !locked, mine ? "mia" : undefined);
	return <ApprovalPanel query={query} mine={mine} locked={locked} refresh={refresh}/>;
}

export function ApprovalPanel ({ query, mine, locked, refresh, embedded = false }: {
	query: ReturnType<typeof useApprovals>;
	mine: boolean;
	locked: boolean;
	refresh: () => void;
	embedded?: boolean;
}) {
	const [opened, select] = useState<Request>();
	const [busy, setBusy] = useState(false);
	const [message, notify] = useState("");
	const [reason, change] = useState("");
	const [rejecting, reject] = useState<Request>();
	const rows = (query.data?.data.items ?? []).filter((row) => !mine || row.canSign);
	const title = mine ? "In attesa della tua firma" : "Tutte le approvazioni";

	function actions (row: Request) {
		if (!row.canSign || row.status !== "In Firma") return null;
		return <div className={s.decisions}>
			<button type="button" className={app.primary} disabled={busy || locked || row.decision === "approve"}
			        onClick={() => void decide(row)}>Approva
			</button>
			<button type="button" className={app.outline} disabled={busy || locked || row.decision === "reject"}
			        onClick={() => {
				        change("");
				        reject(row);
			        }}>Rifiuta
			</button>
		</div>;
	}

	async function decide (row: Request) {
		if (busy || locked || !row.canSign) return;
		setBusy(true);
		try {
			await dataProvider.custom!({
				url: "/api/approvals/" + row.id,
				method: "post",
				payload: {
					version: row.version,
					position: row.position,
					decision: rejecting ? "reject" : "approve",
					reason: rejecting ? reason.trim() : "",
				},
			});
			notify(rejecting ? "Rifiuto registrato." : "Firma registrata.");
		} catch (error) {
			notify((error as Error).message || "Firma non registrata. Riapri la richiesta.");
		} finally {
			reject(undefined);
			select(undefined);
			refresh();
			await query.refetch();
			setBusy(false);
		}
	}

	return <>
		{!embedded && <header>
			<h1>Approvazioni</h1>
			<button className={app.outline} disabled={query.isFetching || busy} onClick={() => void query.refetch()}>
				<RefreshCw/> Aggiorna
			</button>
		</header>}
		{message && <p role="status">{message}</p>}
		<section className={app.box}>
			<div className={s.listHeading}>
				<h2>{title}</h2>
				{!embedded && <Link className={app.outline} to={mine ? "/approvazioni" : "?firma=mia"}>
					{mine ? "Tutte le approvazioni" : "In attesa della tua firma"}
				</Link>}
			</div>
			{query.isError ? <div role="alert" className={s.failure}>
				{query.error?.statusCode === 404 ? "Servizio approvazioni non disponibile." : "Caricamento non riuscito."}
				<button className={app.outline} onClick={() => void query.refetch()}>Riprova</button>
			</div> : query.isPending ? <p className={app.empty} role="status">Caricamento…</p> :
				!rows.length ? <div className={app.empty}>
						<ClipboardCheck aria-hidden="true"/>
						<h3>{mine ? "Nessuna richiesta da firmare" : "Nessuna approvazione"}</h3>
					</div> :
					<ListView openRow={(row) => select(row)} key={title} label={title} rows={rows}
					          rowKey={(row) => row.id + "-" + row.position}
					          columns={[
						          {
							          key: "number", label: "RDS", width: 180, rowHeader: true, value: (row) => row.number,
							          render: (row) => <button className={s.open} aria-haspopup="dialog"
							                                   onClick={() => select(row)}>{row.number}</button>
						          },
						          { key: "site", label: "Sito", width: 120, value: (row) => row.site },
						          { key: "requester", label: "Richiedente", width: 150, value: (row) => row.requester },
						          { key: "recipient", label: "Destinatario", width: 190, value: (row) => row.recipient },
						          {
							          key: "status", label: "Stato", width: 130, value: (row) => row.status,
							          render: (row) => <span className={app.badge} data-status={row.status}>{row.status}</span>
						          },
						          {
							          key: "role", label: "Firma", width: 150, value: (row) =>
								          row.decision === "approve" ? "Approvata da te" :
									          row.decision === "reject" ? "Rifiutata da te" :
										          row.canSign ? row.role || "Personale" : "Sola lettura"
						          },
					          ]}/>}
		</section>
		{opened && <Modal title={opened.number} className={s.review} close={() => select(undefined)}>
			<div className={s.scroll}>
				<button className={app.outline + " " + s.close} aria-label="Chiudi" onClick={() => select(undefined)}>
					<X aria-hidden="true"/>
				</button>
				<Review row={opened} actions={actions(opened)}/>
			</div>
		</Modal>}
		{rejecting && <Modal title="Rifiuta RDS" className={s.dialog} close={() => reject(undefined)}>
			<h2>Rifiuta {rejecting.number}</h2>
			<label>Motivo del rifiuto<input value={reason} onChange={(e) => change(e.target.value)}/></label>
			<div className={s.toolbar}>
				<button disabled={busy} onClick={() => reject(undefined)}>Annulla</button>
				<button className={app.primary} disabled={busy || locked || !reason.trim()}
				        onClick={() => void decide(rejecting)}>Conferma rifiuto
				</button>
			</div>
		</Modal>}
	</>;
}

function Modal ({ title, className, close, children }: {
	title: string;
	className: string;
	close: () => void;
	children: ReactNode;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useLayoutEffect(() => {
		const dialog = ref.current!;
		dialog.showModal();
		return () => dialog.close();
	}, []);
	return <dialog ref={ref} className={className} aria-label={title} onCancel={close}
	               onClick={(event) => {
		               if (event.target !== event.currentTarget) return;
		               const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
		               const { clientX, clientY } = event;
		               if (clientX < left || clientX >= right || clientY < top || clientY >= bottom) close();
	               }}>
		{children}
	</dialog>;
}

type Detail = { record: RecordData; site: Site; catalogs: Catalogs; units: Unit[] };

function Review ({ row, actions }: { row: Request; actions: ReactNode }) {
	const { query } = useCustom<Detail>({
		url: "/api/approvals/" + row.id,
		method: "get",
		queryOptions: { retry: false, gcTime: 0 },
	});
	if (query.isError) return <div className={s.failure} role="alert">
		{query.error?.statusCode === 404 ? "RDS non disponibile. Aggiorna la lista o riprova." : "Impossibile caricare la RDS."}
		<button className={app.outline} disabled={query.isFetching} onClick={() => void query.refetch()}>Riprova</button>
	</div>;
	if (!query.data) return <p role="status">Caricamento…</p>;
	const detail = query.data.data;
	if (detail.record.version !== row.version) return <p role="alert">RDS aggiornata. Aggiorna la lista e riaprila.</p>;
	return <ReadOnlyShipment detail={detail} actions={actions}/>;
}

function ReadOnlyShipment ({ detail, actions }: { detail: Detail; actions: ReactNode }) {
	const { record, site, catalogs, units } = detail;
	const methods = useForm({ defaultValues: values(record) });
	return <FormProvider {...methods}>
		<DraftContext.Provider value={{ catalogs, units }}>
			<PracticeForm title={record.number} status={record.status} subtitle="Richiesta di Spedizione"
			              editable={false} busy={false} onSave={() => {}} actions={actions}
			              alerts={Object.entries(record.decisions ?? {}).map(([position, decision]) =>
				              decision.reason && <p key={position}>Rifiutata da {decision.signer} · {decision.reason}</p>)}>
				<Shipment record={record} sites={[site]} allowed={[site]} user={record.requester}
				          fresh={false} editable={false} busy={false} onHeaderChange={() => {}}/>
			</PracticeForm>
		</DraftContext.Provider>
	</FormProvider>;
}
