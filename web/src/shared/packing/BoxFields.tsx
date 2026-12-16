import { useFormContext } from "react-hook-form";
import { CatalogPicker } from "../catalog/CatalogPicker";
import { BasicField, Measure, PairedField } from "../practice/Fields";
import type { Issue, Groups } from "../practice/fieldTypes";
import { boxFields, boxWeights, weightIssue, type PackingDraft, type PackagingType } from "./model";
import { PackagingIcon } from "./PackagingIcon";
import s from "../practice/Fields.module.css";

const pairs: Record<string, string> = { stackable: "stackNotes", shock: "shockNotes" };

export function BoxFields ({ index, packaging, frozen, canEditMem, missing, issue: savedIssue }: {
	index: number;
	frozen: boolean;
	packaging: PackagingType[];
	canEditMem: boolean;
	missing: Set<string>;
	issue?: Issue;
}) {
	const { watch, setValue } = useFormContext<PackingDraft>();
	const { lines, boxes } = watch();
	const box = boxes[index];
	const weights = frozen ? box : boxWeights(lines, boxes)[index];
	const issue = weightIssue(box, weights.net, index) ?? savedIssue;
	const prefix = "boxes." + index + ".";
	const pending = new Set<string>();
	if (canEditMem && !box.mem?.trim()) pending.add(prefix + "mem");
	const groups: Groups = boxFields;
	return <>
		{Object.entries(groups).map(([title, group]) => (
			<fieldset key={title} className={s.section}>
				<legend>{title}</legend>
				<div className={s.grid}>
					{Object.entries(group).map(([key, [label, type, unit]]) => {
						const name = prefix + key;
						if (Object.values(pairs).includes(key)) return null;
						const detail = pairs[key];
						if (detail) return <PairedField key={name} name={name} label={label} type={type}
						                                detailName={prefix + detail} detail={group[detail]} missing={missing}
						                                pending={pending} issue={issue}/>;
						const invalid = issue?.name === name;
						if (type === "packaging") return <CatalogPicker key={name} name={name} label={label}
						                                                placeholder={"Cerca " + label}
						                                                value={box.boxType || ""}
						                                                invalid={missing.has(name) || invalid}
						                                                entries={packaging.map(({ code, name }) => ({
							                                                code,
							                                                label: name,
							                                                icon: <PackagingIcon code={code}/>
						                                                }))}
						                                                onSelect={(code) => setValue(`boxes.${index}.boxType`, code, { shouldDirty: true })}/>;
						const caption = label + " " + (index + 1);
						if (key === "net" || key === "gross" || key === "tare") {
							return (
								<label key={name}>
									{label}
									<Measure unit={unit}>
										<input
											name={name}
											aria-label={caption}
											inputMode="decimal"
											readOnly={key === "net"}
											value={weights[key]}
											aria-invalid={missing.has(name) || invalid || undefined}
											aria-describedby={invalid ? "field-error" : undefined}
											onChange={(event) => {
												if (key === "net") return;
												const other = key === "tare" ? "gross" : "tare";
												setValue(`boxes.${index}.${other}`, "", { shouldDirty: true });
												setValue(`boxes.${index}.${key}`, event.target.value, { shouldDirty: true });
											}}
										/>
									</Measure>
									{invalid && <span className={s.fieldError} id="field-error">{issue.message}</span>}
								</label>
							);
						}
						return <BasicField key={name} name={name} label={label} type={type} unit={unit} caption={caption}
						                   readOnly={key === "mem" && !canEditMem} missing={missing} pending={pending}
						                   issue={issue}/>;
					})}
				</div>
			</fieldset>
		))}
	</>;
}
