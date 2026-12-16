import { numberOf } from "../../shared/decimal";
import { PackagingIcon } from "./PackagingIcon";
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

type Groups = Record<string, Record<string, readonly [string, string, string?]>>;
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
type Box = Merge<Fields<typeof boxFields>> & AuditData & {
	id: string;
	parentId?: string;
	contents: Record<string, string>;
};
export type Values = Merge<Fields<typeof headerFields>> &
	Fields<typeof commonFields> & {
	license: string;
	pecpCecc: string;
	exportNote: string;
	exportText: string;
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
	consolidatedAt?: string | null;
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
	license: "",
	pecpCecc: "",
	exportNote: "",
	exportText: "",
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
export function missingFields (data: Values, paths: string[]) {
	const missing = new Set<string>();
	if (!paths.length) return missing;
	const indexes = new Map(data.lines.map((line, index) => [line.id, index]));
	for (const path of paths) {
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
		const parent = detailParents.get(key);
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

// Keep the draft and signature stages aligned with draftBody.requiredFields.
const signatureHeader = [
	"openingDate", "kind", "location", "packingDate", "recipient", "address", "country", "phone",
	"purchaseOrder", "salesContract", "rda", "incoterms", "porto", "currency", "owner", "ownerAttention",
] satisfies (keyof Values)[];
const signatureLine = [
	"description", "partNumber", "serialNumber", "lot", "origin", "quantity", "unit", "unitWeight", "unitValue",
	"program", "project", "costCenter", "dangerous", "xray", "exportCode", "classification", "temperature",
	"liftNotes", "capex", "dangerousWeight", "xrayNotes",
] satisfies (keyof Line)[];

export function draftRequirements (data: Values) {
	const fields: Record<string, string> = {};
	if (!data.siteId?.trim()) fields.siteId = "Seleziona il sito della spedizione.";
	if (!data.reason.trim()) fields.reason = "Seleziona la causale della spedizione.";
	for (const { id, code, materialType } of data.lines) {
		const prefix = "lines." + id + ".";
		if (!code?.trim()) fields[prefix + "code"] = "Seleziona il codice materiale.";
		if (!materialType?.trim()) fields[prefix + "materialType"] = "Seleziona la tipologia materiale.";
	}
	return fields;
}

export function measurementErrors ({ lines, boxes }: Values, packing: boolean) {
	const errors: Issue[] = [];
	if (!packing) {
		for (const [i, line] of lines.entries()) {
			for (const key of ["quantity", "unitWeight", "unitValue", "dangerousWeight"] as const) {
				const value = line[key];
				if (!value) continue;
				const number = numberOf(value);
				const name = "lines." + i + "." + key;
				if (!number) errors.push({ name, message: "Merce " + (i + 1) + " · Inserisci un numero, ad esempio 2,5." });
				else if (key === "unitWeight" && number.lt(0)) {
					errors.push({ name, message: "Merce " + (i + 1) + " · Il peso unitario non può essere negativo." });
				}
			}
		}
	}
	const parents = new Set(boxes.map((box) => box.parentId));
	for (const [i, box] of boxes.entries()) {
		for (const key of ["length", "width", "height"] as const) {
			if (!box[key] && !box.parentId && !parents.has(box.id)) continue;
			if (!numberOf(box[key])?.gt(0)) errors.push({
				name: "boxes." + i + "." + key,
				message: boxTitle(box, i) + " · " + boxFields["Dimensioni e pesi"][key][0] + " mancante o non positiva.",
			});
		}
	}
	return errors;
}

export function fieldStates (data: Values, editable: boolean, reported: Set<string>) {
	const missing = new Set(reported);
	const pending = new Set<string>();
	if (editable) {
		const signature: string[] = [...signatureHeader];
		for (const { id } of data.lines) {
			const prefix = "lines." + id + ".";
			for (const key of signatureLine) signature.push(prefix + key);
		}
		for (const name of missingFields(data, Object.keys(draftRequirements(data)))) missing.add(name);
		for (const name of missingFields(data, signature)) {
			if (!missing.has(name)) pending.add(name);
		}
	}
	return { missing, pending };
}

export const MissingContext = createContext({ missing: new Set<string>(), pending: new Set<string>() });

export function quantityLabel (value: string, unit: string) {
	return !value || value === "—" ? "—" : !unit || unit === "NR" ? value : value + " " + unit;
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
		// Drafts saved before nested containers are root-level boxes.
		boxes: (row.boxes ?? []).map((box) => ({ ...box, parentId: box.parentId ?? "", contents: box.contents ?? {} })),
		approvers: (row.approvers ?? []).flatMap((person, i, rows) =>
			i && person.sequence !== rows[i - 1].sequence ? [separator, person] : [person],
		),
	};
}

export function Audit ({ data }: { data?: AuditData }) {
	if (!data?.createdAt) return null;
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

function Measure ({ unit, children }: { unit?: string; children: React.ReactNode }) {
	if (!unit) return children;
	return (
		<span className={s.measure}>
			{children}
			<span aria-hidden="true">{unit}</span>
		</span>
	);
}

function MaterialDetail ({ path }: { path: `lines.${number}` }) {
	const { missing, pending } = useContext(MissingContext);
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
				data-pending={pending.has(name) || undefined}
				aria-invalid={missing.has(name) || error?.name === name || undefined}
				aria-describedby={error?.name === name ? "field-error" : undefined}
			/>
		);
	}

	function measure (label: string, suffix: string, input: React.ReactNode) {
		return (
			<label>
				{label}
				<Measure unit={suffix}>{input}</Measure>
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
					pending={pending.has(unitName)}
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

const detailParents = new Map(Object.entries(pairedFields).map(([field, detail]) => [detail, field]));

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
	const { missing, pending } = useContext(MissingContext);
	const { catalogs, issue: savedIssue } = useContext(DraftContext);
	const { register, watch, setValue } = useFormContext<Values>();
	const options: Record<string, Entry[]> = {
		incoterms: (catalogs.incoterms ?? []).map(({ code, name }) => ({ code, description: name })),
		currency: (catalogs.currencies ?? []).map(({ code, name }) => ({ code, description: name })),
		porto: (catalogs.porto ?? []).map(({ code, name }) => ({ code, label: name })),
		packaging: (catalogs.packaging ?? []).map(({ code, name }) => ({
			code, label: name, icon: <PackagingIcon code={code}/>,
		})),
		kind: (catalogs.kinds ?? []).map(({ code, name }) => ({ code, label: name })),
		choice: (catalogs.choices ?? []).map(({ code, name }) => ({ code, label: name })),
		materialType: (catalogs.materialTypes ?? []).map(({ code, name }) => ({ code, description: name })),
		site: sites.map((site) => ({ code: site.id, label: site.name, keywords: site.code })),
	};
	const errors = groups.Destinatario || groups["Custom Broker"] ? contactErrors(watch()) : undefined;
	const boxes = watch("boxes");
	const weights = index === undefined ? undefined : boxWeights(watch("lines"), boxes)[index];
	const issue = (index !== undefined && weights ? weightIssue(boxes[index], weights.net, index) : undefined) ?? savedIssue;
	const siteId = watch("siteId");
	const canPack = sites.some((site) => site.id === siteId && site.canPack);
	return (
		<>
			{Object.entries(groups).map(([title, group]) => (
				<fieldset key={title} className={s.section}>
					<legend>{title}</legend>
					<div className={s.grid}>
						{group === lineFields.Dettaglio ? (
							<MaterialDetail path={prefix.slice(0, -1) as `lines.${number}`}/>
						) : Object.entries(group).map(([key, [label, type, unit]]) => {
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
								const [hint, kind, detailUnit] = group[detail];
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
												pending={pending.has(name)}
												placeholder="Seleziona"
												entries={options.choice}
												value={String(value || "")}
												onSelect={(code) => {
													setValue(name, code, { shouldDirty: true });
													if (code === "No") clearDetail();
												}}
											/>
										)}
										<Measure unit={detailUnit}>
											<input
												type="text"
												{...register(detailName)}
												disabled={type === "check" ? !value : value === "No"}
												aria-label={hint}
												data-pending={pending.has(detailName) || undefined}
												placeholder={hint}
												inputMode={kind === "decimal" ? "decimal" : undefined}
												aria-invalid={missing.has(detailName) || invalid || undefined}
												aria-describedby={invalid ? "field-error" : undefined}
											/>
										</Measure>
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
							const error = errors?.[key as keyof ReturnType<typeof contactErrors>];
							const invalid = issue?.name === name;
							const caption = index === undefined || type === "packaging" ? label : label + " " + (index + 1);
							if (options[type]) {
								const description = type === "currency" ? "currencyName" : type === "incoterms" ? "incotermsName" : undefined;
								return (
									<CatalogPicker
										key={name}
										name={name}
										label={caption}
										pending={pending.has(name)}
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
							if (weights && index !== undefined && (key === "net" || key === "gross" || key === "tare")) {
								return (
									<label key={name}>
										{label}
										<Measure unit={unit}>
											<input
												name={name}
												aria-label={caption}
												inputMode="decimal"
												readOnly={key === "net"}
												value={weights[key]}
												aria-invalid={missing.has(name) || invalid || undefined}
												aria-describedby={invalid ? "field-error" : undefined}
												onChange={(event) => {
													if (key === "net") return;
													const other = key === "tare" ? "gross" : "tare";
													setValue(`boxes.${index}.${other}`, "", { shouldDirty: true });
													setValue(`boxes.${index}.${key}`, event.target.value, { shouldDirty: true });
												}}
											/>
										</Measure>
										{invalid && <span className={s.fieldError} id="field-error">{issue.message}</span>}
									</label>
								);
							}
							const input = {
								...register(name),
								title: error || undefined,
								"data-pending": pending.has(name) || undefined,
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
										<Measure unit={unit}>
											<input
												{...input}
												aria-label={caption}
												readOnly={key === "mem" ? !canPack : key === "address" && !!watch("recipientAddressId")}
												type={key === "email" ? "email" : type === "date" ? "date" : "text"}
												inputMode={type === "decimal" ? "decimal" : undefined}
											/>
										</Measure>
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

export function contentWeight (lines: Line[], contents: Box["contents"]) {
	return total(lines.filter(({ id }) => contents[id]).map(({ id, unitWeight }) => product(unitWeight, contents[id])));
}

// Keep the operator's input verbatim while typing. Saved pairs use tare as the fixed packaging weight.
export function boxWeights (lines: Line[], boxes: Box[]) {
	const children = new Map<string, Box[]>();
	for (const box of boxes) {
		if (!box.parentId) continue;
		const group = children.get(box.parentId) ?? [];
		group.push(box);
		children.set(box.parentId, group);
	}
	const results = new Map<Box, ReturnType<typeof resolveWeights>>();

	function calculate (box: Box): ReturnType<typeof resolveWeights> {
		const saved = results.get(box);
		if (saved) return saved;
		const nested = children.get(box.id);
		const weight = nested
			? total(nested.map((child) => numberOf(calculate(child).gross)))
			: contentWeight(lines, box.contents);
		const result = resolveWeights(box, weight);
		results.set(box, result);
		return result;
	}

	return boxes.map(calculate);
}

function resolveWeights (box: Box, weight: Big | null) {
	const net = weight ? display(weight) : "";
	const tare = numberOf(box.tare);
	const gross = numberOf(box.gross);
	if (box.tare) return { net, tare: box.tare, gross: weight && tare?.gte(0) ? display(weight.plus(tare)) : "" };
	return {
		net,
		gross: box.gross || "",
		tare: weight && gross && gross.gte(weight) ? display(gross.minus(weight)) : ""
	};
}

export function boxTitle (box: Box, index: number) {
	return box.boxId?.trim() || "Collo " + (index + 1);
}

function weightIssue (box: Box, calculatedNet: string, index: number): Issue | undefined {
	const name = "boxes." + index + ".";
	const prefix = boxTitle(box, index) + " · ";
	if (box.tare) {
		if (!numberOf(box.tare)?.gte(0)) return {
			name: name + "tare",
			message: prefix + "La tara deve essere un numero non negativo."
		};
	} else if (box.gross) {
		const gross = numberOf(box.gross);
		const net = numberOf(calculatedNet);
		if (!gross?.gte(0)) return {
			name: name + "gross",
			message: prefix + "Il lordo deve essere un numero non negativo."
		};
		if (net && gross.lt(net)) return {
			name: name + "gross",
			message: prefix + "Il peso lordo non può essere inferiore al netto di " + display(net) + " kg."
		};
	}
}

export function weightError ({ lines, boxes }: Values) {
	const weights = boxWeights(lines, boxes);
	for (const [index, box] of boxes.entries()) {
		const issue = weightIssue(box, weights[index].net, index);
		if (issue) return issue;
	}
}

export function packed (boxes: Box[], id: string, except?: number) {
	return boxes.reduce(
		(sum, b, i) => (i === except ? sum : sum.plus(numberOf(b.contents[id]) ?? 0)),
		new Big(0),
	);
}

export function readyToConsolidate (lines: Line[], boxes: Box[]) {
	return lines.length > 0 && boxes.length > 0 && boxes.every((box) => box.mem?.trim()) &&
		lines.every((line) => {
			const quantity = numberOf(line.quantity);
			return quantity && quantity.gt(0) && packed(boxes, line.id).eq(quantity);
		});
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
				boxTitle(b, index) + ", riga " + (i + 1) + " · " + (l.code || l.description || "Merce");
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
