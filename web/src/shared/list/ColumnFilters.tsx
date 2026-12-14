import { numberOf } from "../decimal";
import { useId, useMemo, useRef, useState } from "react";
import { Check, Funnel, Search } from "lucide-react";
import { useCustom } from "@refinedev/core";
import s from "./ColumnFilters.module.css";

import type { Filter, Range } from "./useColumnFilters";

export type OptionsRequest = {
	url: string;
	method: "get" | "post";
	config: { query?: Record<string, string>; payload?: Record<string, Filter> };
};
type TextSource = (() => string[]) | OptionsRequest;
type Apply = (filter?: Filter) => void;

export function ColumnFilter ({
											label,
											source,
											value,
											apply,
											format,
										}: {
	label: string;
	source: "number" | "date" | TextSource;
	value?: Filter;
	apply: Apply;
	format?: (item: string) => string;
}) {
	const id = useId();
	const [open, setOpen] = useState(false);

	const summary = Array.isArray(value)
		? value.length + " selezionati"
		: value && (value.min || "…") + " – " + (value.max || "…");
	return (
		<>
			<button
				type="button"
				className={s.trigger}
				popoverTarget={id}
				aria-pressed={!!value}
				title={summary ? label + " · " + summary : "Filtra per " + label}
			>
				{label}
				<Funnel aria-hidden="true"/>
			</button>
			<div
				id={id}
				popover="auto"
				className={s.panel}
				onBeforeToggle={(event) => setOpen(event.newState === "open")}
				onKeyDown={(event) => {
					if (
						event.key === "Enter" &&
						event.target instanceof HTMLInputElement &&
						!event.nativeEvent.isComposing
					) {
						event.preventDefault();
					}
				}}
			>
				{open && (
					<search aria-label={"Filtra per " + label}>
						<strong>Filtra per {label}</strong>
						{typeof source === "string" ? (
							<RangeFilter kind={source} value={Array.isArray(value) ? undefined : value} apply={apply}/>
						) : (
							<TextFilter
								format={format}
								label={label}
								source={source}
								value={Array.isArray(value) ? value : undefined}
								apply={apply}
							/>
						)}
					</search>
				)}
			</div>
		</>
	);
}

function RangeFilter ({ kind, value, apply }: { kind: Range["kind"]; value?: Range; apply: Apply }) {
	const date = kind === "date";
	const [bounds, setBounds] = useState({ min: value?.min ?? "", max: value?.max ?? "" });
	const [error, setError] = useState("");

	function update (next: typeof bounds) {
		setBounds(next);
		setError("");
		const min = next.min.trim(),
			max = next.max.trim();
		if (!date && ((min && !numberOf(min)) || (max && !numberOf(max)))) {
			setError("Inserisci un numero valido, ad esempio 12,5.");
			return;
		}
		if (min && max && (date ? min > max : numberOf(min)!.gt(numberOf(max)!))) {
			setError(date ? "La data di fine precede l’inizio." : "Il massimo è inferiore al minimo.");
			return;
		}
		apply(min || max ? { kind, min, max } : undefined);
	}

	return (
		<>
			<div className={s.range}>
				{(["min", "max"] as const).map((key) => (
					<label key={key}>
						{date ? (key === "min" ? "Data inizio" : "Data fine") : key === "min" ? "Minimo" : "Massimo"}
						<input
							autoFocus={key === "min"}
							type={date ? "date" : "text"}
							inputMode={date ? undefined : "decimal"}
							placeholder={date ? undefined : "Qualsiasi"}
							value={bounds[key]}
							aria-invalid={!!error}
							onChange={(e) => update({ ...bounds, [key]: e.target.value })}
						/>
					</label>
				))}
			</div>
			{error && <span role="alert">{error}</span>}
			<button className={s.reset} type="button" onClick={() => update({ min: "", max: "" })}>
				Rimuovi filtro
			</button>
		</>
	);
}

function TextFilter ({
								label,
								source,
								value,
								apply,
								format,
							}: {
	label: string;
	source: TextSource;
	value?: string[];
	apply: Apply;
	format?: (item: string) => string;
}) {
	const list = useRef<HTMLDivElement>(null);
	const [term, setTerm] = useState("");
	const [limit, setLimit] = useState(100);
	const request = typeof source === "function" ? undefined : source;
	const { query: remote } = useCustom<{ options: string[] }>({
		url: request?.url ?? "",
		method: request?.method ?? "get",
		config: request?.config,
		queryOptions: { enabled: !!request, retry: false },
	});
	const options = typeof source === "function" ? source() : remote.data?.data.options;
	const failed = !!request && (remote.isError || (!!remote.data && !Array.isArray(options)));
	const title = (item: string) => format?.(item) ?? (item || "(Vuoto)");
	const all = useMemo(() => {
		const collator = new Intl.Collator("it", { numeric: true });
		return [...new Set(options)].sort(collator.compare);
	}, [options]);
	const query = term.trim().toLowerCase();
	const visible = !query ? all : all.filter((item) => title(item).toLowerCase().includes(query));
	const included = value && new Set(value);
	const selected = new Set(included ? all.filter((item) => included.has(item)) : all);

	function select (items: Set<string>) {
		apply(items.size === all.length ? undefined : [...items]);
	}

	return (
		<>
			<div className={s.tools}>
				<button type="button" disabled={!options || !visible.length} onClick={() => select(new Set(visible))}>
					{query ? "Solo risultati" : "Seleziona tutto"}
				</button>
				<button type="button" disabled={!options || !selected.size} onClick={() => apply([])}>
					Deseleziona tutto
				</button>
			</div>
			<div className={s.picker}>
				<label className={s.search}>
					<Search aria-hidden="true"/>
					<input
						autoFocus
						type="text"
						aria-label={"Cerca in " + label}
						placeholder="Cerca…"
						value={term}
						onChange={(e) => {
							setTerm(e.target.value);
							setLimit(100);
							list.current?.scrollTo(0, 0);
						}}
					/>
				</label>
				<div
					ref={list}
					className={s.options}
					onScroll={(e) => {
						const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
						if (limit < visible.length && scrollHeight - scrollTop - clientHeight < 120)
							setLimit(limit + 100);
					}}
				>
					{failed ? (
						<span role="alert">Caricamento non riuscito. Riapri il filtro.</span>
					) : !options ? (
						<span role="status">Caricamento…</span>
					) : (
						!visible.length && <span role="status">Nessun valore trovato.</span>
					)}
					{options &&
						visible.slice(0, limit).map((item) => (
							<div className={s.option} key={item}>
								<label title={title(item)}>
									<input
										type="checkbox"
										checked={selected.has(item)}
										onChange={(e) => {
											const next = new Set(selected);
											if (e.target.checked) next.add(item);
											else next.delete(item);
											select(next);
										}}
									/>
									<Check aria-hidden="true"/>
									<span>{title(item)}</span>
								</label>
								<button
									type="button"
									aria-label={"Solo " + title(item)}
									onClick={() => select(new Set([item]))}
								>
									Solo
								</button>
							</div>
						))}
				</div>
			</div>
			<div className={s.tools}>
				<small aria-live="polite">{options && selected.size + " di " + all.length + " selezionati"}</small>
				<button
					type="button"
					disabled={!value && !term}
					onClick={() => {
						setTerm("");
						apply();
					}}
				>
					Rimuovi filtro
				</button>
			</div>
		</>
	);
}
