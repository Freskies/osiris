import { TradeCompliance } from "./TradeCompliance";
import { Approvers } from "./Approvers";
import { PracticeLayout } from "../../shared/practice/PracticeLayout";
import { useColumnFilters } from "../../shared/list/useColumnFilters";
import { Materials } from "./ShipmentLists";
import { PackingSection, type BoxGeometry } from "../../shared/packing/PackingSection";
import { allocationError, weightError } from "../../shared/packing/model";
import { display, product, total } from "../../shared/decimal";
import { Audit } from "../../shared/practice/Audit";
import { dataProvider } from "../../dataProvider";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { useFieldArray, useFormContext } from "react-hook-form";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import {
	DraftContext,
	emptyLine,
	GroupsForm,
	fieldStates,
	measurementErrors,
	MissingContext,
	missingFields,
	type RecordData,
	type Values,
} from "./DraftFields";
import { additionalFields, lineFields, shipmentFields } from "./fields";
import type { Site } from "./types";
import { Accounting, accountingDefaults } from "./Accounting";
import { CatalogPicker } from "../../shared/catalog/CatalogPicker";
import app from "../../App.module.css";
import s from "../../shared/practice/Fields.module.css";

async function checkFit (boxes: BoxGeometry) {
	try {
		const { data } = await dataProvider.custom!<{ message: string }>({
			url: "/api/rds/boxes/fit",
			method: "post",
			payload: { boxes },
		});
		if (typeof data.message === "string") return data.message;
	} catch {
		// Keep the original hierarchy when the check cannot run.
	}
	return "Verifica delle dimensioni non disponibile. Riprova.";
}

