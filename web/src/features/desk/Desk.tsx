import desk from "./Desk.module.css";
import { ListView, type Column } from "../../shared/list/ListView";
import { useColumnFilters } from "../../shared/list/useColumnFilters";
import { useState } from "react";
import { Link } from "react-router";
import { CalendarDays, ChevronLeft, ChevronRight, FileText, Plus } from "lucide-react";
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

const filters = ["Le mie bozze", "Materiali", "Consegne oggi", "Da completare"];

export function Desk ({
								 directory: { sites },
								 locked,
								 user,
								 list,
							 }: {
	directory: Directory;
	locked: boolean;
	user: string;
	list: boolean;
}) {
	const today = new Date();
	const [day, select] = useState(today);
	const [search, find] = useState("");
	const [filter, choose] = useState(0);
	const listFilters = useColumnFilters();
	const url = (offset: number, distinct = "") =>
		"/api/rds/query?" + new URLSearchParams({ q: search, offset: String(offset), distinct });
	const { data, rows, remote, retry } = useListPages(
		["rds", list ? "list" : "desk", user, list ? search : "", list ? listFilters.values : null],
		async (offset) => {
			if (!list) {
				const { data } = await dataProvider.custom!<{ items: Row[] }>({ url: "/api/desk", method: "get" });
				return { items: data.items, total: data.items.length };
			}
			return (await dataProvider.custom!<{ items: Row[]; total: number }>({
				url: url(offset),
				method: "post",
				payload: listFilters.values,
			})).data;
		},
		!locked && sites.length > 0,
	);
	const mine = list ? [] : rows;
	const groups = [
		mine,
		mine.filter((row) => row.materials),
		mine.filter((row) => row.delivery === dayKey(today)),
		mine.filter((row) => !row.recipient || !row.materials || !row.delivery),
	];
	const agenda = mine.filter((row) => row.delivery === dayKey(day));
	const site = (row: Row) => sites.find((site) => site.id === row.siteId)?.name;
	const candidates = list ? rows : groups[filter];
	const fields: Column<Row>[] = [
		{
			key: "number",
			label: "Pratica",
			width: list ? 235 : 230,
			rowHeader: true,
			value: (row) => row.number + " " + (row.recipient || "Destinatario da indicare"),
			render: (row) => (
				<Link className={desk.record} to={row.self}>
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
			render: (row) => <span className={s.badge}>{row.status}</span>,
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
					<h1>{list ? "Richieste di Spedizione" : "Scrivania"}</h1>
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
				{sites.some((site) => site.canCreate) && (
					<Link className={s.primary} to="/rds/nuova">
						<Plus/>
						Nuova RDS
					</Link>
				)}
			</header>
			{!sites.length ? (
				<section className={s.panel}>
					<h2>Le mie attività</h2>
					<p>Nessun sito abilitato per le richieste di spedizione.</p>
				</section>
			) : (
				<>
					{!list && (
						<div className={desk.cards}>
							{filters.map((label, i) => (
								<button
									key={label}
									aria-pressed={i === filter}
									onClick={() => choose(i)}
								>
									<span>{label}</span>
									<strong>
										{i === 1 ? mine.reduce((sum, row) => sum + row.materials, 0) : groups[i].length}
									</strong>
									<em>
										{
											[
												sites.length === 1 ? "1 sito" : sites.length + " siti",
												groups[1].length + " RDS con merce",
												"Data richiesta",
												"Dati mancanti",
											][i]
										}
									</em>
									<i
										style={{
											backgroundPosition: (i % 2 ? "right" : "left") + " " + (i < 2 ? "top" : "bottom"),
										}}
									/>
								</button>
							))}
						</div>
					)}
					<div className={list ? undefined : s.split}>
						<section className={s.box}>
							{list ? (
								<div className={s.search}>
									<input
										type="search"
										aria-label="Cerca richieste"
										placeholder="Cerca pratica, sito, destinatario o richiedente"
										value={search}
										onChange={(e) => find(e.target.value)}
									/>
								</div>
							) : (
								<h2>{filter ? filters[filter] : "Le mie attività"}</h2>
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
										url: url(0, field),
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
											: filter
												? "Nessuna bozza in questa categoria."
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
										<Link key={row.id} to={row.self}>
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
