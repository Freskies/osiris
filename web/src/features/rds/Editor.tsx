import { boxesForSave, allocationError, weightError } from "../../shared/packing/model";
import { editableRow, type Issue } from "../../shared/practice/fieldTypes";
import layout from "../../shared/practice/Practice.module.css";
import { Ban, CopyPlus, PackageCheck } from "lucide-react";
import { useId, useEffect, useState, useRef } from "react";
import { useForm, FormProvider } from "react-hook-form";
import { useLocation, useNavigate, useParams } from "react-router";
import { PracticeForm } from "../../shared/practice/PracticeForm";
import { authProvider } from "../auth/Session";
import type { Catalogs, Site, Unit } from "./types";
import { dataProvider } from "../../dataProvider";
import s from "../../App.module.css";

import {
	assignments,
	draftRequirements,
	measurementErrors,
	DraftContext,
	serverIssue,
	values,
	emptyHeader,
	readyToConsolidate,
	type Values,
	type RecordData,
} from "./DraftFields";
import { contactErrors, parsePhone } from "./contacts";
import { accountingDefaults, accountingDifferences } from "./Accounting";
import { Shipment } from "./Shipment";

export function Editor ({
	                        catalogs,
	                        units,
	                        sites,
	                        user,
	                        refresh,
	                        locked,
	                     }: {
	catalogs: Catalogs;
	units: Unit[];
	sites: Site[];
	user: string;
	refresh: () => void;
	locked: boolean;
}) {
	const { id } = useParams();
	const fresh = id === "nuova";
	const url = fresh ? "/api/rds" : "/api/rds/" + encodeURIComponent(id!);
	const allowed = sites.filter((site) => !fresh || site.canCreate);
	const navigate = useNavigate();
	const { state } = useLocation();
	const back = {
		label: state?.from === "/" ? "Torna alla Scrivania" : "Torna alla lista delle pratiche",
		go: () => state?.from === "/" || state?.from === "/rds" ? navigate(-1) : navigate("/rds", { replace: true }),
	};
	const [record, setRecord] = useState<RecordData>();

	const [required, setRequired] = useState<Record<string, string>>();
	const [issue, setIssue] = useState<Issue>();
	const [message, setMessage] = useState("");
	const [conflict, setConflict] = useState(false);
	const [denied, deny] = useState(false);
	const confirmation = useRef<HTMLDialogElement>(null);
	const consolidation = useRef<HTMLDialogElement>(null);
	const accounting = useRef<HTMLDialogElement>(null);
	const [pending, setPending] = useState<{ rows: number[]; afterSave?: () => void; submit: boolean }>();
	const titleId = useId();
	const saving = useRef(false);
	const methods = useForm<Values>({
		defaultValues: {
			...emptyHeader,
			openingDate: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" }),
			siteId: "",
			lines: [],
			boxes: [],
			approvers: [],
		},
	});
	const {
		handleSubmit,
		reset,
		formState: { isDirty, isSubmitting },
	} = methods;
	const [siteId, openingDate] = methods.watch(["siteId", "openingDate"]);
	const site = allowed.find((item) => item.id === siteId);
	const year = openingDate.slice(0, 4);
	const preview = site?.code && year ? `RDS${year}${site.code}${site.nextByYear?.[year] ?? "1"}` : "RDS";
	const packing = !!record?.actions.includes("pack");
	const editable = fresh || packing || record?.actions.includes("edit");
	useEffect(() => {
		if (fresh || locked) return;
		let active = true;

		async function load () {
			try {
				const { data } = await dataProvider.custom!<RecordData>({ url, method: "get" });
				if (!active || saving.current) return;
				if (isDirty) {
					if (data.version !== record?.version) setConflict(true);
					if (!data.actions.includes(packing ? "pack" : "edit")) deny(true);
				} else {
					reset(values(data));
					setRecord(data);
				}
			} catch (e) {
				if (!active) return;
				const error = e as { statusCode: number };
				if ([403, 404].includes(error.statusCode)) deny(true);
				else setMessage("Caricamento non riuscito. Riprova.");
				void authProvider.onError(error);
			}
		}

		if (!record || isDirty) void load();
		window.addEventListener("focus", load);
		return () => {
			active = false;
			window.removeEventListener("focus", load);
		};
	}, [locked, url, isDirty, record?.version, reset, fresh, packing]);

	const perform = (action: "cancel" | "revise") => handleSubmit(async () => {
		if (!record || (!record.actions.includes(action) && !(action === "cancel" && record.canCancelConsolidated)) || locked || saving.current) return;
		saving.current = true;
		try {
			const { data } = await dataProvider.custom!<RecordData>({
				url: url + (action === "cancel" ? "/cancel" : "/revisions"),
				method: "post",
				payload: { siteId: record.siteId, version: record.version },
			});
			refresh();
			if (action === "revise") navigate(data.self);
			else {
				reset(values(data));
				setRecord(data);
				setMessage("");
				setConflict(false);
				setIssue(undefined);
				setRequired(undefined);
			}
		} catch (e) {
			setMessage((e as Error).message || "Operazione non riuscita.");
			void authProvider.onError(e as { statusCode?: number });
		} finally {
			saving.current = false;
		}
	})();
	const cancellable = record?.actions.includes("cancel") || record?.canCancelConsolidated;
	const revisable = record?.actions.includes("revise");
	const ready = editable && !packing && methods.watch("lines").length > 0 &&
		methods.watch("approvers").some((row) => !row.separator && (row.username.trim() || (row.role && (row.role !== "urs" || row.sites?.length || row.division))));
	const canConsolidate = packing && record?.status === "Autorizzata" && record.actions.includes("consolidate") &&
		readyToConsolidate(methods.watch("lines"), methods.watch("boxes"));
	const save = (afterSave?: () => void, options: {
		submit?: boolean;
		keepDifferences?: boolean;
		consolidate?: boolean
	} = {}) => handleSubmit(async (data) => {
		const { submit = false, keepDifferences, consolidate } = options;
		if (consolidate && !canConsolidate) return;
		if (!editable || locked || saving.current || denied) return;
		if (confirmation.current?.open || consolidation.current?.open || accounting.current?.open) return;
		setIssue(undefined);
		setMessage("");
		setRequired(undefined);
		if (!submit && !allowed.some((site) => site.id === data.siteId)) {
			setIssue({ name: "siteId", message: "Seleziona il sito della spedizione." });
			return;
		}
		if (fresh && data.boxes.some((box) => box.mem) && !sites.some((item) => item.id === data.siteId && item.canPack)) {
			setIssue({
				name: "siteId",
				message: "Per salvare i bollini MEM scegli una sede in cui hai il ruolo Ufficio Ricezione e Spedizione.",
			});
			return;
		}
		if (!submit && !packing && !data.reason.trim()) {
			setIssue({ name: "reason", message: "Seleziona la causale della spedizione." });
			return;
		}
		const { phoneCountry, ...draft } = data;
		const error = Object.entries(contactErrors(data)).find(([, message]) => message);
		if (error && !packing) {
			setIssue({ name: error[0], message: error[1] });
			return;
		}
		const invalid = measurementErrors(data, packing)[0] ?? weightError(data) ?? allocationError(data);
		if (invalid) {
			setIssue(invalid);
			return;
		}
		if (!packing && !submit) {
			const fields = draftRequirements(data);
			const field = serverIssue(data, fields);
			if (field) {
				setRequired(fields);
				setIssue(field);
				return;
			}
		}
		if (!packing && !keepDifferences) {
			const rows = accountingDifferences(data);
			if (rows.length) {
				setPending({ rows, afterSave, submit });
				accounting.current?.showModal();
				return;
			}
		}
		const boxes = boxesForSave(data);
		saving.current = true;
		try {
			const { data: saved } = await dataProvider.custom!<RecordData>({
				url: packing ? url + "/boxes" : url,
				method: fresh ? "post" : "put",
				payload: packing ? {
					siteId: data.siteId,
					consolidate,
					boxes,
					version: record?.version,
				} : {
					...draft,
					approvers: assignments(data.approvers),
					submit: submit || undefined,
					currencyName: draft.currencyName ||
						catalogs.currencies?.find(({ code }) => code === draft.currency)?.name || "",
					contact: data.contact.trim(),
					email: data.email.trim(),
					phone: parsePhone(data.phone, phoneCountry)?.number ?? "",
					lines: data.lines.map(editableRow),
					boxes,
					version: record?.version,
				},
			});
			setIssue(undefined);
			reset(values(saved));
			setRecord(saved);
			setConflict(false);
			refresh();
			if (afterSave) afterSave();
			else if (fresh) navigate(saved.self, { replace: true, state });
		} catch (e) {
			window.scrollTo(0, 0);
			const failure = e as {
				message?: string;
				statusCode: number;
				response?: { data?: { code?: string; fieldErrors?: Record<string, string> } };
			};
			const problem = failure.response?.data;
			if (problem?.code === "required_fields") setRequired(problem.fieldErrors ?? {});
			const field = serverIssue(data, problem?.fieldErrors);
			if (field) {
				setIssue(field);
				return;
			}
			if (failure.statusCode === 409) setConflict(true);
			else if ([403, 404].includes(failure.statusCode)) deny(true);
			else if (failure.statusCode !== 401)
				setMessage(
					failure.message ||
					(failure.statusCode
						? "Il server ha rifiutato il salvataggio (HTTP " +
						failure.statusCode +
						"). Le modifiche sono ancora qui."
						: "Nessuna risposta dal server. Verifica la connessione prima di riprovare."),
				);
			void authProvider.onError(failure);
		} finally {
			saving.current = false;
		}
	})();

	function resumeSave (align: boolean) {
		if (!pending || locked || saving.current) return;
		accounting.current?.close();
		if (align) {
			const draft = methods.getValues();
			const header = accountingDefaults(draft);
			draft.lines.forEach((line, index) => {
				methods.setValue(`lines.${index}`, { ...line, ...header }, { shouldDirty: true });
			});
		}
		void save(pending.afterSave, { submit: pending.submit, keepDifferences: !align });
	}

	if (!allowed.length || denied) return <p role="alert">Accesso alla bozza non consentito.</p>;
	if (!fresh && !record) return <p>{message || "Caricamento…"}</p>;
	return (
		<FormProvider {...methods}>
			<DraftContext.Provider
				value={{ catalogs, units, issue: required ? undefined : issue, focus: issue, required }}>
				<PracticeForm
					title={record?.number ?? preview}
					status={record?.status ?? "Bozza"}
					back={back}
					editable={!!editable}
					busy={isSubmitting || locked}
					onSave={save}
					saveLabel={packing && record?.status !== "Bozza" ? "Salva colli" : undefined}
					onChange={(event) => {
						if (
							issue &&
							event.target instanceof HTMLElement &&
							(event.target.getAttribute("name") === issue.name || issue.name.startsWith("boxes."))
						) {
							setIssue(undefined);
						}
					}}
					subtitle={
						record
							? "Richiesta di Spedizione"
							: !siteId
								? "Seleziona il sito per vedere il progressivo"
								: "Numero provvisorio fino al salvataggio"
					}
					actions={(record?.canDispatch || ready || revisable || cancellable || canConsolidate) && <>
						{record?.canDispatch && <button type="button" className={s.primary} disabled={locked || isSubmitting}
						                                onClick={() => navigate("/ddc/nuova/" + record.id, { state: { from: location.pathname } })}>Crea
							DDC</button>}
						{canConsolidate && <button type="button" className={s.primary} disabled={isSubmitting || locked}
						                           onClick={() => consolidation.current?.showModal()}>
							<PackageCheck/> Consolida
						</button>}
						{ready && <button type="button" className={s.primary} disabled={isSubmitting || locked}
						                  onClick={() => save(undefined, { submit: true })}>
							Invia in firma
						</button>}
						{revisable && <button type="button" className={s.primary} disabled={isSubmitting || locked}
						                      onClick={() => void perform("revise")}>
							<CopyPlus/> Crea nuova RdS in bozza
						</button>}
						{cancellable && <button type="button" className={s.outline} disabled={isSubmitting || locked}
						                        onClick={() => confirmation.current?.showModal()}>
							<Ban/> Annulla RdS
						</button>}
					</>}
					alerts={
						<>
							<dialog ref={accounting} className={layout.confirmation} aria-labelledby="accounting-title"
							        aria-describedby="accounting-rows" onClose={() => setPending(undefined)}>
								<h2 id="accounting-title">Dati contabili diversi dalla testata</h2>
								<p id="accounting-rows">
									{pending?.rows.length === 1 ? "Riga merce interessata" : "Righe merce interessate"}
									{" · "}{pending?.rows.join(", ")}
								</p>
								<p>Uniformando tutte le righe, copierai dalla testata anche i campi contabili vuoti.</p>
								<div>
									<button type="button" onClick={() => accounting.current?.close()}>Annulla</button>
									<button type="button" className={s.outline} disabled={locked || isSubmitting}
									        onClick={() => resumeSave(false)}>
										{pending?.submit ? "Invia comunque" : "Salva comunque"}
									</button>
									<button type="button" className={s.primary} disabled={locked || isSubmitting}
									        onClick={() => resumeSave(true)}>
										Uniforma alla testata e {pending?.submit ? "invia" : "salva"}
									</button>
								</div>
							</dialog>
							{canConsolidate &&
								<dialog key={record.version} ref={consolidation} className={layout.confirmation}
								        aria-labelledby="consolidation-title" aria-describedby="consolidation-warning">
									<h2 id="consolidation-title">Consolidare la RDS {record.number}?</h2>
									<p id="consolidation-warning">
										Dopo il consolidamento non potrai più modificare la RDS, nemmeno i colli e gli imballi.
									</p>
									<div>
										<button type="button" onClick={() => consolidation.current?.close()}>
											Torna alla RDS
										</button>
										<button type="button" className={s.primary} disabled={isSubmitting || locked}
										        onClick={() => {
											        consolidation.current?.close();
											        void save(undefined, { consolidate: true });
										        }}>
											Conferma consolidamento
										</button>
									</div>
								</dialog>}
							{cancellable &&
								<dialog ref={confirmation} className={layout.confirmation} aria-labelledby={titleId}>
									<h2 id={titleId}>Sei sicuro di voler annullare la RdS {record?.number}?</h2>
									<p>L’annullamento è irreversibile. Le firme e l’eventuale approvazione perderanno
										validità.</p>
									{record?.canCancelConsolidated &&
										<p>Le DDC in bozza saranno annullate. Le DDC confermate resteranno valide. Non potrai più
											spedire i colli residui.</p>}
									{isDirty && <p>Perderai anche le modifiche non salvate.</p>}
									<div>
										<button type="button" onClick={() => confirmation.current?.close()}>Torna alla RdS
										</button>
										<button type="button" className={s.primary} disabled={isSubmitting || locked}
										        onClick={() => {
											        confirmation.current?.close();
											        void perform("cancel");
										        }}>Conferma annullamento
										</button>
									</div>
								</dialog>}
							{Object.values(record?.decisions ?? {}).map(({ reason, signer }, i) =>
								reason && <p key={i} role="alert">Rifiutata da {signer} · {reason}</p>)}
							{message && <p role="alert">{message}</p>}
							{conflict && (
								<p role="alert">
									Un altro operatore ha modificato la RDS. Le tue modifiche sono ancora qui.{" "}
									<a href={record?.self} target="_blank" rel="noreferrer">
										Confronta la versione salvata
									</a>
								</p>
							)}
						</>
					}
				>
					<Shipment
						sites={sites}
						allowed={allowed}
						record={record}
						user={user}
						fresh={fresh}
						editable={!!editable && !packing}
						packing={packing}
						busy={isSubmitting}
						onHeaderChange={(name, value) => {
							methods.setValue(name, value, { shouldDirty: true });
							if (issue?.name === name) setIssue(undefined);
						}}
					/>
				</PracticeForm>
			</DraftContext.Provider>
		</FormProvider>
	);
}
