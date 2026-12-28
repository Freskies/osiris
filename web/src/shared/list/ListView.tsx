import filterStyles from "./ColumnFilters.module.css";
import { type Key, type ReactNode, useEffect, useRef, useState } from "react";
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

// Keep measured table sections as spacers. Rows may wrap and have different heights.
function RowBlock ({ virtual, children, span }: {
	virtual: boolean;
	children: () => ReactNode;
	span: number;
}) {
	const body = useRef<HTMLTableSectionElement>(null);
	const [height, setHeight] = useState(0);
	const [focused, setFocused] = useState(false);
	useEffect(() => {
		const element = body.current;
		if (!element || !virtual || focused) return;
		const observer = new IntersectionObserver(([entry]) => {
			setHeight(entry.isIntersecting ? 0 : entry.boundingClientRect.height);
		}, { rootMargin: "1000px 0px" });
		observer.observe(element);
		return () => observer.disconnect();
	}, [virtual, focused]);
	return (
		<tbody ref={body} onFocus={() => setFocused(true)}
		       onBlur={(event) => {if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);}}>
		{virtual && height > 0 && !focused ?
			<tr aria-hidden="true">
				<td colSpan={span} style={{ height, padding: 0, border: 0 }}/>
			</tr> : children()}
		</tbody>
	);
}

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
		cells: remote ? {} : Object.fromEntries(columns.map((col) => [col.key, col.value(row, index)])),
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

	function renderRows (from: number, to: number) {
		return visible.slice(from, to).map(({ row, index, cells }) => (
			<tr key={rowKey(row)} aria-rowindex={remote ? index + 2 : undefined}
			    className={openRow === true ? s.openRow : openRow ? s.clickable : undefined}
			    onClick={typeof openRow === "function" ? (event) => {
				    if (event.target instanceof Element && !event.target.closest("button, a, input, select, textarea")) {
					    openRow(row);
				    }
			    } : undefined}>
				{columns.map((col) => {
					const raw = remote ? col.value(row, index) : cells[col.key];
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
		));
	}

	return (
		<>
			<div className={s.scroll} tabIndex={0} role="region" aria-label={label}>
				<table aria-label={label} aria-busy={remote?.busy} aria-rowcount={remote ? total + 1 : undefined}
				       className={s.table} style={{ minWidth }}>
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
					{remote ? Array.from({ length: Math.ceil(visible.length / 50) }, (_, i) => (
						<RowBlock key={rowKey(visible[i * 50].row)}
						          virtual={visible.length > 250 && (i + 1) * 50 <= visible.length} span={widths.length}>
							{() => renderRows(i * 50, i * 50 + 50)}
						</RowBlock>
					)) : <tbody>{renderRows(0, visible.length)}</tbody>}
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
