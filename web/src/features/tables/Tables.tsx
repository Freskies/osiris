import { SearchField, useListSearch } from "../../shared/SearchField";
import { CatalogPicker } from "../../shared/catalog/CatalogPicker";
import { ListView, type Column } from "../../shared/list/ListView";
import { useColumnFilters } from "../../shared/list/useColumnFilters";
import { Tabs } from "../../shared/tabs/Tabs";
import { useListPages, type Position } from "../../shared/list/useListPages";
import { useQueryClient } from "@tanstack/react-query";
import { getCountryCallingCode, isSupportedCountry, type CountryCode } from "libphonenumber-js/max";
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import {
	ArrowRightLeft,
	BookUser,
	Boxes,
	Tags,
	ChevronRight,
	CircleCheck,
	Download,
	FileBadge,
	NotebookText,
	Globe,
	ListChecks,
	MapPin,
	BriefcaseBusiness,
	Calculator,
	ClipboardList,
	Coins,
	Handshake,
	Link2,
	Package,
	Phone,
	Ruler,
	Ship,
	ToggleLeft,
	Plus,
	ShieldCheck,
	SquarePen,
	Truck,
	Warehouse,
} from "lucide-react";
import { dataProvider } from "../../dataProvider";
import app from "../../App.module.css";
import s from "./Tables.module.css";

const intrastat = ["intrastat", "Tipologie Intrastat", "Nuova tipologia", ArrowRightLeft] as const;
const defaultCatalog = ["parties", "Nominativi", "Nuovo nominativo", BookUser] as const;
const catalogs = [
	["cost_centers", "Centri di costo", "Nuovo centro di costo", Calculator],
	["pairs", "CIG e CUP", "Nuovo collegamento", Link2],
	["projects", "Commesse", "Nuova commessa", BriefcaseBusiness],
	["incoterms", "Incoterms", "Nuovo Incoterm", Handshake],
	["licenses", "Licenze", "Nuova licenza", FileBadge],
	["materials", "Materiali SAP", "", Boxes],
	defaultCatalog,
	["export_notes", "Note Export Controlled", "Nuova nota Export Controlled", NotebookText],
	["countries", "Paesi", "Nuovo paese", Globe],
	["porto", "Porto", "Nuovo porto", Ship],
	["phones", "Prefissi telefonici", "Nuovo prefisso", Phone],
	["programs", "Programmi", "Nuovo programma", ClipboardList],
	["choices", "Risposte Sì/No", "Nuova risposta", ToggleLeft],
	["addresses", "Sedi destinatari", "Nuova sede", MapPin],
	["sites", "Siti", "", Warehouse],
	["causes", "Tipi causali", "Nuova causale", ListChecks],
	["packaging", "Tipi imballo", "Nuovo tipo imballo", Package],
	["customs_codes", "Tipologie materiale", "", Tags],
	["kinds", "Tipologie spedizione", "Nuova tipologia spedizione", Truck],
	["units", "Unità di misura", "Nuova unità di misura", Ruler],
	["currencies", "Valute", "Nuova valuta", Coins],
] as const;
type Catalog = (typeof catalogs)[number] | typeof intrastat;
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
const addressFields = {
	party: "Codice nominativo",
	name: "Sede",
	name2: "Sede 2",
	attention: "Referente",
	street: "Indirizzo",
	street_number: "Civico",
	street2: "Indirizzo 2",
	city: "Città",
	postal_code: "CAP",
	province: "Provincia",
	country_code: "Codice paese",
	phone: "Telefono",
};
const pairFields = { project: "Codice commessa", cig: "CIG", cup: "CUP" };
type Row = Record<string, string | boolean | null>;
type Page = { items: Row[]; total: number | null; nextCursor?: string | null; counts: Record<string, number> | null };

