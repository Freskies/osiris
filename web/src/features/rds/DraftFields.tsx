import { numberOf } from "../../shared/decimal";
import { createContext, useContext } from "react";
import Big from "big.js";
import { useFormContext, type FieldPath } from "react-hook-form";
import { headerFields, commonFields, lineFields, boxFields, approverFields } from "./fields";
import type { Catalogs, Row, Site, Unit } from "./types";
import { PartyPicker, type PartyField } from "./PartyPicker";
import type { CountryCode } from "libphonenumber-js/max";
import { contactErrors, phoneFields } from "./contacts";
import { MaterialPicker } from "./MaterialPicker";
import { CountryField, PhoneField } from "./RecipientFields";
import { CatalogPicker, type Entry } from "../../shared/catalog/CatalogPicker";
import s from "./Shipment.module.css";

type Groups = Record<string, Record<string, readonly [string, string]>>;
type Fields<T extends Groups> = {
	[Section in keyof T]: { [K in keyof T[Section]]: T[Section][K][1] extends "check" ? boolean : string };
}[keyof T];
type Merge<T> = (T extends unknown ? (value: T) => void : never) extends (value: infer R) => void ? R : never;
type AuditData = {
	inherited?: boolean;
	createdAt?: string;
	createdBy?: string;
	updatedAt?: string;
	updatedBy?: string;
};
type Line = Merge<Fields<typeof lineFields>> & Fields<typeof commonFields> & AuditData & { id: string };
type Box = Merge<Fields<typeof boxFields>> & AuditData & { id: string; contents: Record<string, string> };
export type Values = Merge<Fields<typeof headerFields>> &
	Fields<typeof commonFields> & {
	phoneCountry: CountryCode;
	incotermsName: string;
	incotermsPlace: string;
	currencyName: string;
	recipientCode: string;
	recipientAddressId: string;
	division: string;
	other: boolean;
	otherNotes: string;
	openingDate: string;
	reason: string;
	completion: string;
	siteId: string;
	lines: Line[];
	boxes: Box[];
	approvers: Approver[];
};
export type Approver = Fields<typeof approverFields> & { sequence?: string; separator?: boolean; sites?: string[] };
export type RecordData = Values & Row & AuditData & {
	decisions?: Record<number, { signer: string; reason?: string }>;
};

export const separator: Approver = { separator: true, username: "", division: "", role: "" };

export function assignments (rows: Approver[]) {
	let stage = 0;
	let start = true;
	return rows.flatMap(({ separator, username, role, division, sites }) => {
		if (separator) {
			start = true;
			return [];
		}
		if (start) stage++;
		start = false;
		return [{ username, role, division, sites, sequence: String(stage) }];
	});
}

export function defaults<T extends Groups> (groups: T) {
	return Object.fromEntries(
		Object.values(groups).flatMap((group) =>
			Object.entries(group).map(([name, [, type]]) => [name, type === "check" ? false : ""]),
		),
	) as Merge<Fields<T>>;
}

// Keep retired fields on existing drafts when submitting the full body.
export const emptyHeader = {
	...defaults({ ...headerFields, ...commonFields }),
	phoneCountry: "IT" as CountryCode,
	incotermsName: "",
	incotermsPlace: "",
	currency: "EUR",
	currencyName: "",
	recipientCode: "",
	recipientAddressId: "",
	openingDate: "",
	reason: "",
	completion: "",
	division: "",
	other: false,
	otherNotes: "",
};
export const emptyLine = { ...defaults({ ...lineFields, ...commonFields }), unit: "NR" };

export function editableRow<T extends AuditData> (row: T) {
	const { createdAt, createdBy, updatedAt, updatedBy, inherited, ...fields } = row;
	return fields;
}

export type Issue = { name: string; message: string };
export const DraftContext = createContext<{
	catalogs: Catalogs;
	units: Unit[];
	issue?: Issue;
	focus?: Issue;
	required?: Record<string, string>;
}>({ catalogs: {}, units: [] });

// Match server paths by stable ID, including after a row is removed.
export function missingFields (data: Values, required?: Record<string, string>) {
	const missing = new Set<string>();
	if (!required) return missing;
	const indexes = new Map(data.lines.map((line, index) => [line.id, index]));
	for (const path of Object.keys(required)) {
		const [section, id, key] = path.split(".");
		if (section !== "lines") {
			const field = section === "country" ? "countryCode" : section as keyof Values;
			if (!String(data[field] ?? "").trim()) missing.add(path);
			continue;
		}
		const index = indexes.get(id);
		if (index === undefined) continue;
		const line = data.lines[index];
		if ((key === "project" || key === "costCenter") && (line.project.trim() || line.costCenter.trim())) continue;
		const parent = Object.keys(pairedFields).find((field) => pairedFields[field] === key);
		if (parent) {
			const enabled = line[parent as keyof typeof line];
			if (!enabled || enabled === "No") continue;
		}
		const field = key === "origin" ? "originCode" : key as keyof Line;
		const value = String(line[field] ?? "").trim();
		if (!value || ((key === "dangerous" || key === "xray") && !["Sì", "No"].includes(value))) {
			missing.add("lines." + index + "." + key);
		}
	}
	return missing;
}

