import { useContext, useState } from "react";
import { useFormContext } from "react-hook-form";
import { numberOf } from "../../shared/decimal";
import { ListView } from "../../shared/list/ListView";
import { DraftContext, display, packed, product, quantityLabel, total, type Values } from "./DraftFields";
import app from "../../App.module.css";
import s from "./Shipment.module.css";

export function Contents ({ index, disabled }: { index: number; disabled: boolean }) {
	const { issue } = useContext(DraftContext);
	const { watch, setValue } = useFormContext<Values>();
	const { lines, boxes } = watch();
	const box = boxes[index];
	const [editing, setEditing] = useState("");
	const rows = lines.map((line, i) => {
		const elsewhere = packed(boxes, line.id, index);
		const value = box.contents[line.id] ?? "";
		const qty = numberOf(value);
		const left = numberOf(line.quantity)
			?.minus(elsewhere)
			.minus(qty ?? 0);
		const name = "boxes." + index + ".contents." + line.id;
		const invalid = issue?.name === name || (!!value && (!qty?.gt(0) || !left || left.lt(0)));
		const title = i + 1 + " · " + (line.code || line.description || "Materiale");
		return { line, i, title, name, invalid, value, elsewhere: display(elsewhere), left: display(left) };
	});
	const weight = total(
		lines.filter((l) => box.contents[l.id]).map((l) => product(l.unitWeight, box.contents[l.id])),
	);

	function calculate () {
		if (!weight) return;
		const tare = numberOf(box.tare);
		setValue(`boxes.${index}.net`, display(weight), { shouldDirty: true });
		setValue(`boxes.${index}.gross`, tare ? display(weight.plus(tare)) : "", { shouldDirty: true });
	}

	function assign (id: string, value: string) {
		const contents = { ...box.contents };
		if (value) contents[id] = value;
		else delete contents[id];
		setValue(`boxes.${index}.contents`, contents, { shouldDirty: true });
	}

	return (
		<div className={s.contents}>
			<h2>Dettaglio contenuto</h2>
			{!lines.length ? (
				<p>Aggiungi prima la merce nella scheda Merce.</p>
			) : (
				<>
					<p>Indica la quantità da inserire nel collo. Svuota il campo per dissociarla.</p>
					<ListView
						label="Dettaglio contenuto"
						rows={rows}
						rowKey={({ line }) => line.id}
						keepVisible={({ line, invalid }) => invalid || editing === line.id}
						columns={[
							{
								key: "material",
								label: "Materiale",
								width: 190,
								rowHeader: true,
								value: ({ title, line }) =>
									title + (line.code && line.description ? " " + line.description : ""),
								render: ({ title, line }) => (
									<>
										{title}
										<em>{line.code && line.description}</em>
									</>
								),
							},
							{
								key: "weight",
								label: "Peso unit. (kg)",
								width: 145,
								kind: "number",
								value: ({ line }) => line.unitWeight,
							},
							{
								key: "quantity",
								label: "Totale",
								width: 95,
								kind: "number",
								value: ({ line }) => line.quantity,
								render: ({ line }) => quantityLabel(line.quantity, line.unit),
							},
							{
								key: "elsewhere",
								label: "Altri colli",
								width: 110,
								kind: "number",
								value: (row) => row.elsewhere,
								render: ({ elsewhere, line }) => quantityLabel(elsewhere, line.unit),
							},
							{
								key: "assigned",
								label: "In questo collo",
								width: 150,
								kind: "number",
								value: (row) => row.value,
								render: ({ line, i, name, value, invalid }) => (
									<input
										disabled={disabled}
										inputMode="decimal"
										name={name}
										value={value}
										onFocus={() => setEditing(line.id)}
										onBlur={() => setEditing("")}
										aria-label={"Quantità nel collo per riga " + (i + 1)}
										aria-invalid={invalid}
										aria-describedby={issue?.name === name ? "draft-error" : undefined}
										onChange={(e) => assign(line.id, e.target.value)}
									/>
								),
							},
							{
								key: "left",
								label: "Residuo",
								width: 100,
								kind: "number",
								value: (row) => row.left,
								render: ({ left, line }) => quantityLabel(left, line.unit),
							},
						]}
					/>
					<div className={s.summary}>
						Peso del contenuto (kg) <strong>{display(weight)}</strong>
						<button type="button" className={app.outline} disabled={disabled || !weight} onClick={calculate}>
							Calcola da contenuto
						</button>
					</div>
				</>
			)}
		</div>
	);
}
