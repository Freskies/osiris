import { type ReactNode, useId, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import s from "./CatalogPicker.module.css";

export type Entry = { code: string; description?: string | null; label?: string; keywords?: string; icon?: ReactNode };
type Props = {
	name: string;
	label: string;
	value: string;
	description?: string;
	hideLabel?: boolean;
	clearable?: boolean;
	confirmOnBlur?: boolean;
	entries: Entry[];
	onSearch?: (term: string) => void;
	emptyMessage?: string;
	allowText?: boolean;
	placeholder?: string;
	fallbackLabel?: string;
	required?: boolean;
	disabled?: boolean;
	invalid?: boolean;
	pending?: boolean;
	onSelect: (code: string) => void;
};

const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const batch = 60;

export function CatalogPicker ({
	                               name, label, value, description, entries, hideLabel, clearable = true,
	                               confirmOnBlur = true, allowText, fallbackLabel,
	                               placeholder = "Cerca codice o descrizione", required, disabled,
	                               invalid, pending, onSelect, onSearch, emptyMessage,
										 }: Props) {
	const id = useId();
	const list = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	const [above, setAbove] = useState(false);
	const [search, setSearch] = useState<string>();
	const [active, setActive] = useState(-1);
	const [limit, setLimit] = useState(batch);
	const catalog = useMemo(
		() =>
			entries.map((item) => ({
				...item,
				text: normalize([item.code, item.label, item.description, item.keywords].join(" ")),
			})),
		[entries],
	);
	const selected = catalog.find((item) => item.code === value);
	const caption = description || selected?.description;
	const fallback = value && !selected && fallbackLabel ? fallbackLabel : value;
	const display = selected?.label ?? (value && caption ? value + " · " + caption : fallback);
	const term = normalize(search?.trim() ?? "");
	const matches = useMemo(() => {
		if (!term) {
			const index = catalog.findIndex((item) => item.code === value);
			if (index <= 0) return catalog;
			return [catalog[index], ...catalog.slice(0, index), ...catalog.slice(index + 1)];
		}
		const words = term.split(/\s+/);
		const results = catalog.filter((item) => words.every((word) => item.text.includes(word)));
		const exact = results.findIndex((item) => normalize(item.code) === term);
		if (exact > 0) results.unshift(...results.splice(exact, 1));
		return results;
	}, [catalog, term, value]);

	function show (input: HTMLInputElement) {
		const rect = input.getBoundingClientRect();
		setAbove(rect.bottom + 250 > window.innerHeight && rect.top > 320);
		setOpen(true);
	}

	function close (code?: string) {
		if (code !== undefined && code !== value) onSelect(code);
		setOpen(false);
		setSearch(undefined);
		onSearch?.("");
		setActive(-1);
		setLimit(batch);
	}

	function finish () {
		if (!confirmOnBlur) {
			close(clearable && search === "" ? "" : undefined);
			return;
		}
		// Never submit a description or an incomplete filter as a code.
		if (active >= 0) close(matches[active]?.code);
		else if (allowText) close();
		else if (clearable && search === "") close("");
		else if (term && (matches.length === 1 || normalize(matches[0]?.code ?? "") === term))
			close(matches[0].code);
		else close();
	}

	return (
		<div className={hideLabel ? s.party + " " + s.compact : s.party}>
			{!hideLabel && <label htmlFor={id}>{label}</label>}
			<div className={s.catalogInput}>
				{selected?.icon && search === undefined && <span className={s.icon}>{selected.icon}</span>}
				<input
					id={id}
					name={name}
					role="combobox"
					aria-label={hideLabel ? label : undefined}
					autoComplete="off"
					placeholder={placeholder}
					required={required}
					disabled={disabled}
					value={search ?? display}
					title={search === undefined ? display : undefined}
					data-pending={pending || undefined}
					aria-invalid={invalid}
					aria-describedby={invalid ? "draft-error" : undefined}
					aria-autocomplete="list"
					aria-expanded={open}
					aria-controls={open ? id + "-list" : undefined}
					aria-activedescendant={open && matches[active] ? id + "-" + active : undefined}
					onFocus={(event) => {
						event.currentTarget.select();
						show(event.currentTarget);
					}}
					onClick={(event) => {
						if (search === undefined) event.currentTarget.select();
						show(event.currentTarget);
					}}
					onBlur={finish}
					onChange={(event) => {
						setSearch(event.target.value);
						onSearch?.(event.target.value.trim());
						if (allowText) onSelect(event.target.value);
						setActive(-1);
						setLimit(batch);
						if (list.current) list.current.scrollTop = 0;
						show(event.currentTarget);
					}}
					onKeyDown={(event) => {
						if (event.nativeEvent.isComposing) return;
						if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") finish();
						if (event.key === "Escape" && open) {
							event.preventDefault();
							close();
						}
						if (event.key === "Enter" && open) {
							event.preventDefault();
							if (active < 0 && !term) finish();
							else if (matches.length) close(matches[Math.max(0, active)].code);
						}
						if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
						event.preventDefault();
						show(event.currentTarget);
						if (!matches.length) return;
						const next =
							event.key === "ArrowDown" ? Math.min(matches.length - 1, active + 1) : Math.max(0, active - 1);
						setActive(next);
						setLimit(Math.max(limit, next + 1));
						requestAnimationFrame(() =>
							document.getElementById(id + "-" + next)?.scrollIntoView({ block: "nearest" }),
						);
					}}
				/>
				<ChevronDown aria-hidden="true" size={16}/>
			</div>
			{open && (
				<div
					ref={list}
					tabIndex={-1}
					className={s.choices}
					data-above={above}
					onScroll={({ currentTarget: el }) => {
						if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) setLimit(limit + batch);
					}}
				>
					<div role="listbox" aria-label={"Risultati " + label} id={id + "-list"}>
						{matches.slice(0, limit).map((item, index) => (
							<div
								key={item.code}
								id={id + "-" + index}
								role="option"
								aria-selected={item.code === value}
								data-active={index === active}
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => close(item.code)}
							>
								{item.icon && <span className={s.icon}>{item.icon}</span>}
								<strong>{item.label ?? item.code}</strong>
								{item.description && " · " + item.description}
							</div>
						))}
					</div>
					{!matches.length && <div role="status">{emptyMessage ?? "Nessun risultato"}</div>}
				</div>
			)}
		</div>
	);
}
