import filterStyles from "./ColumnFilters.module.css";
import { type Key, type ReactNode, useEffect, useRef } from "react";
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

type FilterState = ReturnType<typeof useColumnFilters>;
type Remote = {
	total: number;
	busy: boolean;
	loadMore?: () => void;
	options: (field: string, others: Record<string, Filter>) => OptionsRequest;
};

type Props<Row> = {
	label: string;
	columns: Column<Row>[];
	rows: Row[];
	rowKey: (row: Row) => Key;
	unit?: string;
	actions?: (row: Row) => ReactNode;
	keepVisible?: (row: Row) => boolean;
	openRow?: boolean | ((row: Row) => void);
	actionsWidth?: number;
	empty?: ReactNode;
} & ({ remote: Remote; unit: string; filters: FilterState } | { remote?: undefined; filters?: FilterState });

export function ListView<Row> ({
	                               label,
	                               columns,
	                               rows,
	                               rowKey,
	                               filters,
	                               unit,
	                               remote,
	                               actions,
	                               keepVisible,
	                               openRow,
	                               actionsWidth = 72,
	                               empty,
										 }: Props<Row>) {
	const local = useColumnFilters();
	const state = filters ?? local;
	const widths = columns.map((col) => col.width);
	if (actions) widths.push(actionsWidth);
	const minWidth = widths.reduce((sum, width) => sum + width, 0);
	// The original index is also the field path in an editable list.
	const records = rows.map((row, index) => ({
		row,
		index,
		cells: Object.fromEntries(columns.map((col) => [col.key, col.value(row, index)])),
	}));
	const visible = remote
		? records
		: records.filter(({ row, cells }) => keepVisible?.(row) || state.matches(cells));
	const total = remote?.total ?? visible.length;
	const end = useRef<HTMLElement>(null);
	const loadMore = remote?.loadMore;
	useEffect(() => {
		if (!loadMore || !end.current) return;
		const observer = new IntersectionObserver(([entry]) => {
			if (entry.isIntersecting) loadMore();
		}, { rootMargin: "0px 0px 250px" });
		observer.observe(end.current);
		return () => observer.disconnect();
	}, [loadMore, rows.length]);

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
					apply={(next) => state.apply(key, next)}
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
						<tr key={rowKey(row)} className={openRow === true ? s.openRow : openRow ? s.clickable : undefined}
						    onClick={typeof openRow === "function" ? (event) => {
							    if (event.target instanceof Element && !event.target.closest("button, a, input, select, textarea")) {
								    openRow(row);
							    }
						    } : undefined}>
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
			{unit && (
				<footer ref={end}>
					<span>{total} {unit}</span>
					{remote?.busy && visible.length > 0 && <span role="status">Caricamento…</span>}
				</footer>
			)}
		</>
	);
}
