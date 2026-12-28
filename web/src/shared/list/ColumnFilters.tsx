import { numberOf } from "../decimal";
import { useId, useMemo, useRef, useState } from "react";
import { Check, Funnel, Search } from "lucide-react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { dataProvider } from "../../dataProvider";
import { useListSearch } from "../SearchField";
import s from "./ColumnFilters.module.css";

import { selectedBy, type Filter, type Range, type TextRule } from "./useColumnFilters";

export type OptionsRequest = {
	user: string;
	cacheMs?: number;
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
		: value && ("contains" in value ? "Selezione personalizzata" : (value.min || "…") + " – " + (value.max || "…"));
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
							<RangeFilter kind={source} value={value && "kind" in value ? value : undefined} apply={apply}/>
						) : (
							<TextFilter
								format={format}
								label={label}
								source={source}
								value={value && !("kind" in value) ? value : undefined}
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

type OptionPage = { options: string[]; hasMore?: boolean };

function useOptions (request: OptionsRequest | undefined, term: string) {
	return useInfiniteQuery({
		queryKey: ["columnOptions", request, term],
		enabled: !!request,
		initialPageParam: null as string | null,
		queryFn: async ({ pageParam, signal }) => {
			const { url, method, config } = request!;
			const params = {
				optionLimit: "100",
				optionQuery: term, ...(pageParam === null ? {} : { optionAfter: pageParam })
			};
			const result = await dataProvider.custom!<OptionPage>({
				url: method === "post" ? url + "&" + new URLSearchParams(params) : url,
				method,
				query: method === "get" ? { ...config.query, ...params } : undefined,
				payload: config.payload, meta: { signal },
			});
			if (!Array.isArray(result.data.options)) throw new Error("Opzioni non valide");
			return result.data;
		},
		getNextPageParam: (last) => last.hasMore ? last.options.at(-1) : undefined,
		staleTime: request?.cacheMs ?? 0, gcTime: request?.cacheMs ?? 0, retry: false, refetchOnWindowFocus: false,
	});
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
	value?: string[] | TextRule;
	apply: Apply;
	format?: (item: string) => string;
}) {
	const list = useRef<HTMLDivElement>(null);
	const { input, query: committed } = useListSearch();
	const [limit, setLimit] = useState(100);
	const request = typeof source === "function" ? undefined : source;
	const base = useOptions(request, "");
	const paged = !!base.data?.pages[0]?.hasMore;
	const query = input.value.trim().toLowerCase();
	const term = paged ? committed.trim() : "";
	const search = useOptions(term ? request : undefined, term);
	const remote = term ? search : base;
	const waiting = paged && query !== term.toLowerCase();
	const options = useMemo(() => typeof source === "function" ? source() :
		remote.data?.pages.flatMap(page => page.options), [source, remote.data]);
	const failed = !!request && remote.isError;
	const title = (item: string) => format?.(item) ?? (item || "(Vuoto)");
	const all = useMemo(() => {
		const unique = [...new Set(options)];
		return paged ? unique : unique.sort(new Intl.Collator("it", { numeric: true }).compare);
	}, [options, paged]);
	const visible = waiting ? [] : !query || paged ? all : all.filter((item) => title(item).toLowerCase().includes(query));
	const selected = new Set(all.filter(item => !value || (Array.isArray(value) ? value.includes(item) : selectedBy(value, item))));

	function select (items: Set<string>) {
		apply(!paged && all.every(item => items.has(item)) ? undefined : [...items]);
	}

	function toggle (item: string, checked: boolean) {
		if (value && Array.isArray(value)) {
			const next = new Set(paged ? value : selected);
			if (checked) next.add(item);
			else next.delete(item);
			select(next);
		} else if (paged || value) {
			const rule = value ?? { contains: "", include: [], exclude: [] };
			const include = new Set(rule.include);
			const exclude = new Set(rule.exclude);
			include.delete(item);
			exclude.delete(item);
			const matches = item.toLowerCase().includes(rule.contains.toLowerCase());
			if (checked && !matches) include.add(item);
			if (!checked && matches) exclude.add(item);
			apply(!rule.contains && !exclude.size && !include.size ? undefined : {
				contains: rule.contains,
				include: [...include],
				exclude: [...exclude]
			});
		} else {
			const next = new Set(selected);
			next.delete(item);
			select(next);
		}
	}

	return (
		<>
			<div className={s.tools}>
				<button type="button" disabled={!options || !visible.length} onClick={() => paged ? apply(query ? {
					contains: term,
					include: [],
					exclude: []
				} : undefined) : select(new Set(visible))}>
					{query ? "Solo risultati" : "Seleziona tutto"}
				</button>
				<button type="button" disabled={!options || (!paged && !selected.size)} onClick={() => apply([])}>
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
						value={input.value}
						onKeyDown={(e) => {if (e.key === "Enter" && !e.nativeEvent.isComposing) input.onSubmit();}}
						onChange={(e) => {
							input.onChange(e.target.value);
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
						if (scrollHeight - scrollTop - clientHeight >= 120 || waiting) return;
						if (limit < visible.length) setLimit(limit + 100);
						else if (remote.hasNextPage && !remote.isFetching) {
							setLimit(limit + 100);
							void remote.fetchNextPage();
						}
					}}
				>
					{failed ? (
						<span role="alert">Caricamento non riuscito. Riapri il filtro.</span>
					) : options && !waiting ? (
						!visible.length && <span role="status">Nessun valore trovato.</span>
					) : (
						<span role="status">Caricamento…</span>
					)}
					{options &&
						visible.slice(0, limit).map((item) => (
							<div className={s.option} key={item}>
								<label title={title(item)}>
									<input
										type="checkbox"
										checked={selected.has(item)}
										onChange={(e) => toggle(item, e.target.checked)}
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
				<small
					aria-live="polite">{options && (paged ? selected.size + " selezionati nelle opzioni caricate" : selected.size + " di " + all.length + " selezionati")}</small>
				<button
					type="button"
					disabled={!value && !input.value}
					onClick={() => {
						input.onChange("");
						apply();
					}}
				>
					Rimuovi filtro
				</button>
			</div>
		</>
	);
}
