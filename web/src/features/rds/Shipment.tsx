import { PracticeLayout } from "../../shared/practice/PracticeLayout";
import { useColumnFilters } from "../../shared/list/useColumnFilters";
import { Materials, Packages } from "./ShipmentLists";
import { Contents } from "./Contents";
import { useContext, useLayoutEffect, useState } from "react";
import { useFieldArray, useFormContext } from "react-hook-form";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import {
	allocationError,
	Audit,
	defaults,
	display,
	DraftContext,
	emptyLine,
	GroupsForm,
	product,
	type RecordData,
	total,
	type Values,
} from "./DraftFields";
import { additionalFields, approverFields, boxFields, lineFields, shipmentFields } from "./fields";
import type { Site } from "./types";
import { Accounting, accountingDefaults } from "./Accounting";
import { CatalogPicker } from "../../shared/catalog/CatalogPicker";
import app from "../../App.module.css";
import s from "./Shipment.module.css";

export function Shipment ({
	                          sites,
	                          allowed,
	                          record,
	                          user,
	                          fresh,
	                          editable,
	                          busy,
	                          onHeaderChange,
								  }: {
	sites: Site[];
	allowed: Site[];
	record?: RecordData;
	user: string;
	fresh: boolean;
	editable: boolean;
	busy: boolean;
	onHeaderChange: (name: "siteId" | "reason", value: string) => void;
}) {
	const {
		register,
		watch,
		control,
		formState: { isDirty },
	} = useFormContext<Values>();
	const data = watch();
	const { lines, boxes, approvers } = data;
	const materials = useFieldArray({ control, name: "lines", keyName: "key" });
	const parcels = useFieldArray({ control, name: "boxes", keyName: "key" });
	const approvals = useFieldArray({ control, name: "approvers" });
	const lineFilters = useColumnFilters();
	const boxFilters = useColumnFilters();
	type Section = "header" | "lines" | "approvers" | "boxes";
	const [tab, select] = useState<Section>("header");
	const [detail, open] = useState<number | null>(null);
	useLayoutEffect(() => {
		window.scrollTo(0, 0);
	}, [tab, detail]);
	const { catalogs, issue } = useContext(DraftContext);
	const reasonEntries = [...new Set(catalogs.causes?.map(({ name }) => name))].map((code) => ({ code }));
	useLayoutEffect(() => {
		if (!issue) return;
		const [section, index] = issue.name.split(".");
		select(section === "lines" || section === "approvers" || section === "boxes" ? section : "header");
		open(section === "lines" || section === "boxes" ? Number(index) : null);
		const timer = requestAnimationFrame(() => {
			const field = document.getElementsByName(issue.name)[0];
			field?.focus({ preventScroll: true });
			field?.scrollIntoView({ block: "center" });
		});
		return () => cancelAnimationFrame(timer);
	}, [issue]);
	const canEditSection = editable || (tab === "boxes" && record?.actions.includes("pack"));
	const disabled = !canEditSection || busy;

	function switchTab (section: Section) {
		select(section);
		open(null);
	}

	function addLine () {
		materials.append({ ...emptyLine, ...accountingDefaults(data), id: crypto.randomUUID() }, { shouldFocus: false });
		select("lines");
		open(lines.length);
	}

	function addBox () {
		parcels.append({ ...defaults(boxFields), id: crypto.randomUUID(), contents: {} }, { shouldFocus: false });
		select("boxes");
		open(boxes.length);
	}

	const line = tab === "lines" && detail !== null ? lines[detail] : undefined;
	const box = tab === "boxes" && detail !== null ? boxes[detail] : undefined;
	const assigned = line && boxes.some((b) => !!b.contents[line.id]);
	const error = issue ?? allocationError(data);
	const cost = total(lines.map((l) => product(l.unitValue, l.quantity)));
	const tabs = [
		{ id: "header", label: "Dati principali" },
		{ id: "lines", label: "Merce (" + lines.length + ")" },
		{ id: "approvers", label: "Approvazione (" + approvers.length + ")" },
		{ id: "boxes", label: "Colli / Imballi (" + boxes.length + ")" },
	] as const;
	return (
		<PracticeLayout
			tabs={tabs}
			active={tab}
			onChange={switchTab}
			error={error?.message}
			dirty={isDirty}
			updatedAt={record?.updatedAt}
			footerActions={
				editable &&
				tab === "header" && (
					<button type="button" className={app.outline} disabled={busy} onClick={addLine}>
						<Plus/> Aggiungi merce
					</button>
				)
			}
			summary={
				<>
					<h2>Riepilogo RDS</h2>
					<p>
						Materiali <strong>{lines.length}</strong>
					</p>
					<p>
						Colli <strong>{boxes.length}</strong>
					</p>
					<p>
						Valore totale{" "}
						<strong>
							{display(cost)} {data.currency}
						</strong>
					</p>
					{(tab !== "lines" || record?.createdAt) && <Audit data={record}/>}
				</>
			}
		>
			{tab === "header" && (
				<fieldset className={s.section} disabled={disabled}>
					<legend>Pratica</legend>
					<div className={s.grid}>
						<CatalogPicker
							name="siteId"
							label="Sito"
							placeholder="Cerca sito"
							required
							disabled={!fresh}
							invalid={issue?.name === "siteId"}
							value={data.siteId}
							entries={allowed.map((site) => ({ code: site.id, label: site.name, keywords: site.code }))}
							onSelect={(value) => onHeaderChange("siteId", value)}
						/>
						<label>
							Richiedente
							<input readOnly value={record?.requester || user}/>
						</label>
						<label>
							Compilatore
							<input readOnly value={record?.createdBy || user}/>
						</label>
						<label>
							Data apertura
							<input
								type="date"
								required
								{...register("openingDate")}
								aria-invalid={issue?.name === "openingDate"}
								aria-describedby={issue?.name === "openingDate" ? "draft-error" : undefined}
							/>
						</label>
						<div className={s.wide}>
							<CatalogPicker
								name="reason"
								label="Causale"
								placeholder="Cerca causale"
								confirmOnBlur={false}
								required
								value={data.reason}
								entries={reasonEntries}
								disabled={disabled}
								invalid={issue?.name === "reason"}
								onSelect={(value) => onHeaderChange("reason", value)}
							/>
						</div>
					</div>
					<GroupsForm groups={shipmentFields} sites={sites}/>
					<Accounting/>
					<GroupsForm groups={additionalFields} sites={sites}/>
				</fieldset>
			)}
			{(tab === "lines" || tab === "boxes") && !line && !box && (
				<>
					<div className={s.summary}>
						<h2>{tab === "lines" ? "Materiali" : "Colli e imballi"}</h2>
						{canEditSection && (
							<button
								type="button"
								className={app.outline}
								disabled={busy}
								onClick={tab === "lines" ? addLine : addBox}
							>
								<Plus/>
								{tab === "lines" ? "Aggiungi merce" : "Aggiungi collo"}
							</button>
						)}
					</div>
					{tab === "lines" ? (
						<Materials lines={lines} boxes={boxes} filters={lineFilters} open={open}/>
					) : (
						<Packages boxes={boxes} filters={boxFilters} open={open}/>
					)}
				</>
			)}
			{detail !== null && (line || box) && (
				<>
					<div className={s.summary}>
						<button type="button" onClick={() => open(null)}>
							<ArrowLeft/>
							Torna alla lista
						</button>
						{box && <h2>Collo {detail + 1}</h2>}
						{canEditSection && (
							<button
								type="button"
								disabled={busy || assigned}
								onClick={() => {
									if (
										window.confirm(
											line
												? "Eliminare il materiale?"
												: "Eliminare il collo e liberare le quantità assegnate?",
										)
									) {
										if (line) materials.remove(detail);
										else parcels.remove(detail);
										open(null);
									}
								}}
							>
								<Trash2/>
								Elimina
							</button>
						)}
					</div>
					{assigned && <p>Per eliminare la riga, dissocia prima la merce dai colli.</p>}
					{box && <Contents index={detail} disabled={disabled}/>}
					<fieldset className={s.section} disabled={disabled}>
						<legend>{line ? "Dettaglio materiale" : "Dettaglio collo"}</legend>
						<GroupsForm
							groups={line ? lineFields : boxFields}
							prefix={(line ? "lines." : "boxes.") + detail + "."}
							index={line ? undefined : detail}
						/>
						{line && <Accounting index={detail}/>}
					</fieldset>
					{(!line || line.createdAt) && <Audit data={line || box}/>}
				</>
			)}
			{tab === "approvers" && (
				<>
					<div className={s.summary}>
						<h2>Approvatori</h2>
						{canEditSection && (
							<button
								type="button"
								className={app.outline}
								disabled={busy}
								onClick={() => approvals.append(defaults(approverFields))}
							>
								<Plus/>
								Aggiungi approvatore
							</button>
						)}
					</div>
					{approvals.fields.map((a, i) => (
						<fieldset key={a.id} className={s.section} disabled={disabled}>
							<legend>Approvatore {i + 1}</legend>
							<GroupsForm groups={approverFields} prefix={"approvers." + i + "."} sites={sites} index={i}/>
							{canEditSection && (
								<button type="button" onClick={() => approvals.remove(i)}>
									<Trash2/>
									Rimuovi approvatore
								</button>
							)}
						</fieldset>
					))}
					{!approvers.length && <p className={app.empty}>Nessun approvatore inserito.</p>}
				</>
			)}
		</PracticeLayout>
	);
}
