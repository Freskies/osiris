import { useCustom } from "@refinedev/core";
import { useContext } from "react";
import { useFormContext } from "react-hook-form";
import { DraftContext, MissingContext, type Values } from "./DraftFields";
import { commonFields } from "./fields";
import { CatalogPicker, type Entry } from "../../shared/catalog/CatalogPicker";
import app from "../../App.module.css";
import s from "./Shipment.module.css";

type Pair = { cig: string | null; cup: string | null };
type Project = Entry & { program: string | null; pairs: Pair[] };
type Catalog = { projects: Project[]; programs: Entry[]; centers: Entry[] };
const fields = commonFields["Dati contabili"];
type Key = keyof typeof fields;
const visibleFields = ["project", "program", "costCenter", "cig", "cup"] as const;

function codes (pairs: Pair[], key: keyof Pair) {
	return [...new Set(pairs.map((pair) => pair[key]).filter((code): code is string => !!code))];
}

function unique (pairs: Pair[], key: keyof Pair) {
	const options = codes(pairs, key);
	return options.length === 1 && pairs.every((pair) => pair[key]) ? options[0] : "";
}

export function accountingDefaults (header: Values) {
	const copy = {} as Record<Key, string>;
	for (const key of Object.keys(fields) as Key[]) copy[key] = header[key];
	return copy;
}

export function confirmAccounting (draft: Values) {
	const rows = draft.lines.flatMap((line, index) =>
		visibleFields.some((key) => line[key] !== draft[key]) ? [index + 1] : [],
	);
	return !rows.length || window.confirm(
		"I dati contabili della merce differiscono dalla testata per le righe " + rows.join(", ") +
		". Vuoi salvare comunque?",
	);
}

export function Accounting ({ index }: { index?: number }) {
	const { query } = useCustom<Catalog>({
		url: "/api/rds/accounting",
		method: "get",
		queryOptions: { queryKey: ["rds", "accounting"], staleTime: 300000, retry: false },
	});
	const missing = useContext(MissingContext);
	const { issue } = useContext(DraftContext);
	const { watch, setValue } = useFormContext<Values>();
	const path = (key: Key) => (index === undefined ? key : (`lines.${index}.${key}` as const));
	const set = (key: Key, value?: string | null) => setValue(path(key), value ?? "", { shouldDirty: true });
	const catalog = query.data?.data;
	const { projects = [], programs = [], centers = [] } = catalog ?? {};
	const projectCode = watch(path("project"));
	const pairs = projects.find((p) => p.code === projectCode)?.pairs ?? [];

	function change (key: Key, value: string) {
		set(key, value);
		switch (key) {
			case "project":
				const project = projects.find((p) => p.code === value);
				set("projectName", project?.description);
				set("cig", unique(project?.pairs ?? [], "cig"));
				set("cup", unique(project?.pairs ?? [], "cup"));
				if (value) {
					set("costCenter", "");
					set("costCenterName", "");
				}
				if (project) change("program", project.program ?? "");
				break;
			case "costCenter":
				set("costCenterName", centers.find((c) => c.code === value)?.description);
				if (value) change("project", "");
				break;
			case "program":
				set("programName", programs.find((p) => p.code === value)?.description);
				break;
			case "cig":
			case "cup":
				const other = key === "cig" ? "cup" : "cig";
				const matching = value ? pairs.filter((pair) => pair[key] === value) : pairs;
				const previous = watch(path(other));
				if (!previous || !matching.some((pair) => pair[other] === previous)) {
					set(other, unique(matching, other));
				}
				break;
		}
	}

	return (
		<fieldset className={s.section}>
			<legend>Dati contabili</legend>
			{missing.has(path("project")) && <p className={s.fieldError}>Seleziona una commessa oppure un CdC.</p>}
			{query.isError && (
				<p role="alert">
					Anagrafiche non disponibili.{" "}
					<button type="button" className={app.outline} onClick={() => void query.refetch()}>
						Riprova
					</button>
				</p>
			)}
			<div className={s.grid}>
				{visibleFields.map((key) => {
					const name = path(key);
					const value = watch(name);
					const label = fields[key][0];
					if (key === "project" || key === "program" || key === "costCenter") {
						return (
							<CatalogPicker
								key={name}
								name={name}
								label={label}
								value={value}
								description={watch(path(`${key}Name`))}
								entries={key === "project" ? projects : key === "program" ? programs : centers}
								allowText={key === "costCenter"}
								disabled={!catalog}
								invalid={missing.has(name) || issue?.name === name}
								onSelect={(code) => change(key, code)}
							/>
						);
					}
					return (
						<CatalogPicker
							key={name}
							name={name}
							label={label}
							value={value}
							placeholder={"Cerca " + label}
							entries={codes(pairs, key).map((code) => ({ code }))}
							disabled={!catalog}
							invalid={missing.has(name) || issue?.name === name}
							onSelect={(code) => change(key, code)}
						/>
					);
				})}
			</div>
		</fieldset>
	);
}
