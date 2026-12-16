import { useFormContext } from "react-hook-form";
import { CatalogPicker, type Entry } from "../catalog/CatalogPicker";
import type { Issue, Groups } from "./fieldTypes";
import s from "./Fields.module.css";

export function Measure ({ unit, children }: { unit?: string; children: React.ReactNode }) {
	if (!unit) return children;
	return (
		<span className={s.measure}>
			{children}
			<span aria-hidden="true">{unit}</span>
		</span>
	);
}

type FieldProps = {
	name: string;
	label: string;
	type: string;
	missing: Set<string>;
	pending: Set<string>;
	issue?: Issue;
};

export function PairedField ({
	                             name,
	                             label,
	                             type,
	                             detailName,
	                             detail,
	                             choices = [],
	                             showDetailFor,
	                             missing,
	                             pending,
	                             issue
	                          }: FieldProps & {
	detailName: string;
	detail: Groups[string][string];
	choices?: Entry[];
	showDetailFor?: string;
}) {
	const { register, watch, setValue } = useFormContext();
	const [hint, kind, detailUnit] = detail;
	const invalid = issue?.name === detailName;
	const value = watch(name);
	const visible = showDetailFor === undefined || value === showDetailFor;
	const clearDetail = () => setValue(detailName, "", { shouldDirty: true });
	return (
		<div className={s.pairedRow} role="group" aria-label={label + " e " + hint}>
			{type === "check" ? (
				<label className={s.check}>
					<input
						type="checkbox"
						{...register(name, {
							onChange: (event) => {
								if (!event.target.checked) clearDetail();
							},
						})}
					/>
					{label}
				</label>
			) : (
				<CatalogPicker
					name={name}
					label={label}
					invalid={missing.has(name) || issue?.name === name}
					pending={pending.has(name)}
					placeholder="Seleziona"
					entries={choices}
					value={String(value || "")}
					onSelect={(code) => {
						setValue(name, code, { shouldDirty: true });
						if (showDetailFor === undefined ? code === "No" : code !== showDetailFor) clearDetail();
					}}
				/>
			)}
			{visible && (
				<>
					<Measure unit={detailUnit}>
						<input
							type="text"
							{...register(detailName)}
							disabled={type === "check" ? !value : showDetailFor === undefined && value === "No"}
							aria-label={hint}
							data-pending={pending.has(detailName) || undefined}
							placeholder={hint}
							inputMode={kind === "decimal" ? "decimal" : undefined}
							aria-invalid={missing.has(detailName) || invalid || undefined}
							aria-describedby={invalid ? "field-error" : undefined}
						/>
					</Measure>
					{invalid && <span className={s.fieldError} id="field-error">{issue.message}</span>}
				</>
			)}
		</div>
	);
}

export function BasicField ({
	                            name,
	                            label,
	                            type,
	                            unit,
	                            caption = label,
	                            readOnly,
	                            error,
	                            missing,
	                            pending,
	                            issue
	                         }: FieldProps & {
	unit?: string;
	caption?: string;
	readOnly?: boolean;
	error?: string;
}) {
	const { register } = useFormContext();
	const invalid = issue?.name === name;
	const input = {
		...register(name),
		title: error || undefined,
		"data-pending": pending.has(name) || undefined,
		"aria-invalid": missing.has(name) || invalid || !!error || undefined,
		"aria-describedby": invalid ? "field-error" : undefined,
	};
	if (type === "check")
		return (
			<label className={s.check}>
				<input type="checkbox" {...input} />
				{label}
			</label>
		);
	return (
		<label className={type === "area" || name.endsWith("Notes") ? s.fullRow : undefined}>
			{label}
			{type === "area" ? (
				<textarea rows={2} {...input} />
			) : (
				<Measure unit={unit}>
					<input
						{...input}
						aria-label={caption}
						readOnly={readOnly}
						type={name === "email" ? "email" : type === "date" || type === "time" ? type : "text"}
						inputMode={type === "decimal" ? "decimal" : undefined}
					/>
				</Measure>
			)}
			{invalid && (
				<span className={s.fieldError} id="field-error">
					{issue.message}
				</span>
			)}
		</label>
	);
}