export function Shipment ({
	                          sites,
	                          allowed,
	                          record,
	                          user,
	                          fresh,
	                          editable,
	                          packing = false,
	                          busy,
	                          onHeaderChange,
	                       }: {
	sites: Site[];
	allowed: Site[];
	record?: RecordData;
	user: string;
	fresh: boolean;
	editable: boolean;
	packing?: boolean;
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
	const lineFilters = useColumnFilters();
	type Section = "header" | "lines" | "boxes" | "attachments" | "trade" | "approvers";
	const [tab, select] = useState<Section>("header");
	const [detail, open] = useState<number | null>(null);
	const summaryTitle = useRef<HTMLHeadingElement>(null);
	useLayoutEffect(() => {
		const container = summaryTitle.current?.closest("dialog") ?? window;
		container.scrollTo(0, 0);
	}, [tab, detail]);
	const { catalogs, issue, focus, required } = useContext(DraftContext);
	const missing = missingFields(data, Object.keys(required ?? {}));
	const states = fieldStates(data, editable, missing);
	const canEditBoxes = editable || packing;
	const measurements = canEditBoxes ? measurementErrors(data, !editable) : [];
	const canEditMem = sites.some((site) => site.id === data.siteId && site.canPack);
	if (fresh && boxes.some((box) => box.mem) && !allowed.some((site) => site.id === data.siteId && site.canPack)) {
		states.missing.add("siteId");
	}
	for (const { name } of measurements) states.missing.add(name);
	const invalidRows = new Set<number>();
	for (const name of missing) {
		if (name.startsWith("lines.")) invalidRows.add(Number(name.split(".")[1]));
	}
	const reasonEntries = [...new Set(catalogs.causes?.map(({ name }) => name))].map((code) => ({ code }));
	useLayoutEffect(() => {
		if (!focus) return;
		const [section, index] = focus.name.split(".");
		select(section === "license" || section === "exportNote" ? "trade" :
			section === "lines" || section === "approvers" || section === "boxes" ? section : "header");
		open(section === "lines" || section === "boxes" ? Number(index) : null);
		const timer = requestAnimationFrame(() => {
			const field = required
				? document.querySelector<HTMLElement>('fieldset input[aria-invalid="true"]:enabled:not([readonly])')
				: document.getElementsByName(focus.name)[0];
			field?.focus({ preventScroll: true });
			field?.scrollIntoView({ block: "center" });
		});
		return () => cancelAnimationFrame(timer);
	}, [focus, required]);
	const disabled = !editable || busy;

	function switchTab (section: Section) {
		select(section);
		open(null);
	}

	function addLine () {
		materials.append({ ...emptyLine, ...accountingDefaults(data), id: crypto.randomUUID() }, { shouldFocus: false });
		select("lines");
		open(lines.length);
	}

	const [fitError, setFitError] = useState("");
	const line = tab === "lines" && detail !== null ? lines[detail] : undefined;
	const assigned = line && boxes.some((b) => !!b.contents[line.id]);
	const allocation = allocationError(data);
	if (allocation) states.missing.add(allocation.name);
	const error = issue ?? measurements[0] ?? weightError(data) ?? allocation;
	let summary = "Completa i campi in rosso.";
	if (missing.has("reason")) summary = "Seleziona la causale della spedizione.";
	if (missing.has("siteId")) summary = "Seleziona il sito della spedizione.";
	if (invalidRows.size) {
		const materials = [...invalidRows].sort((a, b) => a - b)
			.map((i) => lines[i].code?.trim() || `senza codice (riga ${i + 1})`);
		summary += materials.length === 1
			? ` Controlla il materiale ${materials[0]}.`
			: ` Controlla i materiali ${materials.join(", ")}.`;
	}
	const cost = total(lines.map((l) => product(l.unitValue, l.quantity)));
	const tabs = [
		{ id: "header", label: "Dati Principali" },
		{ id: "lines", label: "Merce (" + lines.length + ")" },
		{ id: "boxes", label: "Colli / Imballi (" + boxes.length + ")" },
		{ id: "attachments", label: "Allegati", separatorBefore: true },
		{ id: "trade", label: "Trade Compliance" },
		{ id: "approvers", label: "Approvazione (" + approvers.filter((row) => !row.separator).length + ")" },
	] as const;
	return (
		<PracticeLayout
			tabs={tabs}
			active={tab}
			onChange={switchTab}
			error={missing.size ? summary : error?.message || fitError}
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
					<h2 ref={summaryTitle}>Riepilogo RDS</h2>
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
			<MissingContext.Provider value={states}>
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
								invalid={states.missing.has("siteId") || issue?.name === "siteId"}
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
									{...register("openingDate")}
									data-pending={states.pending.has("openingDate") || undefined}
									aria-invalid={missing.has("openingDate") || issue?.name === "openingDate"}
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
									invalid={states.missing.has("reason") || issue?.name === "reason"}
									onSelect={(value) => onHeaderChange("reason", value)}
								/>
							</div>
						</div>
						<GroupsForm groups={shipmentFields} sites={sites}/>
						<Accounting/>
						<GroupsForm groups={additionalFields} sites={sites}/>
					</fieldset>
				)}
				{tab === "boxes" && <PackingSection detail={detail} open={open} editable={canEditBoxes}
				                                    canEditMem={canEditMem} busy={busy} packaging={catalogs.packaging ?? []}
				                                    missing={states.missing} issue={issue} checkFit={checkFit}
				                                    setFitError={setFitError}/>}
				{tab === "lines" && !line && <>
					<div className={s.summary}>
						<h2>Materiali</h2>
						{editable && <button type="button" className={app.outline} disabled={busy} onClick={addLine}>
							<Plus/> Aggiungi merce
						</button>}
					</div>
					<Materials lines={lines} boxes={boxes} filters={lineFilters} open={open}/>
				</>}
				{detail !== null && line && <>
					<div className={s.summary}>
						<button type="button" onClick={() => open(null)}><ArrowLeft/>Torna alla lista</button>
						{editable && <button type="button" disabled={busy || assigned} onClick={() => {
							if (!window.confirm("Eliminare il materiale?")) return;
							materials.remove(detail);
							open(null);
						}}><Trash2/>Elimina</button>}
					</div>
					{assigned && <p>Per eliminare la riga, dissocia prima la merce dai colli.</p>}
					<fieldset className={s.section} disabled={disabled}>
						<legend>Dettaglio materiale</legend>
						<GroupsForm sites={sites} groups={lineFields} prefix={"lines." + detail + "."}/>
						<Accounting index={detail}/>
					</fieldset>
					{line.createdAt && <Audit data={line}/>}
				</>}
				{tab === "trade" && <TradeCompliance data={data} disabled={disabled}/>}
				{tab === "approvers" && <Approvers sites={sites} editable={editable} busy={busy} record={record}/>}
			</MissingContext.Provider>
		</PracticeLayout>
	);
}
