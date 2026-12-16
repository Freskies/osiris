import { ListView } from "../../shared/list/ListView";
import type { useColumnFilters } from "../../shared/list/useColumnFilters";
import type { Values } from "./DraftFields";
import { packed } from "../../shared/packing/model";
import { display, product, quantityLabel } from "../../shared/decimal";
import app from "../../App.module.css";
import styles from "./Shipment.module.css";

type ListProps = {
	filters: ReturnType<typeof useColumnFilters>;
	open: (index: number) => void;
};

export function Materials ({ lines, boxes, filters, open }: Pick<Values, "lines" | "boxes"> & ListProps) {
	const rows = lines.map((line, i) => ({
		line,
		title: line.code || "Materiale " + (i + 1),
		assigned: display(packed(boxes, line.id)),
		cost: display(product(line.unitValue, line.quantity)),
	}));
	return (
		<ListView
			label="Merce"
			rows={rows}
			rowKey={({ line }) => line.id}
			filters={filters}
			openRow
			empty={<p className={app.empty}>{filters.active ? "Nessun risultato." : "Nessun materiale inserito."}</p>}
			columns={[
				{
					key: "quantity",
					label: "Quantità",
					width: 120,
					kind: "number",
					value: ({ line }) => line.quantity,
					render: ({ line }) => quantityLabel(line.quantity, line.unit),
				},
				{
					key: "material",
					label: "Materiale",
					width: 195,
					rowHeader: true,
					value: ({ title, line }) => (title + " " + line.description).trim(),
					render: ({ title, line }, index) => (
						<>
							<button className={styles.materialCode} type="button" onClick={() => open(index)}>
								{title}
							</button>
							{line.description && <em>{line.description}</em>}
						</>
					),
				},
				{ key: "lot", label: "Batch", width: 115, value: ({ line }) => line.lot },
				{
					key: "assigned",
					label: "Nei colli",
					width: 115,
					kind: "number",
					value: (row) => row.assigned,
					render: ({ assigned, line }) => quantityLabel(assigned, line.unit),
				},
				{ key: "cost", label: "Valore totale", width: 140, kind: "number", value: (row) => row.cost },
			]}
		/>
	);
}
