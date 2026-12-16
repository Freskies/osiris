import { useRef, useState, useEffect } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { dataProvider } from "../../dataProvider";
import { PracticeForm } from "../../shared/practice/PracticeForm";
import { PracticeLayout } from "../../shared/practice/PracticeLayout";
import { Audit } from "../../shared/practice/Audit";
import type { AuditData } from "../../shared/practice/fieldTypes";
import { PackingSection } from "../../shared/packing/PackingSection";
import { packed } from "../../shared/packing/model";
import { display, product, quantityLabel, total } from "../../shared/decimal";
import { ListView } from "../../shared/list/ListView";
import { useColumnFilters } from "../../shared/list/useColumnFilters";
import { CatalogPicker } from "../../shared/catalog/CatalogPicker";
import { Accounting } from "../rds/Accounting";
import { DraftContext, emptyHeader, GroupsForm, MissingContext, type Values } from "../rds/DraftFields";
import { additionalFields, lineFields, shipmentFields } from "../rds/fields";
import { contactErrors, parsePhone, phoneFields } from "../rds/contacts";
import type { PageProps } from "./DispatchPage";
import app from "../../App.module.css";
import fields from "../../shared/practice/Fields.module.css";

const transport = {
	"Trasporto": {
		pickup: ["Data ritiro", "date"], pickupTime: ["Ora ritiro", "time"], carrier: ["Vettore", "party"],
		carrierDocument: ["Documento trasportatore", "text"], appearance: ["Aspetto colli", "text"],
		transport: ["Trasporto", "text"], unloading: ["Scarico", "text"],
		exportRef: ["Numero export", "text"], invoice: ["Numero fattura", "text"], invoiceDate: ["Data fattura", "date"],
		awb: ["AWB", "text"], hawb: ["HAWB", "text"],
	},
} as const;
const required = ["pickup", "carrier", "carrierDocument", "appearance"] as const;
type Form = Values & Record<keyof typeof transport.Trasporto, string> & { roots: string[] };
export type Dispatch = AuditData & {
	id: string;
	number: string;
	site: string;
	requester: string;
	status: string;
	version: number;
	source: string;
	sourceId: string;
	header: Partial<Omit<Form, "lines" | "boxes" | "roots" | "approvers">> & { phone: string; countryCode: string };
	editable: boolean;
	roots: string[];
	lines: Values["lines"];
	boxes: Values["boxes"];
};
type Section = "main" | "boxes" | "lines";

function materials (record: Dispatch, roots: string[]) {
	const selected = record.boxes.filter(box => roots.includes(box.id));
	return record.lines.map(line => ({ ...line, quantity: display(packed(selected, line.id)) }));
}

function draft (record: Dispatch) {
	return {
		...emptyHeader, ...record.header, ...phoneFields(record.header.phone, record.header.countryCode),
		roots: record.roots, boxes: record.boxes, lines: materials(record, record.roots)
	};
}

