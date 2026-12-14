import { numberOf } from "../../shared/decimal";
import { createContext, useContext } from "react";
import Big from "big.js";
import { useFormContext, type FieldPath } from "react-hook-form";
import { headerFields, commonFields, lineFields, boxFields, approverFields } from "./fields";
import type { Row, Site, Unit } from "./types";
import { PartyPicker, type PartyField } from "./PartyPicker";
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
	approvers: Fields<typeof approverFields>[];
};
export type RecordData = Values & Row & AuditData;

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
export const DraftContext = createContext<{ units: Unit[]; issue?: Issue }>({ units: [] });

export function quantityLabel (value: string, unit: string) {
	return !value ? "—" : !unit || unit === "NR" ? value : value + " " + unit;
}

export function serverIssue (data: Values, fields?: Record<string, string>): Issue | undefined {
	if (!fields) return;
	const entry = Object.entries(fields)[0];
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
	return {
		...header,
		siteId: row.siteId,
		lines: row.lines.map((line) => ({ ...emptyLine, ...line })),
		boxes: row.boxes ?? [],
		approvers: row.approvers ?? [],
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
	const { units, issue } = useContext(DraftContext);
	const { register, watch } = useFormContext<Values>();
	return (
		<>
			{Object.entries(groups).map(([title, group]) => (
				<fieldset key={title} className={s.section}>
					<legend>{title}</legend>
					<div className={s.grid}>
						{Object.entries(group).map(([key, [label, type]]) => {
							const name = (prefix + key) as FieldPath<Values>;
							if (key === "inspectionNotes") return null;
							if (key === "inspection") {
								return (
									<div key={key} className={s.inspectionRow}>
										<label className={s.check}>
											<input type="checkbox" {...register("inspection")} />
											{label}
										</label>
										<input
											type="text"
											{...register("inspectionNotes")}
											disabled={!watch("inspection")}
											aria-label={group.inspectionNotes[0]}
											placeholder={group.inspectionNotes[0]}
										/>
									</div>
								);
							}
							if (type === "party") {
								return <PartyPicker key={key} name={key as PartyField} label={label}/>;
							}
							const invalid = issue?.name === name;
							const input = {
								...register(name),
								"aria-invalid": invalid || undefined,
								"aria-describedby": invalid ? "field-error" : undefined,
							};
							const current = type === "site" || type === "unit" ? String(watch(name) ?? "") : "";
							const caption = index === undefined ? label : label + " " + (index + 1);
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
									{type === "unit" ? (
										<select {...input} aria-label={caption}>
											{current && !units.some((u) => u.code === current) && (
												<option value={current}>
													{current}
													{units.length ? " (precedente)" : ""}
												</option>
											)}
											{units.map((u) => (
												<option key={u.code} value={u.code}>
													{u.code} · {u.label}
												</option>
											))}
										</select>
									) : type === "area" ? (
										<textarea rows={2} {...input} />
									) : type === "site" || type === "choice" || type === "kind" ? (
										<select {...input} aria-label={caption}>
											<option value="">Seleziona</option>
											{type === "site" ? (
												<>
													{current && !sites.some((site) => site.id === current) && (
														<option value={current}>{current} (precedente)</option>
													)}
													{sites.map((site) => (
														<option key={site.id} value={site.id}>
															{site.name}
														</option>
													))}
												</>
											) : (
												(type === "kind" ? ["Nazionale", "Internazionale"] : ["Sì", "No"]).map((text) => (
													<option key={text}>{text}</option>
												))
											)}
										</select>
									) : (
										<input
											{...input}
											aria-label={caption}
											type={type === "date" ? "date" : "text"}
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
