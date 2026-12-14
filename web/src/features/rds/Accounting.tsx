import { useCustom } from "@refinedev/core";
import { useContext, useId } from "react";
import { useFormContext } from "react-hook-form";
import { DraftContext, type Values } from "./DraftFields";
import { commonFields } from "./fields";
import { CatalogPicker, type Entry } from "./CatalogPicker";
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

export function Accounting ({ index }: { index?: number }) {
	const { query } = useCustom<Catalog>({
		url: "/api/rds/accounting",
		method: "get",
		queryOptions: { staleTime: 300000, retry: false },
	});
	const { issue } = useContext(DraftContext);
	const { watch, setValue, register } = useFormContext<Values>();
	const id = useId();
	const path = (key: Key) => (index === undefined ? key : (`lines.${index}.${key}` as const));
	const set = (key: Key, value?: string | null) => setValue(path(key), value ?? "", { shouldDirty: true });
	const catalog = query.data?.data;
	const { projects = [], programs = [], centers = [] } = catalog ?? {};
	const projectCode = watch(path("project"));
	const pairs = projects.find((p) => p.code === projectCode)?.pairs ?? [];

	function change (key: Key, value: string) {
		set(key, value);
		if (key === "project") {
			const project = projects.find((p) => p.code === value);
			set("projectName", project?.description);
			set("cig", unique(project?.pairs ?? [], "cig"));
			set("cup", unique(project?.pairs ?? [], "cup"));
			if (value) {
				set("costCenter", "");
				set("costCenterName", "");
			}
			if (project) change("program", project.program ?? "");
		} else if (key === "costCenter") {
			set("costCenterName", centers.find((c) => c.code === value)?.description);
			if (value) change("project", "");
		} else if (key === "program") {
			set("programName", programs.find((p) => p.code === value)?.description);
		} else if (key === "cig" || key === "cup") {
			const other = key === "cig" ? "cup" : "cig";
			const matching = value ? pairs.filter((pair) => pair[key] === value) : pairs;
			const previous = watch(path(other));
			if (!previous || !matching.some((pair) => pair[other] === previous)) {
				set(other, unique(matching, other));
			}
		}
	}

	return (
		<fieldset className={s.section}>
			<legend>Dati contabili</legend>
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
					const label = fields[key][0] + (index === undefined ? "" : " " + (index + 1));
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
								invalid={issue?.name === name}
								onSelect={(code) => change(key, code)}
							/>
						);
					}
					const input = {
						...register(name),
						disabled: !catalog,
						value,
						"aria-label": label,
						"aria-invalid": issue?.name === name,
						"aria-describedby": issue?.name === name ? "draft-error" : undefined,
						onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
							change(key, event.target.value),
					};

					const options = codes(pairs, key);
					return (
						<label key={key} htmlFor={id + key}>
							{label}
							<select {...input} id={id + key}>
								<option value="">{options.length ? "Seleziona" : "—"}</option>
								{value && !options.includes(value) && <option value={value}>{value} (precedente)</option>}
								{options.map((code) => (
									<option key={code} value={code}>
										{code}
									</option>
								))}
							</select>
						</label>
					);
				})}
			</div>
		</fieldset>
	);
}
