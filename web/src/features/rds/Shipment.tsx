import { TradeCompliance } from "./TradeCompliance";
import { Approvers } from "./Approvers";
import { PracticeLayout } from "../../shared/practice/PracticeLayout";
import { useColumnFilters } from "../../shared/list/useColumnFilters";
import { Materials, Packages } from "./ShipmentLists";
import { Contents } from "./Contents";
import { dataProvider } from "../../dataProvider";
import { useEffect, useContext, useLayoutEffect, useRef, useState } from "react";
import { useFieldArray, useFormContext } from "react-hook-form";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import {
	allocationError,
	weightError,
	Audit,
	defaults,
	display,
	DraftContext,
	emptyLine,
	GroupsForm,
	fieldStates,
	measurementErrors,
	MissingContext,
	missingFields,
	product,
	type RecordData,
	total,
	type Values,
} from "./DraftFields";
import { additionalFields, boxFields, lineFields, shipmentFields } from "./fields";
import type { Site } from "./types";
import { Accounting, accountingDefaults } from "./Accounting";
import { CatalogPicker } from "../../shared/catalog/CatalogPicker";
import app from "../../App.module.css";
import s from "./Shipment.module.css";

function geometry (boxes: Values["boxes"]) {
	return boxes.map(({ id, boxId, parentId, length, width, height }) => ({
		id,
		boxId,
		parentId,
		length,
		width,
		height
	}));
}

async function checkFit (boxes: ReturnType<typeof geometry>) {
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
		getValues,
		watch,
		control,
		setValue,
		formState: { isDirty },
	} = useFormContext<Values>();
	const data = watch();
	const { lines, boxes, approvers } = data;
	const materials = useFieldArray({ control, name: "lines", keyName: "key" });
	const parcels = useFieldArray({ control, name: "boxes", keyName: "key" });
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
	const canEditBoxes = editable || record?.actions.includes("pack");
	const measurements = canEditBoxes ? measurementErrors(data, !editable) : [];
	if (canEditBoxes && sites.some((site) => site.id === data.siteId && site.canPack)) {
		boxes.forEach((box, index) => {
			if (!box.mem?.trim()) states.pending.add("boxes." + index + ".mem");
		});
	}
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
	const canEditSection = editable || (tab === "boxes" && canEditBoxes);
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
		parcels.append({
			...defaults(boxFields),
			id: crypto.randomUUID(),
			parentId: "",
			contents: {}
		}, { shouldFocus: false });
		select("boxes");
		open(boxes.length);
	}

	const [fitError, setFitError] = useState("");
	const [checking, setChecking] = useState(false);
	const fitRequest = useRef(0);
	const dimensions = JSON.stringify(geometry(boxes));
	useEffect(() => {
		setFitError("");
		if (tab !== "boxes" || !canEditSection) return;
		const snapshot: ReturnType<typeof geometry> = JSON.parse(dimensions);
		if (!snapshot.some((b) => b.parentId)) return;
		const request = ++fitRequest.current;
		const timer = setTimeout(async () => {
			const message = await checkFit(snapshot);
			if (request === fitRequest.current) setFitError(message);
		}, 200);
		return () => {
			fitRequest.current++;
			clearTimeout(timer);
		};
	}, [dimensions, tab, detail, canEditSection]);

	async function moveBox (id: string, parentId: string) {
		if (disabled || checking || id === parentId) return;
		const source = boxes.find((box) => box.id === id);
		if (!source || (parentId && !boxes.some((box) => box.id === parentId))) return;
		const descendants = new Set<string>([id]);
		let changed = true;
		while (changed) {
			changed = false;
			for (const box of boxes) {
				if (box.parentId && descendants.has(box.parentId) && !descendants.has(box.id)) {
					descendants.add(box.id);
					changed = true;
				}
			}
		}
		if (parentId && descendants.has(parentId)) return;
		const index = boxes.indexOf(source);
		fitRequest.current++;
		setFitError("");
		if (parentId) {
			setChecking(true);
			const proposed = geometry(boxes);
			proposed[index].parentId = parentId;
			const message = await checkFit(proposed);
			setChecking(false);
			if (getValues("boxes")[index]?.id !== id || dimensions !== JSON.stringify(geometry(getValues("boxes")))) return;
			if (message) {
				setFitError(message);
				return;
			}
		}
		setValue(`boxes.${index}.parentId`, parentId, { shouldDirty: true });
	}

	function removeBox (index: number) {
		const box = boxes[index];
		if (!box) return;
		// Keep child containers and their contents reachable after the parent is removed.
		setValue("boxes", boxes.flatMap((candidate) => {
			if (candidate.id === box.id) return [];
			return [candidate.parentId === box.id ? { ...candidate, parentId: box.parentId ?? "" } : candidate];
		}), { shouldDirty: true });
		open(null);
	}

	const line = tab === "lines" && detail !== null ? lines[detail] : undefined;
	const box = tab === "boxes" && detail !== null ? boxes[detail] : undefined;

	function toolbar (manage?: React.ReactNode) {
		if (detail === null) return null;
		return (<div className={box ? s.boxToolbar : s.summary}>
			<button type="button" onClick={() => open(null)}>
				<ArrowLeft/>
				Torna alla lista
			</button>
			{manage}
			{canEditSection && (
				<button
					type="button"
					disabled={busy || assigned}
					onClick={() => {
						if (
							window.confirm(
								line
									? "Eliminare il materiale?"
									: "Eliminare il collo? Le quantità assegnate torneranno disponibili e gli imballi figli resteranno nel suo contenitore padre.",
							)
						) {
							if (line) materials.remove(detail);
							else removeBox(detail);
							if (line) open(null);
						}
					}}
				>
					<Trash2/>
					Elimina
				</button>
			)}
		</div>);
	}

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
							<Packages lines={lines} boxes={boxes} open={open}
							          move={canEditSection ? moveBox : undefined} disabled={busy || checking}/>
						)}
					</>
				)}
				{detail !== null && (line || box) && (
					<>
						{box ? <Contents index={detail} disabled={disabled} toolbar={toolbar}/> : toolbar()}
						{assigned && <p>Per eliminare la riga, dissocia prima la merce dai colli.</p>}
						<fieldset className={s.section} disabled={disabled}>
							<legend>{line ? "Dettaglio materiale" : "Dettaglio collo"}</legend>
							<GroupsForm
								sites={sites}
								groups={line ? lineFields : boxFields}
								prefix={(line ? "lines." : "boxes.") + detail + "."}
								index={line ? undefined : detail}
							/>
							{line && <Accounting index={detail}/>}
						</fieldset>
						{(!line || line.createdAt) && <Audit data={line || box}/>}
					</>
				)}
				{tab === "trade" && <TradeCompliance data={data} disabled={disabled}/>}
				{tab === "approvers" && <Approvers sites={sites} editable={!!canEditSection} busy={busy} record={record}/>}
			</MissingContext.Provider>
		</PracticeLayout>
	);
}
