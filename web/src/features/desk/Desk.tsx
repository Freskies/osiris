import { DispatchList, useDispatchList } from "../ddc/DispatchList";
import { ApprovalPanel, useApprovals } from "../rds/Approvals";
import desk from "./Desk.module.css";
import { SearchField, useListSearch } from "../../shared/SearchField";
import { ListView, type Column } from "../../shared/list/ListView";
import { useColumnFilters } from "../../shared/list/useColumnFilters";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
	CalendarDays,
	ChevronLeft,
	ChevronRight,
	FileText,
	FileX2,
	PackageCheck,
	Truck,
	NotebookPen,
	PenLine,
	Plus
} from "lucide-react";
import s from "../../App.module.css";

import { dataProvider } from "../../dataProvider";
import { useListPages } from "../../shared/list/useListPages";
import type { Directory, Row } from "../rds/types";

const italian = (date: Date, options: Intl.DateTimeFormatOptions) =>
	date.toLocaleDateString("it-IT", options);
const dayKey = (date: Date) => date.toLocaleDateString("sv-SE");

function shift (date: Date, days: number) {
	const result = new Date(date);
	result.setDate(date.getDate() + days);
	return result;
}

export function Desk ({
	                      directory: { sites, approvalCount = 0, dispatchAccess },
	                      locked,
	                      user,
	                      refresh,
	                      list,
							 }: {
	directory: Directory;
	locked: boolean;
	user: string;
	refresh: () => void;
	list: boolean;
}) {
	const today = new Date();
	const [day, select] = useState(today);
	const { query: search, input } = useListSearch();
	const { state } = useLocation();
	const navigate = useNavigate();
	const [category, choose] = useState<string | undefined>(state?.deskCategory);
	const origin = { from: list ? "/rds" : "/" };
	const listFilters = useColumnFilters();
	const url = (offset: number, distinct = "", after?: string) =>
		"/api/rds/query?" + new URLSearchParams({
			q: search,
			offset: String(offset),
			paging: "cursor", ...(after ? { after } : {}),
			distinct
		});
	const approvals = useApprovals(user, !list && !locked, "scrivania");
	const { data, rows, remote, retry, refetch } = useListPages(
		["rds", list ? "list" : "desk", user, list ? search : "", list ? listFilters.values : null],
		async ({ offset, after }, signal) => {
			if (!list) {
				const { data } = await dataProvider.custom!<{ items: Row[] }>({ url: "/api/desk", method: "get" });
				return { items: data.items, total: data.items.length };
			}
			return (await dataProvider.custom!<{ items: Row[]; total: number | null; nextCursor?: string | null }>({
				url: url(offset, "", after), meta: { signal },
				method: "post",
				payload: listFilters.values,
			})).data;
		},
		(row) => row.id,
		!locked && sites.length > 0,
	);
	const responsible = sites.some((site) => site.responsible);
	const pending = approvals.data?.data.items.filter((row) => row.canSign).length ?? approvalCount;
	const dispatch = useDispatchList(user, true, !list && !locked && !!dispatchAccess);
	const outgoing = (dispatchAccess && dispatch.data) || [];
	const isDispatch = (status: string) => status === "Da spedire" || status === "DDC";
	const dispatchRows = (status: string) => outgoing.filter(row => row.status === (status === "DDC" ? "Bozza" : "Da spedire"));
	const groups = [
		{ status: "In Firma", label: "RdS in attesa della tua firma", Icon: PenLine, visible: true },
		{ status: "Bozza", label: "RdS in bozza", Icon: FileText, visible: responsible },
		{ status: "Rifiutata", label: "RdS rifiutate", Icon: FileX2, visible: responsible },
		{
			status: "Autorizzata", label: "RdS da consolidare", Icon: PackageCheck,
			visible: sites.some((site) => site.ursResponsible),
		},
		{ status: "Da spedire", label: "Uscite merce da fare", Icon: Truck, visible: !!dispatchAccess },
		{ status: "DDC", label: "Le mie DDC in bozza", Icon: NotebookPen, visible: !!dispatchAccess },
	].filter((group) => group.visible).map((group) => ({
		...group,
		count: isDispatch(group.status) ? dispatchRows(group.status).length : group.status === "In Firma" ? pending : rows.filter((row) => row.status === group.status).length,
	})).filter((group) => group.count > 0 || group.status === category);
	const current = groups.find((group) => group.status === category) ?? groups[0];
	const deskCategory = current?.status === "In Firma" ? undefined : current?.status;
	useEffect(() => {
		if (!list && deskCategory !== state?.deskCategory) {
			navigate(".", { replace: true, state: { deskCategory } });
		}
	}, [list, deskCategory, state, navigate]);
	const site = (row: Row) => sites.find((site) => site.id === row.siteId)?.name;
	const candidates = list ? rows : rows.filter((row) => row.status === current?.status);
	const agenda = candidates.filter((row) => row.delivery === dayKey(day));
	const fields: Column<Row>[] = [
		{
			key: "number",
			label: "Pratica",
			width: list ? 235 : 230,
			rowHeader: true,
			value: (row) => row.number + " " + (row.recipient || "Destinatario da indicare"),
			render: (row) => (
				<Link className={desk.record} to={row.self} state={origin}>
					<FileText/>
					<span>
						{row.number}
						<em>{row.recipient || "Destinatario da indicare"}</em>
					</span>
				</Link>
			),
		},
		{ key: "site", label: "Sito", width: list ? 135 : 120, value: site },
	];
	if (list)
		fields.push(
			{ key: "requester", label: "Richiedente", width: 145, value: (row) => row.requester },
			{ key: "materials", label: "Righe", width: 90, kind: "number", value: (row) => row.materials },
		);
	fields.push(
		{
			key: "status",
			label: "Stato",
			width: list ? 110 : 105,
			value: (row) => row.status,
			render: (row) => <span className={s.badge} data-status={row.status}>{row.status}</span>,
		},
		{
			key: "delivery",
			label: "Consegna",
			width: 130,
			kind: "date",
			value: (row) => row.delivery,
			render: (row) =>
				row.delivery ? italian(new Date(row.delivery + "T12:00"), { dateStyle: "medium" }) : "—",
		},
	);
	const monday = shift(day, -((day.getDay() + 6) % 7));
	return (
		<>
			<header>
				<div>
					<h1>
						{list ? "Richieste di Spedizione" : "Scrivania"}
						{list && data && ` (${data.total})`}
					</h1>
					<div className={s.subtitle}>
						{list ? (
							"Spedizioni nazionali e internazionali"
						) : (
							<>
								<CalendarDays/>
								<span>{italian(today, { dateStyle: "full" })}</span>
							</>
						)}
					</div>
				</div>
				{list && sites.some((site) => site.canCreate) && (
					<Link className={s.primary} to="/rds/nuova" state={origin}>
						<Plus/>
						Nuova RDS
					</Link>
				)}
			</header>
			{!list && groups.length > 0 && (
				<div className={desk.cards}>
					{groups.map(({ label, status, Icon, count }) => (
						<button key={status} data-status={status} aria-pressed={status === current.status}
						        onFocus={({ currentTarget }) => {
							        if (currentTarget.matches(":focus-visible")) {
								        currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
							        }
						        }}
						        onClick={() => choose(status)}>
							<Icon aria-hidden="true"/>
							<span>{label}</span>
							<strong>{count}</strong>
						</button>
					))}
				</div>
			)}
			{!list && approvals.isError && current?.status !== "In Firma" && (
				<button onClick={() => void approvals.refetch()}>Firme non disponibili. Riprova</button>
			)}
			{!list && dispatchAccess && dispatch.isError &&
				<button onClick={() => void dispatch.refetch()}>Uscite non disponibili. Riprova</button>}
			{!list && current && isDispatch(current.status) ?
				<DispatchList key={current.status} desk queue={current.status === "Da spedire"}
				              rows={dispatchRows(current.status)}/> :
				!list && current?.status === "In Firma" ? (
					<ApprovalPanel embedded mine query={approvals} locked={locked} refresh={() => {
						choose((active) => active ?? "In Firma");
						refresh();
						if (sites.length) void refetch();
					}}/>
				) : !list && !current ? (
					<section className={s.panel}>
						{retry ? <button onClick={retry}>Caricamento non riuscito. Riprova</button> :
							<p role="status">{approvals.isPending || (dispatchAccess && dispatch.isPending) || (sites.length && !data)
								? "Caricamento…" : "Nessuna attività in sospeso."}</p>}
					</section>
				) : !sites.length ? (
					<section className={s.panel}>
						<h2>Le mie attività</h2>
						<p>Nessun sito abilitato per le richieste di spedizione.</p>
					</section>
				) : (
					<>
						<div className={list ? undefined : s.split}>
							<section className={s.box}>
								{list ? (
									<div className={s.search}>
										<SearchField
											label="Cerca richieste"
											clearLabel="Cancella ricerca richieste"
											placeholder="Cerca pratica, sito, destinatario o richiedente"
											{...input}
										/>
									</div>
								) : (
									<h2>{current.label}</h2>
								)}
								<ListView
									label="Richieste di spedizione"
									rows={candidates}
									rowKey={(row) => row.id}
									columns={fields}
									filters={listFilters}
									remote={list ? {
										...remote,
										options: (field, others) => ({
											user, url: url(0, field),
											method: "post",
											config: { payload: others },
										}),
									} : undefined}
									openRow
									unit="richieste"
									empty={retry ? null : !data ? <p>Caricamento…</p> :
										<div className={s.empty}>
											<FileText/>
											<h3>{search || listFilters.active ? "Nessun risultato" : "Nessuna richiesta"}</h3>
											{search || listFilters.active
												? "Prova con un altro termine."
												: !list
													? "Nessuna RdS in questa categoria."
													: "Qui troverai le richieste salvate."}
										</div>
									}
								/>
								{retry && <button onClick={retry}>Caricamento non riuscito. Riprova</button>}
							</section>
							{!list && (
								<section className={s.box}>
									<div className={desk.month}>
										<h2>Agenda</h2>
										<button aria-label="Settimana precedente" onClick={() => select(shift(day, -7))}>
											<ChevronLeft/>
										</button>
										<span>{italian(day, { month: "long", year: "numeric" })}</span>
										<button aria-label="Settimana successiva" onClick={() => select(shift(day, 7))}>
											<ChevronRight/>
										</button>
									</div>
									<div className={desk.week}>
										{Array.from({ length: 7 }, (_, i) => {
											const d = shift(monday, i);
											return (
												<button key={i} aria-pressed={dayKey(d) === dayKey(day)} onClick={() => select(d)}>
													{italian(d, { weekday: "short" })}
													<strong>{d.getDate()}</strong>
												</button>
											);
										})}
									</div>
									<div className={desk.events}>
										<strong>Consegne richieste ({agenda.length})</strong>
										{agenda.map((row) => (
											<Link key={row.id} to={row.self} state={origin}>
												{row.recipient || "RDS"}
												<em>
													{site(row)} · {row.number}
												</em>
											</Link>
										))}
										{!agenda.length && <p>Nessuna consegna per questa data.</p>}
									</div>
									<footer>
										<button onClick={() => select(today)}>
											<CalendarDays/>
											Torna a oggi
										</button>
									</footer>
								</section>
							)}
						</div>
					</>
				)}
		</>
	);
}
