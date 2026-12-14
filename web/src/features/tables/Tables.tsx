import { ListView, type Column } from "../../shared/list/ListView";
import { useColumnFilters } from "../../shared/list/useColumnFilters";
import { Tabs } from "../../shared/tabs/Tabs";
import { useCustom } from "@refinedev/core";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import {
	ArrowRightLeft,
	BookUser,
	ChevronRight,
	CircleCheck,
	Download,
	Globe,
	History as HistoryIcon,
	ListChecks,
	MapPin,
	Package,
	Plus,
	Search,
	ShieldCheck,
	SquarePen,
	Truck,
	Warehouse,
} from "lucide-react";
import { dataProvider } from "../../dataProvider";
import app from "../../App.module.css";
import s from "./Tables.module.css";
import * as React from "react";

const defaultCatalog = ["intrastat", "Tipologie Intrastat", "Nuova tipologia", ArrowRightLeft] as const;
const catalogs = [
	["parties", "Nominativi", "Nuovo nominativo", BookUser],
	["notes", "Note Export Controlled", "Nuova nota", ShieldCheck],
	["countries", "Paesi", "Nuovo paese", Globe],
	["sites", "Siti", "", Warehouse],
	["causes", "Tipi causali", "Nuova causale", ListChecks],
	["packaging", "Tipi di imballo", "Nuovo imballo", Package],
	defaultCatalog,
	["locations", "Ubicazioni", "Nuova ubicazione", MapPin],
	["carriers", "Vettori", "Nuovo vettore", Truck],
] as const;
type Catalog = (typeof catalogs)[number];
const partyFields = {
	name2: "Ragione sociale 2",
	category: "Categoria",
	tax_code: "Codice fiscale",
	vat_number: "Partita IVA",
	eori: "EORI",
	street: "Indirizzo",
	street_number: "Civico",
	street2: "Indirizzo 2",
	city: "Città",
	postal_code: "CAP",
	province: "Provincia",
	country_code: "Codice paese",
	phone: "Telefono",
	other_phone: "Altro telefono",
	email: "Email",
	pec: "PEC",
	website: "Sito web",
	obsolete_on: "Obsoleto dal",
};
type Row = Record<string, string | boolean | null>;
type Page = { items: Row[]; total: number; counts: Record<string, number> | null };

