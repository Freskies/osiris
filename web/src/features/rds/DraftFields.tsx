import { numberOf, display, product } from "../../shared/decimal";
import { type Box, dimensionErrors, normalizeBoxes, packed } from "../../shared/packing/model";
import {
	type Groups,
	type Fields,
	type Merge,
	type AuditData,
	type Issue,
	defaults
} from "../../shared/practice/fieldTypes";
import { BasicField, PairedField, Measure } from "../../shared/practice/Fields";
import { createContext, useContext } from "react";
import { useFormContext, type FieldPath } from "react-hook-form";
import { headerFields, commonFields, lineFields, approverFields } from "./fields";
import type { Catalogs, Row, Site, Unit } from "./types";
import { PartyPicker, type PartyField } from "./PartyPicker";
import type { CountryCode } from "libphonenumber-js/max";
import { contactErrors, phoneFields } from "./contacts";
import { MaterialPicker } from "./MaterialPicker";
import { CountryField, PhoneField } from "./RecipientFields";
import { CatalogPicker, type Entry } from "../../shared/catalog/CatalogPicker";
import s from "../../shared/practice/Fields.module.css";

type Line = Merge<Fields<typeof lineFields>> & Fields<typeof commonFields> & AuditData & { id: string };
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
	canDispatch?: boolean;
	canCancelConsolidated?: boolean;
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
			if (parent === "xray" ? enabled !== "No" : !enabled || enabled === "No") continue;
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
				const label = key === "dangerousWeight" ? lineFields["Specifiche trasporto"][key][0] : lineFields.Dettaglio[key][0];
				if (!number) errors.push({
					name,
					message: "Merce " + (i + 1) + " · " + label + " · Inserisci un numero, ad esempio 2,5."
				});
				else if (key === "unitWeight" && number.lt(0)) {
					errors.push({ name, message: "Merce " + (i + 1) + " · Il peso unitario non può essere negativo." });
				}
			}
		}
	}
	return errors.concat(dimensionErrors(boxes));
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
		boxes: normalizeBoxes(row.boxes),
		approvers: (row.approvers ?? []).flatMap((person, i, rows) =>
			i && person.sequence !== rows[i - 1].sequence ? [separator, person] : [person],
		),
	};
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
};

const detailParents = new Map(Object.entries(pairedFields).map(([field, detail]) => [detail, field]));

export function GroupsForm ({
	                            groups,
	                            prefix = "",
	                            sites = [],
	                         }: {
	groups: Groups;
	prefix?: string;
	sites?: Site[];
}) {
	const { missing, pending } = useContext(MissingContext);
	const { catalogs, issue } = useContext(DraftContext);
	const { watch, setValue } = useFormContext<Values>();
	const options: Record<string, Entry[]> = {
		incoterms: (catalogs.incoterms ?? []).map(({ code, name }) => ({ code, description: name })),
		currency: (catalogs.currencies ?? []).map(({ code, name }) => ({ code, description: name })),
		porto: (catalogs.porto ?? []).map(({ code, name }) => ({ code, label: name })),
		kind: (catalogs.kinds ?? []).map(({ code, name }) => ({ code, label: name })),
		choice: (catalogs.choices ?? []).map(({ code, name }) => ({ code, label: name })),
		materialType: (catalogs.materialTypes ?? []).map(({ code, name }) => ({ code, description: name })),
		site: sites.map((site) => ({ code: site.id, label: site.name, keywords: site.code })),
	};
	const errors = groups.Destinatario || groups["Custom Broker"] ? contactErrors(watch()) : undefined;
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
								return <PairedField key={name} name={name} label={label} type={type}
								                    showDetailFor={key === "xray" ? "No" : undefined}
								                    detailName={prefix + detail} detail={group[detail]} choices={options.choice}
								                    missing={missing} pending={pending} issue={issue}/>;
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
							if (options[type]) {
								const description = type === "currency" ? "currencyName" : type === "incoterms" ? "incotermsName" : undefined;
								return (
									<CatalogPicker
										key={name}
										name={name}
										label={label}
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
							return <BasicField key={name} name={name} label={label} type={type} unit={unit}
							                   readOnly={key === "address" && !!watch("recipientAddressId")} error={error}
							                   missing={missing} pending={pending} issue={issue}/>;
						})}
					</div>
				</fieldset>
			))}
		</>
	);
}


export function readyToConsolidate (lines: Line[], boxes: Box[]) {
	return lines.length > 0 && boxes.length > 0 && boxes.every((box) => box.mem?.trim()) &&
		lines.every((line) => {
			const quantity = numberOf(line.quantity);
			return quantity && quantity.gt(0) && packed(boxes, line.id).eq(quantity);
		});
}
