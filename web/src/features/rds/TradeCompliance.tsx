import { useContext } from "react";
import { useFormContext } from "react-hook-form";
import { CatalogPicker } from "../../shared/catalog/CatalogPicker";
import { DraftContext, type Values } from "./DraftFields";
import { lineFields } from "./fields";
import s from "../../shared/practice/Fields.module.css";

export function TradeCompliance ({ data, disabled }: { data: Values; disabled: boolean }) {
	const { register, setValue } = useFormContext<Values>();
	const { catalogs, issue } = useContext(DraftContext);
	const notes = catalogs.exportNotes ?? [];

	function selectNote (code: string) {
		if (code === data.exportNote) return;
		const template = notes.find((item) => item.code === code)?.template ?? "";
		const previous = notes.find((item) => item.code === data.exportNote)?.template;
		if (data.exportText && data.exportText !== previous &&
			!window.confirm("Sostituire il testo personalizzato della nota?")) return;
		setValue("exportNote", code, { shouldDirty: true });
		setValue("exportText", template, { shouldDirty: true });
	}

	return (
		<fieldset className={s.section} disabled={disabled}>
			<legend>Trade Compliance</legend>
			<div className={s.grid}>
				<div className={s.wide}>
					<CatalogPicker
						name="license"
						label="Licenza"
						value={data.license}
						entries={(catalogs.licenses ?? []).map(({ code, name }) => ({ code, description: name }))}
						disabled={disabled}
						invalid={issue?.name === "license"}
						onSelect={(code) => setValue("license", code, { shouldDirty: true })}
					/>
				</div>
				<label>
					PECP/CECC
					<input {...register("pecpCecc")}/>
				</label>
				{(["controlled", "article28", "law185"] as const).map((key) => (
					<label key={key} className={s.check} title="Aggiornato dalle righe Merce">
						<input type="checkbox" disabled checked={data.lines.some((line) => line[key])}/>
						{lineFields["Controlli e sicurezza"][key][0]}
					</label>
				))}
				<div className={s.fullRow}>
					<CatalogPicker
						name="exportNote"
						label="Note Controlled"
						value={data.exportNote}
						entries={notes.map(({ code, name }) => ({ code, label: code + " · " + name }))}
						disabled={disabled}
						invalid={issue?.name === "exportNote"}
						onSelect={selectNote}
					/>
				</div>
				<label className={s.fullRow}>
					Testo della nota
					<textarea rows={8} {...register("exportText")}/>
				</label>
			</div>
		</fieldset>
	);
}