function download (csv: Blob, name: string) {
	const link = document.createElement("a");
	link.href = URL.createObjectURL(csv);
	link.download = name + ".csv";
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function Tables ({ user }: { user: string }) {
	const [params, setParams] = useSearchParams();
	const [filter, setFilter] = useState("");
	const selected = params.get("tabella");
	const catalog = selected === intrastat[0] ? intrastat : catalogs.find(([key]) => key === selected) ?? defaultCatalog;
	const createLabel = catalog[2];
	const create = useRef<() => void>(null);
	const visible = catalogs.filter(([, title]) => title.toLowerCase().includes(filter.trim().toLowerCase()));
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
					<button className={app.primary} onClick={() => create.current?.()}>
						<Plus/>
						{createLabel}
					</button>
				)}
			</header>
			<div className={s.layout}>
				<section className={s.menu}>
					<div className={s.mobileMenu}>
						<CatalogPicker
							name="tabella"
							label="Tabella di base"
							placeholder="Cerca tabella"
							hideLabel
							clearable={false}
							value={catalog[0]}
							fallbackLabel={catalog[1]}
							entries={catalogs.map(([code, label]) => ({ code, label }))}
							onSelect={(tabella) => setParams({ tabella })}
						/>
					</div>
					<div className={s.desktopMenu}>
						<h2>Tabelle di base</h2>
						<div className={s.menuSearch}>
							<SearchField
								icon
								label="Cerca tabella"
								clearLabel="Cancella ricerca tabella"
								placeholder="Cerca tabella…"
								value={filter}
								onChange={setFilter}
							/>
						</div>
						<div className={s.menuScroll} role="group" aria-label="Elenco tabelle">
							{visible.map(([key, title, , Icon]) => (
								<button key={key} aria-pressed={catalog[0] === key} onClick={() => setParams({ tabella: key })}>
									<Icon/>
									{title}
									<ChevronRight/>
								</button>
							))}
							{!visible.length && <p>Nessuna tabella trovata.</p>}
						</div>
					</div>
				</section>
				<CatalogView user={user} key={catalog[0]} catalog={catalog} create={create}/>
			</div>
		</>
	);
}