export function DispatchEditor ({ initial, url, fresh, catalogs, units, locked, refresh }: PageProps & {
	initial: Dispatch;
	url: string
}) {
	const [record, update] = useState(initial);
	const methods = useForm<Form>({ defaultValues: draft(initial) });
	const { watch, register, handleSubmit, reset, setValue, formState: { isDirty, isSubmitting } } = methods;
	const values = watch();
	const [section, select] = useState<Section>(fresh ? "boxes" : "main");
	const [detail, open] = useState<number | null>(null);
	const [message, notify] = useState("");
	const [attempted, attempt] = useState(false);
	const filters = useColumnFilters();
	const { state } = useLocation();
	const navigate = useNavigate();
	const cache = useQueryClient();
	const saving = useRef(false);
	useEffect(() => {
		if (initial.version <= record.version || isSubmitting) return;
		if (isDirty) notify("Un collega ha modificato la DDC. Le tue modifiche sono ancora qui.");
		else {
			update(initial);
			reset(draft(initial));
			open(null);
		}
	}, [initial, record.version, isDirty, isSubmitting, reset]);
	const busy = locked || isSubmitting;
	const editable = record.editable;
	const visible = values.lines.map((line, index) => ({ line, index })).filter(({ line }) => line.quantity !== "0");
	const missing = new Set<string>(), pending = new Set<string>();
	for (const key of required) if (editable && !values[key]?.trim()) (attempted ? missing : pending).add(key);
	const errors = contactErrors(values);
	const contact = Object.entries(errors).find(([, error]) => error);
	const current = detail === null ? undefined : values.lines[detail];

	function show (next: Section) {
		select(next);
		open(null);
		window.scrollTo(0, 0);
	}

	function toggle (id: string) {
		const roots = values.roots.includes(id) ? values.roots.filter(root => root !== id) : [...values.roots, id];
		setValue("roots", roots, { shouldDirty: true });
		setValue("lines", materials(record, roots));
		notify("");
	}

	const save = (action: "save" | "confirm" | "cancel", after?: () => void) => handleSubmit(async data => {
		if (saving.current || !editable || locked) return;
		const cancel = action === "cancel";
		const confirm = action === "confirm";
		attempt(confirm);
		notify("");
		if (!cancel) {
			if (!data.roots.length) {
				show("boxes");
				notify("Seleziona almeno un collo.");
				return;
			}
			const key = confirm ? required.find(field => !data[field]?.trim()) : undefined;
			if (key || contact) {
				show("main");
				notify(key ? "Completa i dati di trasporto in rosso." : contact![1]);
				requestAnimationFrame(() => document.getElementsByName(key ?? contact![0])[0]?.focus());
				return;
			}
		}
		if (cancel && !window.confirm("Annullare la DDC? I colli torneranno disponibili sulla RDS.")) return;
		if (confirm && !window.confirm("Confermare la DDC? Non potrai più modificarla o annullarla.")) return;
		const header = Object.fromEntries(Object.keys(record.header).map(key => [key, data[key as keyof Form]]));
		header.phone = parsePhone(data.phone, data.phoneCountry)?.number ?? "";
		saving.current = true;
		try {
			const { data: saved } = await dataProvider.custom!<Dispatch>({
				url: cancel ? "/api/ddc/cancel/" + record.id : url, method: fresh || cancel ? "post" : "put",
				payload: cancel ? { version: record.version } : {
					version: record.version,
					header,
					roots: data.roots,
					confirm
				},
			});
			reset(draft(saved));
			update(saved);
			open(null);
			attempt(false);
			refresh();
			void cache.invalidateQueries({ queryKey: ["ddc"], predicate: q => typeof q.queryKey[2] === "boolean" });
			if (after) after();
			else if (fresh) navigate("/ddc/" + saved.id, { replace: true, state });
		} catch (e) {
			notify((e as {
				response?: { data?: { message?: string } }
			}).response?.data?.message || (e as Error).message || "Salvataggio non riuscito. Riprova.");
		} finally {saving.current = false}
	})();

	return <FormProvider {...methods}>
		<DraftContext.Provider value={{ catalogs, units }}>
			<MissingContext.Provider value={{ missing, pending }}>
				<PracticeForm title={record.number || "Nuova DDC"} status={record.status}
				              subtitle={"Uscita Merce · " + record.site + " · Nazionale"}
				              back={{
					              label: "Torna alla lista",
					              go: () => state?.from ? navigate(-1) : navigate("/ddc", { replace: true })
				              }}
				              editable={editable} busy={busy} onSave={after => void save("save", after)}
				              onChange={() => notify("")}
				              actions={editable && <>
					              <button type="button" className={app.primary} disabled={busy}
					                      onClick={() => void save("confirm")}>Conferma DDC
					              </button>
					              {!fresh && <button type="button" className={app.outline} disabled={busy}
					                                 onClick={() => void save("cancel")}>Annulla DDC</button>}
				              </>}>
					<PracticeLayout<Section> tabs={[{ id: "main", label: "Dati Principali" }, {
						id: "lines",
						label: "Merce",
						count: visible.length
					},
						{ id: "boxes", label: "Colli / Imballi", count: values.roots.length }]} active={section}
					                         onChange={show}
					                         error={message} dirty={isDirty} updatedAt={record.updatedAt} summary={<>
						<h2>Riepilogo DDC</h2>
						<p>RDS <Link to={"/rds/" + record.sourceId}>{record.source}</Link></p>
						<p>Richiedente RDS <strong>{record.requester}</strong></p>
						<p>Compilatore DDC <strong>{record.createdBy}</strong></p>
						<p>Colli selezionati <strong>{values.roots.length}</strong></p>
						<p>Materiali <strong>{visible.length}</strong></p>
						<p>Valore
							totale <strong>{display(total(visible.map(({ line }) => product(line.quantity, line.unitValue))))} {values.currency}</strong>
						</p>
						<Audit data={record}/>
					</>}>
						{section === "main" && <fieldset className={fields.section} disabled={!editable || busy}>
							<legend>Pratica</legend>
							<div className={fields.grid}>
								<label>Data apertura<input readOnly
								                           value={record.createdAt ? new Date(record.createdAt).toLocaleDateString("it-IT") : "Al salvataggio"}/></label>
								<label>Divisione<input {...register("division")}/></label>
								<CatalogPicker name="reason" label="Causale" value={values.reason} confirmOnBlur={false}
								               entries={(catalogs.causes ?? []).map(({ name }) => ({ code: name }))}
								               onSelect={value => setValue("reason", value, { shouldDirty: true })}/>
								<label className={fields.fullRow}>Note<textarea rows={2} {...register("notes")}/></label>
							</div>
							<GroupsForm groups={transport}/>
							<GroupsForm groups={{
								Destinatario: shipmentFields.Destinatario,
								"Ordini e contratti": shipmentFields["Ordini e contratti"]
							}}/>
							<Accounting/>
							<GroupsForm groups={{
								Proprietario: additionalFields.Proprietario, Cessionario: additionalFields.Cessionario,
								"Altre informazioni": additionalFields["Altre informazioni"]
							}}/>
						</fieldset>}
						{section === "boxes" && <PackingSection detail={detail} open={open} editable={false} busy={busy}
						                                        packaging={catalogs.packaging ?? []} missing={missing}
						                                        selection={editable ? {
							                                        ids: values.roots,
							                                        toggle
						                                        } : undefined}/>}
						{section === "lines" && (current && detail !== null ? <>
							<button type="button" onClick={() => open(null)}>Torna alla lista</button>
							<fieldset disabled className={fields.section}>
								<legend>Dettaglio materiale</legend>
								<GroupsForm groups={lineFields} prefix={"lines." + detail + "."}/>
								<Accounting index={detail}/>
							</fieldset>
							<Audit data={current}/>
						</> : <ListView label="Merce" rows={visible} rowKey={({ line }) => line.id} filters={filters} openRow
						                empty={<p
							                className={app.empty}>{values.roots.length ? "Nessun risultato." : "Seleziona i colli in Colli / Imballi."}</p>}
						                columns={[
							                {
								                key: "code",
								                label: "Materiale",
								                width: 200,
								                rowHeader: true,
								                value: ({ line }) => line.code + " " + line.description,
								                render: ({ line, index }) => <>
									                <button type="button" onClick={() => open(index)}>{line.code}</button>
									                <em>{line.description}</em></>
							                },
							                { key: "lot", label: "Batch", width: 130, value: ({ line }) => line.lot },
							                {
								                key: "quantity",
								                label: "Quantità",
								                width: 115,
								                kind: "number",
								                value: ({ line }) => line.quantity,
								                render: ({ line }) => quantityLabel(line.quantity, line.unit)
							                },
							                {
								                key: "weight",
								                label: "Peso netto",
								                width: 135,
								                kind: "number",
								                value: ({ line }) => display(product(line.quantity, line.unitWeight)),
								                render: ({ line }) => quantityLabel(display(product(line.quantity, line.unitWeight)), "kg")
							                },
						                ]}/>)}
					</PracticeLayout>
				</PracticeForm>
			</MissingContext.Provider>
		</DraftContext.Provider>
	</FormProvider>;
}