export const MissingContext = createContext(new Set<string>());

export function quantityLabel (value: string, unit: string) {
	return !value ? "—" : !unit || unit === "NR" ? value : value + " " + unit;
}

export function serverIssue (data: Values, fields?: Record<string, string>): Issue | undefined {
	if (!fields) return;
	const entries = Object.entries(fields);
	let entry = entries.find(([path]) => path === "siteId") ??
		entries.find(([path]) => !path.startsWith("lines."));
	if (!entry) {
		// UUIDs in the JSON response are sorted by key, not by the operator's row order.
		const rows = new Map(entries.map((item) => [item[0].split(".")[1], item]));
		for (const line of data.lines) {
			entry = rows.get(line.id);
			if (entry) break;
		}
	}
	if (!entry) return;
	const [path, message] = entry;
	const parts = path.split(".");
	if (parts[0] === "lines" || parts[0] === "boxes") {
		const index = data[parts[0]].findIndex((r) => r.id === parts[1]);
		if (index < 0) return;
		parts[1] = String(index);
	}
	return { name: parts.join("."), message };
}

export function values (row: RecordData): Values {
	const header = { ...emptyHeader };
	for (const name of Object.keys(header) as (keyof typeof header)[]) {
		if (row[name] != null) Object.assign(header, { [name]: row[name] });
	}
	if (!row.currency && !row.currencyName) {
		header.currency = emptyHeader.currency;
		header.currencyName = emptyHeader.currencyName;
	} else {
		header.currency = row.currency || "";
		header.currencyName = row.currencyName || "";
	}
	return {
		...header,
		...phoneFields(header.phone, header.countryCode),
		siteId: row.siteId,
		lines: row.lines.map((line) => ({ ...emptyLine, ...line })),
		boxes: row.boxes ?? [],
		approvers: (row.approvers ?? []).flatMap((person, i, rows) =>
			i && person.sequence !== rows[i - 1].sequence ? [separator, person] : [person],
		),
	};
}

export function Audit ({ data }: { data?: AuditData }) {
	if (!data?.createdAt)
		return <p className={s.audit}>Il sistema registra data e autore al primo salvataggio.</p>;
	const format = (date?: string) => (date ? new Date(date).toLocaleString("it-IT") : "—");
	return (
		<section className={s.audit}>
			<h3>Ultima modifica</h3>
			<dl>
				{Object.entries({
					"Inserito il": format(data?.createdAt),
					"Inserito da": data?.createdBy,
					"Modificato il": format(data?.updatedAt),
					"Modificato da": data?.updatedBy,
				}).map(([label, value]) => (
					<div key={label}>
						<dt>{label}</dt>
						<dd>{value || "—"}</dd>
					</div>
				))}
			</dl>
			{data.inherited && (
				<small>
					Storico incompleto. I dati mancanti derivano dalla pratica, con la prima data disponibile.
				</small>
			)}
		</section>
	);
}

function MaterialDetail ({ path }: { path: `lines.${number}` }) {
	const missing = useContext(MissingContext);
	const { units, issue } = useContext(DraftContext);
	const { watch, register, setValue } = useFormContext<Values>();
	const { quantity, unit, unitWeight, unitValue } = watch(path);
	const currency = watch("currency") || emptyHeader.currency;
	const money = currency === "EUR" ? "€" : currency;
	const fields = lineFields.Dettaglio;
	const unitName = `${path}.unit` as const;
	const error = Object.keys(fields).some((key) => issue?.name === path + "." + key) ? issue : undefined;

	function decimal (key: "quantity" | "unitWeight" | "unitValue") {
		const name = `${path}.${key}` as const;
		return (
			<input
				{...register(name)}
				inputMode="decimal"
				aria-label={fields[key][0]}
				aria-invalid={missing.has(name) || error?.name === name || undefined}
				aria-describedby={error?.name === name ? "field-error" : undefined}
			/>
		);
	}

	function measure (label: string, suffix: string, input: React.ReactNode) {
		return (
			<label>
				{label}
				<span className={s.measure}>
					{input}
					<span aria-hidden="true">{suffix}</span>
				</span>
			</label>
		);
	}

	return (
		<>
			<div className={s.quantity}>
				<label>
					{fields.quantity[0]}
					{decimal("quantity")}
				</label>
				<CatalogPicker
					name={unitName}
					label={fields.unit[0]}
					hideLabel
					clearable={false}
					entries={units.map(({ code, label }) => ({ code, label: code, description: label }))}
					value={unit}
					invalid={missing.has(unitName) || error?.name === unitName}
					onSelect={(code) => setValue(unitName, code, { shouldDirty: true })}
				/>
			</div>
			{measure(fields.unitWeight[0], "kg", decimal("unitWeight"))}
			{measure("Peso netto totale", "kg", <input readOnly value={display(product(unitWeight, quantity))}/>)}
			{measure(fields.unitValue[0], money, decimal("unitValue"))}
			{measure("Valore totale", money, <input readOnly value={display(product(unitValue, quantity))}/>)}
			{error && <span className={s.fieldError} id="field-error">{error.message}</span>}
		</>
	);
}