function CatalogView ({ user, catalog: [kind, title, createLabel], create }: {
	user: string;
	catalog: Catalog;
	create: Ref<() => void>;
}) {
	const client = useQueryClient();
	const accounting = kind === "projects" || kind === "programs" || kind === "cost_centers";
	const intra = kind === "intrastat";
	const parties = kind === "parties";
	const [direction, switchTo] = useState(intra ? "Export" : "");
	const filters = useColumnFilters();
	const { query: q, input } = useListSearch();
	const [editing, edit] = useState<Row>();
	useImperativeHandle(create, () => () => edit({}), []);
	const [exporting, setExporting] = useState(false);
	const [error, fail] = useState("");
	const base = "/api/tables/" + kind;

	// Simple REST builds the GET query string itself, while POST uses the URL as supplied.
	function pageRequest ({ offset, after }: Position) {
		const params: Record<string, string> = {
			direction,
			q,
			paging: "cursor",
			offset: String(offset)
		};
		if (after !== undefined) params.after = after;
		return filters.active
			? {
				url: base + "/query?" + new URLSearchParams(params),
				method: "post" as const,
				payload: filters.values,
			}
			: { url: base, method: "get" as const, query: params };
	}

	const { data, rows, remote, retry, refetch } = useListPages(
		["tables", user, kind, direction, q, filters.values],
		async (position, signal) => (await dataProvider.custom!<Page>({
			...pageRequest(position),
			meta: { signal }
		})).data,
		(row) => String(row.code),
	);

	function field (key: string, label: string, width: number): Column<Row> {
		return { key, label, width, value: (row) => row[key] };
	}

	function columnsForCatalog () {
		if (kind === "pairs") return Object.entries(pairFields).map(([key, label]) => field(key, label, 185));
		if (kind === "addresses") return [
			field("party", "Nominativo", 145),
			field("name", "Sede", 210),
			field("city", "Città", 160),
			field("street", "Indirizzo", 220),
		];
		return [
			field("code", "Codice", parties || (!intra && kind !== "sites") ? 120 : 110),
			field(
				"name",
				parties ? "Ragione sociale" : "Descrizione",
				parties || intra ? 230 : kind === "sites" ? 220 : 270,
			),
		];
	}

	const fields = columnsForCatalog();
	if (kind === "export_notes") fields.push(
		field("document", "Documento di riferimento", 210),
		field("template", "Testo della nota", 360),
		field("secondary", "Nota aggiuntiva", 240),
	);
	if (kind === "materials") fields.push(field("source_unit", "UM SAP", 115), field("status", "Stato", 105));
	if (kind === "customs_codes") fields.push({
		...field("obsolete", "Obsoleto", 110),
		optionLabel: (value) => value === "true" ? "Sì" : "No",
		render: (row) => row.obsolete ? "Sì" : "No",
	});
	if (kind === "phones") fields.push(field("prefix", "Prefisso", 115));
	if (kind === "projects") fields.push(field("program", "Programma", 150));
	if (accounting) fields.push({
		...field("closed", "Chiuso", 105),
		optionLabel: (value) => value === "true" ? "Sì" : "No",
		render: (row) => row.closed ? "Sì" : "No",
	});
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
			const details = parties ? partyFields : kind === "addresses" ? addressFields : {};
			const headers = Object.entries({ ...columns, ...details }).map(([key, label]) => ({ key, label }));
			const { data: csv } = await dataProvider.custom!<Blob>({
				url: base + "/export?" + new URLSearchParams({ direction, q }),
				method: "post",
				payload: { filters: filters.values, columns: headers },
				meta: { responseType: "csv" },
			});
			download(csv, title + " " + direction);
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
				rows={rows}
				rowKey={(row) => String(row.code)}
				columns={fields}
				filters={filters}
				remote={{
					...remote,
					options: (distinct, selections) => {
						const params = { direction, q, distinct };
						return Object.keys(selections).length
							? {
								user, url: base + "/query?" + new URLSearchParams(params),
								method: "post",
								config: { payload: selections },
							}
							: {
								user, url: base, method: "get", config: { query: params },
								cacheMs: kind === "materials" && !q && distinct === "status" ? 10000 : 0
							};
					},
				}}
				actions={kind === "materials" || kind === "customs_codes" ? undefined : (row) => (
					<button
						className={s.edit}
						disabled={row.can_edit === false}
						aria-label={"Modifica " + row.code}
						onClick={() => edit(row)}
					>
						<SquarePen/>
					</button>
				)}
				empty={retry ? null : !data ? <p>Caricamento…</p> : undefined}
				unit={!intra
					? "risultati"
					: direction === "Export"
						? "tipologie di esportazione"
						: "tipologie di importazione"}
			/>
			{retry && <button onClick={retry}>Caricamento non riuscito. Riprova</button>}
		</div>
	);
	return (
		<>
			<section className={s.content}>
				<div className={s.toolbar}>
					<h2>{title}</h2>
					{data && <b>{intra ? (data.counts?.Export ?? 0) + (data.counts?.Import ?? 0) : data.total}</b>}
					<button
						className={app.outline}
						disabled={!data?.total || exporting || input.value !== q}
						onClick={exportRows}
					>
						<Download/>
						{exporting ? "Esportazione…" : "Esporta"}
					</button>
				</div>
				{!intra && (
					<div className={s.search}>
						<SearchField
							label="Cerca nei dati"
							clearLabel="Cancella ricerca nei dati"
							placeholder="Cerca nei dati…"
							{...input}
						/>
					</div>
				)}
				{error && <p role="alert">{error}</p>}
				{intra ? (
					<Tabs
						label="Direzione Intrastat"
						active={direction}
						items={["Export", "Import"].map((id) => ({ id, label: id, count: data?.counts?.[id] ?? 0 }))}
						onChange={(id) => switchTo(id)}
					>
						{list}
					</Tabs>
				) : (
					list
				)}
			</section>
			{editing && (
				<EntryDialog
					row={editing}
					title={editing.code ? "Modifica · " + title : createLabel}
					direction={direction}
					kind={kind}
					accounting={accounting}
					url={"/api/tables/" + kind + "?direction=" + direction}
					close={() => edit(undefined)}
					saved={() => {
						edit(undefined);
						void refetch();
						void client.invalidateQueries({ queryKey: ["rds"] });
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
	                      kind,
	                      accounting,
	                      url,
	                      close,
	                      saved,
							 }: {
	row: Row;
	title: string;
	direction: string;
	kind: Catalog[0];
	accounting: boolean;
	url: string;
	close: () => void;
	saved: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const form = useRef<HTMLFormElement>(null);
	const confirmation = useRef<HTMLDialogElement>(null);
	const [registry, setRegistry] = useState(String(row.registry ?? "Nessuno"));
	const [busy, setBusy] = useState(false);
	const [error, fail] = useState("");
	useEffect(() => {
		ref.current?.showModal();
	}, []);
	const fields: Record<string, string> = kind === "pairs" ? pairFields : kind === "addresses" ? addressFields : {
		code: "Codice",
		name: kind === "parties" ? "Ragione sociale" : "Descrizione",
		...(kind === "export_notes" ? {
			document: "Documento di riferimento", template: "Testo della nota", secondary: "Nota aggiuntiva",
		} : {}),
		...(kind === "parties" ? partyFields : {}),
		...(kind === "projects" ? { program: "Codice programma" } : {}),
		...(kind === "phones" ? { prefix: "Prefisso senza +" } : {}),
	};

	function requestClose () {
		if (busy || !form.current) return;
		const values = new FormData(form.current);
		const changed = Object.keys(fields).some((key) => values.get(key) !== String(row[key] ?? ""));
		const registryChanged = direction && (
			registry !== (row.registry ?? "Nessuno") || values.has("is_default") !== !!row.is_default
		);
		if (changed || registryChanged || (accounting && values.has("closed") !== !!row.closed)) confirmation.current?.showModal();
		else close();
	}

	return (
		<dialog
			className={s.dialog}
			ref={ref}
			aria-label={title}
			onCancel={(e) => {
				if (e.target !== e.currentTarget) return;
				e.preventDefault();
				requestClose();
			}}
			onClick={(e) => {
				if (e.target !== e.currentTarget) return;
				const { left, right, top, bottom } = e.currentTarget.getBoundingClientRect();
				if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) requestClose();
			}}
		>
			<form
				ref={form}
				onSubmit={async (e) => {
					e.preventDefault();
					const values = Object.fromEntries(new FormData(e.currentTarget));
					if (direction) values.registry = registry;
					if (row.code) values.code = String(row.code);
					if (kind === "phones") {
						const code = String(values.code).trim() as CountryCode;
						if (!isSupportedCountry(code) || getCountryCallingCode(code) !== String(values.prefix).trim()) {
							fail("Verifica il codice ISO del paese e il prefisso internazionale senza +.");
							return;
						}
					}
					setBusy(true);
					try {
						await dataProvider.custom!({
							url,
							method: row.code ? "put" : "post",
							payload: {
								...values,
								...(accounting ? { closed: !!values.closed } : {}),
								is_default: !!values.is_default,
							},
						});
						saved();
					} catch (err) {
						const status = (err as { statusCode: number }).statusCode;
						fail(
							status === 409
								? "Codice già presente o predefinito già impostato."
								: status === 400
									? "Verifica i valori inseriti e i codici collegati."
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
					{Object.entries(fields).map(([key, label]) => key === "template" || key === "secondary" ? (
						<label className={s.note} key={key}>
							{label}
							<textarea name={key} rows={key === "template" ? 7 : 2}
							          defaultValue={String(row[key] ?? "")} required={key === "template"}/>
						</label>
					) : (
						<label key={key}>
							{label}
							<input
								name={key}
								defaultValue={String(row[key] ?? "")}
								readOnly={key === "code" && !!row.code}
								type={key === "obsolete_on" ? "date" : "text"}
								required={["code", "party", "project", "prefix"].includes(key) || (key === "name" && kind !== "addresses")}
							/>
						</label>
					))}
					{accounting && (
						<label>
							<input name="closed" type="checkbox" defaultChecked={!!row.closed}/> Chiuso
						</label>
					)}
					{direction && (
						<>
							<CatalogPicker
								name="registry"
								label="Registro"
								placeholder="Cerca registro"
								value={registry}
								clearable={false}
								entries={["Nessuno", "Carico", "Scarico"].map((code) => ({ code }))}
								onSelect={setRegistry}
							/>
							<label>
								<input name="is_default" type="checkbox" defaultChecked={!!row.is_default}/> Predefinito
							</label>
						</>
					)}
				</fieldset>
				{error && <p role="alert">{error}</p>}
				<footer>
					<button type="button" disabled={busy} onClick={requestClose}>
						Annulla
					</button>
					<button className={app.primary} disabled={busy}>
						Salva
					</button>
				</footer>
			</form>
			<dialog ref={confirmation} className={s.dialog} aria-label="Modifiche non salvate">
				<h2>Vuoi salvare le modifiche?</h2>
				<footer>
					<button onClick={() => confirmation.current?.close()}>Continua a modificare</button>
					<button onClick={close}>Annulla modifiche</button>
					<button
						className={app.primary}
						onClick={() => {
							confirmation.current?.close();
							form.current?.requestSubmit();
						}}
					>
						Salva
					</button>
				</footer>
			</dialog>
		</dialog>
	);
}
