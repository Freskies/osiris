import filterStyles from "./ColumnFilters.module.css";
import type { Key, ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ColumnFilter, type OptionsRequest } from "./ColumnFilters";
import { useColumnFilters, type Filter } from "./useColumnFilters";
import s from "./ListView.module.css";

type Cell = string | number | boolean | null | undefined;
export type Column<Row> = {
	key: string;
	label: string;
	width: number;
	kind?: "text" | "number" | "date";
	value: (row: Row, index: number) => Cell;
	render?: (row: Row, index: number) => ReactNode;
	optionLabel?: (item: string) => string;
	rowHeader?: boolean;
};

type Page = {
	offset: number;
	size: number;
	onChange: (offset: number) => void;
	unit: string;
	actions?: ReactNode;
};

type FilterState = ReturnType<typeof useColumnFilters>;
type Remote = {
	total: number;
	busy: boolean;
	options: (field: string, others: Record<string, Filter>) => OptionsRequest;
};

type Props<Row> = {
	label: string;
	columns: Column<Row>[];
	rows: Row[];
	rowKey: (row: Row) => Key;
	page?: Page;
	actions?: (row: Row) => ReactNode;
	keepVisible?: (row: Row) => boolean;
	openRow?: boolean;
	empty?: ReactNode;
} & ({ remote: Remote; filters: FilterState } | { remote?: undefined; filters?: FilterState });

export function ListView<Row> ({
											 label,
											 columns,
											 rows,
											 rowKey,
											 filters,
											 page,
											 remote,
											 actions,
											 keepVisible,
											 openRow,
											 empty,
										 }: Props<Row>) {
	const local = useColumnFilters();
	const state = filters ?? local;
	const widths = columns.map((col) => col.width);
	if (actions) widths.push(72);
	const minWidth = widths.reduce((sum, width) => sum + width, 0);
	// The original index is also the field path in an editable list.
	const records = rows.map((row, index) => ({
		row,
		index,
		cells: Object.fromEntries(columns.map((col) => [col.key, col.value(row, index)])),
	}));
	const matches = remote
		? records
		: records.filter(({ row, cells }) => keepVisible?.(row) || state.matches(cells));
	const total = remote?.total ?? matches.length;
	const start = !page
		? 0
		: remote
			? page.offset
			: Math.min(page.offset, Math.max(0, Math.ceil(total / page.size) - 1) * page.size);
	const visible = page && !remote ? matches.slice(start, start + page.size) : matches;

	function header ({ key, label, kind = "text", optionLabel }: Column<Row>) {
		const { [key]: value, ...others } = state.values;
		const source =
			kind !== "text"
				? kind
				: remote
					? remote.options(key, others)
					: () =>
						records
							.filter(({ cells }) => state.matches(cells, key))
							.map(({ cells }) => String(cells[key] ?? ""));
		return (
			<th className={filterStyles.column} key={key} scope="col">
				<ColumnFilter
					label={label}
					source={source}
					value={value}
					apply={(next) => {
						state.apply(key, next);
						page?.onChange(0);
					}}
					format={optionLabel}
				/>
			</th>
		);
	}

	return (
		<>
			<div className={s.scroll} tabIndex={0} role="region" aria-label={label}>
				<table aria-label={label} aria-busy={remote?.busy} className={s.table} style={{ minWidth }}>
					<colgroup>
						{widths.map((width, i) => (
							<col key={i} style={{ width: (100 * width) / minWidth + "%" }}/>
						))}
					</colgroup>
					<thead>
					<tr>
						{columns.map(header)}
						{actions && <th aria-label="Azioni"/>}
					</tr>
					</thead>
					<tbody>
					{visible.map(({ row, index, cells }) => (
						<tr key={rowKey(row)} className={openRow ? s.openRow : undefined}>
							{columns.map((col) => {
								const raw = cells[col.key];
								const content = col.render
									? col.render(row, index)
									: raw === "" || raw == null
										? "—"
										: String(raw);
								return col.rowHeader ? (
									<th key={col.key} scope="row">
										{content}
									</th>
								) : (
									<td key={col.key}>{content}</td>
								);
							})}
							{actions && <td>{actions(row)}</td>}
						</tr>
					))}
					</tbody>
				</table>
			</div>
			{!visible.length && (empty === undefined ? <p>Nessun risultato.</p> : empty)}
			{page && (
				<footer>
					<span>
						{(!remote || start > 0) &&
							(total ? start + 1 : 0) + "–" + Math.min(total, start + page.size) + " di "}
						{total} {page.unit}
					</span>
					{(!remote || start > 0 || total > page.size) && (
						<>
							<button
								type="button"
								aria-label="Pagina precedente"
								disabled={!start}
								onClick={() => page.onChange(start - page.size)}
							>
								<ChevronLeft/>
							</button>
							<b>{start / page.size + 1}</b>
							<button
								type="button"
								aria-label="Pagina successiva"
								disabled={start + page.size >= total}
								onClick={() => page.onChange(start + page.size)}
							>
								<ChevronRight/>
							</button>
						</>
					)}
					{page.actions}
				</footer>
			)}
		</>
	);
}