const pairedFields: Record<string, string> = {
	inspection: "inspectionNotes",
	controlled: "exportCode",
	classified: "classification",
	cold: "temperature",
	lift: "liftNotes",
	dangerous: "dangerousWeight",
	xray: "xrayNotes",
	asset: "capex",
	stackable: "stackNotes",
	shock: "shockNotes",
};

export function GroupsForm ({
	                            groups,
	                            prefix = "",
	                            sites = [],
	                            index,
									 }: {
	groups: Groups;
	prefix?: string;
	sites?: Site[];
	index?: number;
}) {
	const missing = useContext(MissingContext);
	const { catalogs, issue } = useContext(DraftContext);
	const { register, watch, setValue } = useFormContext<Values>();
	const options: Record<string, Entry[]> = {
		incoterms: (catalogs.incoterms ?? []).map(({ code, name }) => ({ code, description: name })),
		currency: (catalogs.currencies ?? []).map(({ code, name }) => ({ code, description: name })),
		porto: (catalogs.porto ?? []).map(({ code, name }) => ({ code, label: name })),
		kind: (catalogs.kinds ?? []).map(({ code, name }) => ({ code, label: name })),
		choice: (catalogs.choices ?? []).map(({ code, name }) => ({ code, label: name })),
		materialType: (catalogs.materialTypes ?? []).map(({ code, name }) => ({ code, description: name })),
		site: sites.map((site) => ({ code: site.id, label: site.name, keywords: site.code })),
	};
	const errors = groups.Destinatario ? contactErrors(watch()) : undefined;
	return (
		<>
			{Object.entries(groups).map(([title, group]) => (
				<fieldset key={title} className={s.section}>
					<legend>{title}</legend>
					<div className={s.grid}>
						{group === lineFields.Dettaglio ? (
							<MaterialDetail path={prefix.slice(0, -1) as `lines.${number}`}/>
						) : Object.entries(group).map(([key, [label, type]]) => {
							const name = (prefix + key) as FieldPath<Values>;
							if (Object.values(pairedFields).includes(key) || key === "originCode") return null;
							if (key === "origin") {
								return <CountryField key={name} origin={prefix.slice(0, -1) as `lines.${number}`}/>;
							}
							if (type === "material") {
								return (
									<MaterialPicker
										invalid={missing.has(name) || issue?.name === name}
										key={name}
										name={name}
										label={label}
										value={String(watch(name) || "")}
										onSelect={(material) => {
											const dirty = { shouldDirty: true };
											setValue(name, material?.code ?? "", dirty);
											if (!material) return;
											setValue((prefix + "description") as FieldPath<Values>, material.description, dirty);
											if (material.unit) setValue((prefix + "unit") as FieldPath<Values>, material.unit, dirty);
										}}
									/>
								);
							}
							const detail = pairedFields[key];
							if (detail) {
								const detailName = (prefix + detail) as FieldPath<Values>;
								const [hint, kind] = group[detail];
								const invalid = issue?.name === detailName;
								const value = watch(name);
								const clearDetail = () => setValue(detailName, "", { shouldDirty: true });
								return (
									<div key={name} className={s.pairedRow} role="group" aria-label={label + " e " + hint}>
										{type === "check" ? (
											<label className={s.check}>
												<input
													type="checkbox"
													{...register(name, {
														onChange: (event) => {
															if (!event.target.checked) clearDetail();
														},
													})}
												/>
												{label}
											</label>
										) : (
											<CatalogPicker
												name={name}
												label={label}
												invalid={missing.has(name) || issue?.name === name}
												placeholder="Seleziona"
												entries={options.choice}
												value={String(value || "")}
												onSelect={(code) => {
													setValue(name, code, { shouldDirty: true });
													if (code === "No") clearDetail();
												}}
											/>
										)}
										<input
											type="text"
											{...register(detailName)}
											disabled={type === "check" ? !value : value === "No"}
											aria-label={hint}
											placeholder={hint}
											inputMode={kind === "decimal" ? "decimal" : undefined}
											aria-invalid={missing.has(detailName) || invalid || undefined}
											aria-describedby={invalid ? "field-error" : undefined}
										/>
										{invalid && <span className={s.fieldError} id="field-error">{issue.message}</span>}
									</div>
								);
							}
							if (type === "party") {
								return <PartyPicker invalid={missing.has(name) || issue?.name === name} key={key}
								                    name={key as PartyField} label={label}/>;
							}
							if (key === "countryCode") return null;
							if (key === "country") return <CountryField key={key}/>;
							if (key === "phone") return <PhoneField key={key} error={errors?.phone || ""}/>;
							const error = key === "contact" || key === "email" ? errors?.[key] : undefined;
							const invalid = issue?.name === name;
							const caption = index === undefined ? label : label + " " + (index + 1);
							if (options[type]) {
								const description = type === "currency" ? "currencyName" : type === "incoterms" ? "incotermsName" : undefined;
								return (
									<CatalogPicker
										key={name}
										name={name}
										label={caption}
										placeholder={"Cerca " + label}
										entries={options[type]}
										value={String(watch(name) || (type === "currency" ? watch("currencyName") : ""))}
										description={description && watch(description)}
										invalid={missing.has(name) || invalid}
										clearable={type !== "currency"}
										onSelect={(code) => {
											setValue(name, code, { shouldDirty: true });
											if (description) {
												const entry = options[type].find((item) => item.code === code);
												setValue(description, entry?.description ?? "", { shouldDirty: true });
											}
										}}
									/>
								);
							}
							const input = {
								...register(name),
								title: error || undefined,
								"aria-invalid": missing.has(name) || invalid || !!error || undefined,
								"aria-describedby": invalid ? "field-error" : undefined,
							};
							if (type === "check")
								return (
									<label key={name} className={s.check}>
										<input type="checkbox" {...input} />
										{label}
									</label>
								);
							return (
								<label
									key={name}
									className={type === "area" || key.endsWith("Notes") ? s.fullRow : undefined}
								>
									{label}
									{type === "area" ? (
										<textarea rows={2} {...input} />
									) : (
										<input
											{...input}
											aria-label={caption}
											readOnly={key === "address" && !!watch("recipientAddressId")}
											type={key === "email" ? "email" : type === "date" ? "date" : "text"}
											inputMode={type === "decimal" ? "decimal" : undefined}
										/>
									)}
									{invalid && (
										<span className={s.fieldError} id="field-error">
											{issue.message}
										</span>
									)}
								</label>
							);
						})}
					</div>
				</fieldset>
			))}
		</>
	);
}