function download (rows: Row[], columns: Record<string, string>, name: string) {
	function cell (value: unknown) {
		const text = String(value ?? "");
		return '"' + (/^\s*[=+@-]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
	}

	const lines = [Object.values(columns), ...rows.map((row) => Object.keys(columns).map((key) => row[key]))];
	const csv = lines.map((line) => line.map(cell).join(";")).join("\r\n");
	const link = document.createElement("a");
	link.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
	link.download = name + ".csv";
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function Tables () {
	const [params, setParams] = useSearchParams();
	const [filter, setFilter] = useState("");
	const catalog = catalogs.find(([key]) => key === params.get("tabella")) ?? defaultCatalog;
	return (
		<CatalogView
			key={catalog[0]}
			catalog={catalog}
			menu={
				<section className={s.menu}>
					<h2>Tabelle di base</h2>
					<select
						aria-label="Tabella di base"
						value={catalog[0]}
						onChange={(e) => setParams({ tabella: e.target.value })}
					>
						{catalogs.map(([key, title]) => (
							<option key={key} value={key}>
								{title}
							</option>
						))}
					</select>
					<label>
						<Search/>
						<input
							type="search"
							aria-label="Cerca tabella"
							placeholder="Cerca tabella…"
							value={filter}
							onChange={(e) => setFilter(e.target.value)}
						/>
					</label>
					{catalogs
						.filter(([, title]) => title.toLowerCase().includes(filter.trim().toLowerCase()))
						.map(([key, title, , Icon]) => (
							<button key={key} aria-pressed={catalog[0] === key} onClick={() => setParams({ tabella: key })}>
								<Icon/>
								{title}
								<ChevronRight/>
							</button>
						))}
					{!catalogs.some(([, title]) => title.toLowerCase().includes(filter.trim().toLowerCase())) && (
						<p>Nessuna tabella trovata.</p>
					)}
				</section>
			}
		/>
	);
}

function CatalogView ({
								 catalog: [kind, title, createLabel],
								 menu,
							 }: {
	catalog: Catalog;
	menu: React.ReactNode;
}) {
	const intra = kind === "intrastat";
	const parties = kind === "parties";
	const [direction, switchTo] = useState(intra ? "Export" : "");
	const [offset, setOffset] = useState(0);
	const filters = useColumnFilters();
	const [q, search] = useState("");
	const [editing, edit] = useState<Row>();
	const [exporting, setExporting] = useState(false);
	const [error, fail] = useState("");
	const base = "/api/tables/" + kind;

	// Simple REST builds the GET query string itself, while POST uses the URL as supplied.
	function pageRequest (offset: number, exporting = false) {
		const params = { direction, q, offset: String(offset), export: String(exporting) };
		return filters.active
			? {
				url: base + "/query?" + new URLSearchParams(params),
				method: "post" as const,
				payload: filters.values,
			}
			: { url: base, method: "get" as const, query: params };
	}

	const { url, method, ...config } = pageRequest(offset);
	const { query } = useCustom<Page>({
		url,
		method,
		config,
		queryOptions: { retry: false, placeholderData: (previous) => previous },
	});
	const data = query.data?.data;

	function field (key: string, label: string, width: number): Column<Row> {
		return { key, label, width, value: (row) => row[key] };
	}

	const fields = [
		field("code", "Codice", parties || (!intra && kind !== "sites") ? 120 : 110),
		field(
			"name",
			parties ? "Ragione sociale" : "Descrizione",
			parties || intra ? 230 : kind === "sites" ? 220 : 270,
		),
	];
	if (intra)
		fields.push(
			{
				...field("registry", "Registro", 125),
				render: (row) => <span data-register={row.registry}>{row.registry}</span>,
			},
			{
				...field("is_default", "Predefinito", 145),
				optionLabel: (value) => (value === "true" ? "Sì" : "No"),
				render: (row) => (row.is_default ? <CircleCheck aria-label="Sì" color="#008568"/> : "—"),
			},
		);
	if (parties)
		fields.push(
			field("city", "Città", 150),
			field("country_code", "Paese", 100),
			field("vat_number", "Partita IVA", 140),
		);
	if (kind === "sites") fields.push(field("short_code", "Sigla", 100));
	const columns = Object.fromEntries(fields.map(({ key, label }) => [key, label]));

	async function exportRows () {
		setExporting(true);
		fail("");
		try {
			const rows: Row[] = [];
			while (rows.length < (data?.total ?? 0)) {
				const page = await dataProvider.custom!<Page>(pageRequest(rows.length, true));
				if (!page.data.items.length) break;
				rows.push(...page.data.items);
			}
			download(rows, parties ? { ...columns, ...partyFields } : columns, title + " " + direction);
		} catch {
			fail("Esportazione non riuscita.");
		} finally {
			setExporting(false);
		}
	}

	const list = (
		<div className={s.scroll}>
			<ListView
				label={title}
				rows={data?.items ?? []}
				rowKey={(row) => String(row.code)}
				columns={fields}
				filters={filters}
				remote={{
					total: data?.total ?? 0,
					busy: query.isFetching,
					options: (distinct, selections) => {
						const params = { direction, q, distinct };
						return Object.keys(selections).length
							? {
								url: base + "/query?" + new URLSearchParams(params),
								method: "post",
								config: { payload: selections },
							}
							: { url: base, method: "get", config: { query: params } };
					},
				}}
				actions={(row) => (
					<button
						className={s.edit}
						disabled={row.can_edit === false}
						aria-label={"Modifica " + row.code}
						onClick={() => edit(row)}
					>
						<SquarePen/>
					</button>
				)}
				empty={
					query.isError ? (
						<button onClick={() => void query.refetch()}>Caricamento non riuscito. Riprova</button>
					) : !data ? (
						<p>Caricamento…</p>
					) : (
						<p>Nessun risultato.</p>
					)
				}
				page={{
					offset,
					size: 25,
					onChange: setOffset,
					unit: !intra
						? "risultati"
						: direction === "Export"
							? "tipologie di esportazione"
							: "tipologie di importazione",
					actions: (
						<button disabled>
							<HistoryIcon/>
							Apri registro
						</button>
					),
				}}
			/>
		</div>
	);
	return (
		<>
			<header>
				<div>
					<div className={s.heading}>
						<h1>Tabelle</h1>
						<span>
							<ShieldCheck/>
							Modifica Admin
						</span>
					</div>
					<p className={app.subtitle}>Amministrazione · Dati di riferimento</p>
				</div>
				{createLabel && (
					<button className={app.primary} onClick={() => edit({})}>
						<Plus/>
						{createLabel}
					</button>
				)}
			</header>
			<div className={s.layout}>
				{menu}
				<section className={s.content}>
					<div className={s.toolbar}>
						<h2>{title}</h2>
						{data && <b>{intra ? (data.counts?.Export ?? 0) + (data.counts?.Import ?? 0) : data.total}</b>}
						<button
							className={app.outline}
							disabled={!data?.total || exporting || query.isPlaceholderData}
							onClick={exportRows}
						>
							<Download/>
							{exporting ? "Esportazione…" : "Esporta"}
						</button>
					</div>
					{!intra && (
						<div className={s.search}>
							<input
								type="search"
								aria-label="Cerca nei dati"
								placeholder="Cerca nei dati…"
								value={q}
								onChange={(e) => {
									search(e.target.value);
									setOffset(0);
								}}
							/>
						</div>
					)}
					{error && <p role="alert">{error}</p>}
					{intra ? (
						<Tabs
							label="Direzione Intrastat"
							active={direction}
							items={["Export", "Import"].map((id) => ({ id, label: id, count: data?.counts?.[id] ?? 0 }))}
							onChange={(id) => {
								switchTo(id);
								setOffset(0);
							}}
						>
							{list}
						</Tabs>
					) : (
						list
					)}
				</section>
			</div>
			{editing && (
				<EntryDialog
					row={editing}
					title={editing.code ? "Modifica · " + title : createLabel}
					direction={direction}
					parties={parties}
					url={"/api/tables/" + kind + "?direction=" + direction}
					close={() => edit(undefined)}
					saved={() => {
						edit(undefined);
						void query.refetch();
					}}
				/>
			)}
		</>
	);
}

function EntryDialog ({
								 row,
								 title,
								 direction,
								 parties,
								 url,
								 close,
								 saved,
							 }: {
	row: Row;
	title: string;
	direction: string;
	parties: boolean;
	url: string;
	close: () => void;
	saved: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const [busy, setBusy] = useState(false);
	const [error, fail] = useState("");
	useEffect(() => {
		ref.current?.showModal();
	}, []);
	const fields = {
		code: "Codice",
		name: parties ? "Ragione sociale" : "Descrizione",
		...(parties ? partyFields : {}),
	};
	return (
		<dialog
			className={s.dialog}
			ref={ref}
			aria-label={title}
			onCancel={(e) => (busy ? e.preventDefault() : close())}
		>
			<form
				onSubmit={async (e) => {
					e.preventDefault();
					const values = Object.fromEntries(new FormData(e.currentTarget));
					setBusy(true);
					try {
						await dataProvider.custom!({
							url,
							method: row.code ? "put" : "post",
							payload: { ...values, is_default: !!values.is_default },
						});
						saved();
					} catch (err) {
						const status = (err as { statusCode: number }).statusCode;
						fail(
							status === 409
								? "Codice già presente o predefinito già impostato."
								: status === 400
									? "Verifica i valori inseriti e il codice paese."
									: "Salvataggio non riuscito. Riprova.",
						);
						setBusy(false);
					}
				}}
			>
				<h2>
					{title} {direction}
				</h2>
				<fieldset disabled={busy}>
					{Object.entries(fields).map(([key, label]) => (
						<label key={key}>
							{label}
							<input
								name={key}
								defaultValue={String(row[key] ?? "")}
								readOnly={key === "code" && !!row.code}
								type={key === "obsolete_on" ? "date" : "text"}
								required={key === "code" || key === "name"}
							/>
						</label>
					))}
					{direction && (
						<>
							<label>
								Registro
								<select name="registry" defaultValue={String(row.registry ?? "Nessuno")}>
									<option>Nessuno</option>
									<option>Carico</option>
									<option>Scarico</option>
								</select>
							</label>
							<label>
								<input name="is_default" type="checkbox" defaultChecked={!!row.is_default}/> Predefinito
							</label>
						</>
					)}
				</fieldset>
				{error && <p role="alert">{error}</p>}
				<footer>
					<button type="button" disabled={busy} onClick={close}>
						Annulla
					</button>
					<button className={app.primary} disabled={busy}>
						Salva
					</button>
				</footer>
			</form>
		</dialog>
	);
}
