import { useEffect, useRef, useState } from "react";
import { useFormContext } from "react-hook-form";
import { ListView } from "../list/ListView";
import { contentWeight, packed, type PackingDraft } from "./model";
import type { Issue } from "../practice/fieldTypes";
import { numberOf, display, product, quantityLabel } from "../decimal";
import app from "../../App.module.css";
import fields from "../practice/Fields.module.css";
import s from "./Packing.module.css";

export function Contents ({ index, disabled, toolbar, issue }: {
	index: number;
	issue?: Issue;
	disabled: boolean;
	toolbar?: (manage: React.ReactNode) => React.ReactNode;
}) {
	const { watch, setValue } = useFormContext<PackingDraft>();
	const { lines, boxes } = watch();
	const box = boxes[index];
	const dialog = useRef<HTMLDialogElement>(null);
	const leave = useRef<HTMLDialogElement>(null);
	const [open, setOpen] = useState(false);
	const [editing, setEditing] = useState("");
	const [contents, setContents] = useState<Record<string, string>>({});

	useEffect(() => {
		if (open) dialog.current?.showModal();
	}, [open]);

	function close () {
		leave.current?.close();
		dialog.current?.close();
	}

	function requestClose () {
		if (lines.some(({ id }) => contents[id] !== box.contents[id])) leave.current?.showModal();
		else close();
	}

	function begin () {
		setContents({ ...box.contents });
		setEditing("");
		setOpen(true);
	}

	function assign (id: string, value: string) {
		setContents((current) => {
			const next = { ...current };
			if (value) next[id] = value;
			else delete next[id];
			return next;
		});
	}

	const rows = lines.map((line, i) => {
		const elsewhere = packed(boxes, line.id, index);
		const value = contents[line.id] ?? "";
		const qty = numberOf(value);
		const available = numberOf(line.quantity)?.minus(elsewhere);
		const left = available?.minus(qty ?? 0);
		const name = "boxes." + index + ".contents." + line.id;
		const invalid = !!value && (!qty?.gt(0) || !available || qty.gt(available));
		const title = i + 1 + " · " + (line.code || line.description || "Materiale");
		return { line, i, title, name, invalid, value, available, left: display(left) };
	});
	const invalid = rows.find((row) => row.invalid);
	const weight = contentWeight(lines, contents);
	const assigned = rows.filter(({ line }) => box.contents[line.id]).map((row) => ({
		...row,
		net: display(product(row.line.unitWeight, box.contents[row.line.id])),
	}));

	function confirm () {
		if (disabled || invalid) return;
		setValue(`boxes.${index}.contents`, contents, { shouldDirty: true });
		close();
	}

	function saveShortcut (event: React.KeyboardEvent) {
		if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
		event.preventDefault();
		event.stopPropagation();
		if (!event.repeat) confirm();
	}

	const table = <>
		{!assigned.length && <p>Nessuna merce assegnata</p>}
		{assigned.length > 0 && <ListView
			label="Merce assegnata al collo"
			rows={assigned}
			rowKey={({ line }) => line.id}
			columns={[
				{ key: "material", label: "Materiale", width: 180, rowHeader: true, value: ({ title }) => title },
				{ key: "description", label: "Descrizione", width: 260, value: ({ line }) => line.description },
				{
					key: "quantity",
					label: "Quantità",
					width: 110,
					kind: "number",
					value: ({ line }) => box.contents[line.id],
					render: ({ line }) => quantityLabel(box.contents[line.id], line.unit),
				},
				{
					key: "unitWeight",
					label: "Peso unitario",
					width: 150,
					kind: "number",
					value: ({ line }) => line.unitWeight,
					render: ({ line }) => quantityLabel(line.unitWeight, "kg"),
				},
				{
					key: "weight",
					label: "Peso netto",
					width: 145,
					kind: "number",
					value: ({ net }) => net,
					render: ({ net }) => quantityLabel(net, "kg"),
				},
			]}
		/>}
	</>;
	if (!toolbar) return <div className={s.contents}>{table}</div>;

	return <>
		{toolbar(<button type="button" className={app.outline} disabled={disabled || !lines.length} onClick={begin}>
			Gestisci merce
		</button>)}
		<fieldset className={fields.section + " " + fields.divided + " " + s.contents}>
			<legend>Contenuto</legend>
			{table}
		</fieldset>
		{open && <dialog className={s.contentsDialog} ref={dialog} aria-labelledby="contents-title" onCancel={(event) => {
			event.preventDefault();
			requestClose();
		}} onClick={(event) => {
			if (event.target !== event.currentTarget) return;
			const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
			if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) requestClose();
		}} onClose={() => setOpen(false)} onKeyDown={saveShortcut}>
			<h2 id="contents-title">Merce nel collo</h2>
			<ListView
				label="Contenuto del collo"
				rows={rows}
				rowKey={({ line }) => line.id}
				keepVisible={({ line, invalid }) => invalid || editing === line.id}
				columns={[
					{
						key: "material",
						label: "Materiale",
						width: 190,
						rowHeader: true,
						value: ({ title, line }) => title + (line.code && line.description ? " " + line.description : ""),
						render: ({ title, line }) => <>{title}<em>{line.code && line.description}</em></>,
					},
					{
						key: "selected",
						label: "Inserisci",
						width: 90,
						value: ({ value }) => value,
						render: ({ line, value, available }) => <input type="checkbox"
						                                               aria-label={"Inserisci " + (line.code || line.description || "materiale")}
						                                               checked={!!value}
						                                               disabled={disabled || (!value && !available?.gt(0))}
						                                               onChange={(event) => assign(line.id, event.target.checked ? display(available) : "")}/>,
					},
					{
						key: "quantity",
						label: "Nel collo",
						width: 145,
						kind: "number",
						value: ({ value }) => value,
						render: ({ line, i, name, value, invalid: rowInvalid }) => <input disabled={disabled || !value}
						                                                                  inputMode="decimal"
						                                                                  name={name} value={value}
						                                                                  onFocus={() => setEditing(line.id)}
						                                                                  onBlur={() => setEditing("")}
						                                                                  aria-label={"Quantità nel collo per riga " + (i + 1)}
						                                                                  aria-invalid={rowInvalid || issue?.name === name}
						                                                                  onChange={(event) => assign(line.id, event.target.value)}/>,
					},
					{
						key: "available",
						label: "Disponibile",
						width: 110,
						kind: "number",
						value: ({ available }) => display(available),
						render: ({ available, line }) => quantityLabel(display(available), line.unit),
					},
					{
						key: "left",
						label: "Residuo",
						width: 100,
						kind: "number",
						value: ({ left }) => left,
						render: ({ left, line }) => quantityLabel(left, line.unit),
					},
				]}
			/>
			<div className={fields.summary}>
				<span>Peso del contenuto <strong>{quantityLabel(display(weight), "kg")}</strong></span>
				<div className={s.contentsActions}>
					<button type="button" onClick={requestClose}>Annulla</button>
					<button type="button" className={app.primary} disabled={disabled || !!invalid}
					        onClick={confirm}>Conferma
					</button>
				</div>
			</div>
			{invalid &&
				<p className={fields.fieldError} role="alert">{invalid.title}: inserisci una quantità positiva entro il
					disponibile.</p>}
		</dialog>}
		<dialog ref={leave} className={s.contentsDialog} aria-labelledby="save-contents-title" onKeyDown={saveShortcut}>
			<h2 id="save-contents-title">Salvare le modifiche al contenuto nella bozza?</h2>
			{invalid && <p role="alert">Correggi la quantità di {invalid.title} prima di salvare.</p>}
			<div className={s.contentsActions}>
				<button type="button" onClick={() => leave.current?.close()}>Continua a modificare</button>
				<button type="button" className={app.outline} onClick={close}>Esci senza salvare</button>
				<button type="button" className={app.primary} disabled={disabled || !!invalid} onClick={confirm}>Salva
				</button>
			</div>
		</dialog>
	</>;
}