export function display (n?: Big | null) {
	return n?.toFixed().replace(".", ",") ?? "—";
}

export function product (a: string, b: string) {
	const x = numberOf(a),
		y = numberOf(b);
	return x && y ? x.times(y) : null;
}

export function total (values: (Big | null)[]) {
	if (!values.length || values.includes(null)) return null;
	return values.reduce<Big>((sum, value) => sum.plus(value!), new Big(0));
}

export function packed (boxes: Box[], id: string, except?: number) {
	return boxes.reduce(
		(sum, b, i) => (i === except ? sum : sum.plus(numberOf(b.contents[id]) ?? 0)),
		new Big(0),
	);
}

export function allocationError ({ lines, boxes }: Values): Issue | undefined {
	const residual = lines.map((line) => numberOf(line.quantity));
	for (const [index, b] of boxes.entries()) {
		for (const [i, l] of lines.entries()) {
			const raw = b.contents[l.id];
			if (!raw) continue;
			const name = "boxes." + index + ".contents." + l.id;
			const qty = numberOf(raw);
			const label =
				"Collo " + (index + 1) + ", riga " + (i + 1) + " · " + (l.code || l.description || "Merce");
			if (!qty?.gt(0))
				return { name, message: label + ": inserisci una quantità positiva o svuota il campo." };
			const remaining = residual[i];
			if (!remaining)
				return {
					name: "lines." + i + ".quantity",
					message: label + ": inserisci la quantità totale nella scheda Merce.",
				};
			if (qty.gt(remaining))
				return {
					name,
					message:
						label + ": quantità superiore al residuo di " + quantityLabel(display(remaining), l.unit) + ".",
				};
			residual[i] = remaining.minus(qty);
		}
	}
}
