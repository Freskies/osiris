import layout from "../../shared/practice/Practice.module.css";
import { Ban, CopyPlus } from "lucide-react";
import { useId, useEffect, useState, useRef } from "react";
import { useForm, FormProvider } from "react-hook-form";
import { useNavigate, useParams } from "react-router";
import { PracticeForm } from "../../shared/practice/PracticeForm";
import { authProvider } from "../auth/Session";
import type { Catalogs, Site, Unit } from "./types";
import { dataProvider } from "../../dataProvider";
import s from "../../App.module.css";

import {
	assignments,
	DraftContext,
	editableRow,
	serverIssue,
	type Issue,
	values,
	emptyHeader,
	allocationError,
	type Values,
	type RecordData,
} from "./DraftFields";
import { contactErrors, parsePhone } from "./contacts";
import { confirmAccounting } from "./Accounting";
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
	const [record, setRecord] = useState<RecordData>();

	const [required, setRequired] = useState<Record<string, string>>();
	const [issue, setIssue] = useState<Issue>();
	const [message, setMessage] = useState("");
	const [conflict, setConflict] = useState(false);
	const [denied, deny] = useState(false);
	const confirmation = useRef<HTMLDialogElement>(null);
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
		if (!record?.actions.includes(action) || locked || saving.current) return;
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
	const cancellable = record?.actions.includes("cancel");
	const revisable = record?.actions.includes("revise");
	const ready = editable && !packing && methods.watch("lines").length > 0 &&
		methods.watch("approvers").some((row) => !row.separator && (row.username.trim() || (row.role && (row.role !== "urs" || row.sites?.length || row.division))));
	const save = (returnTo?: string, submit = false) => handleSubmit(async (data) => {
		if (!editable || locked || saving.current || denied || confirmation.current?.open) return;
		setIssue(undefined);
		setMessage("");
		setRequired(undefined);
		if (!submit && !allowed.some((site) => site.id === data.siteId)) {
			setIssue({ name: "siteId", message: "Seleziona il sito della spedizione." });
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
		const invalid = allocationError(data);
		if (invalid && !submit) {
			setIssue(invalid);
			return;
		}
		if (!packing && !confirmAccounting(data)) return;
		saving.current = true;
		try {
			const { data: saved } = await dataProvider.custom!<RecordData>({
				url: packing ? url + "/boxes" : url,
				method: fresh ? "post" : "put",
				payload: packing ? {
					siteId: data.siteId,
					boxes: data.boxes.map(editableRow),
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
					boxes: data.boxes.map(editableRow),
					version: record?.version,
				},
			});
			setIssue(undefined);
			reset(values(saved));
			setRecord(saved);
			setConflict(false);
			refresh();
			if (returnTo) navigate(returnTo, { replace: fresh });
			else if (fresh) navigate(saved.self, { replace: true });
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
	if (!allowed.length || denied) return <p role="alert">Accesso alla bozza non consentito.</p>;
	if (!fresh && !record) return <p>{message || "Caricamento…"}</p>;
	return (
		<FormProvider {...methods}>
			<DraftContext.Provider
				value={{ catalogs, units, issue: required ? undefined : issue, focus: issue, required }}>
				<PracticeForm
					title={record?.number ?? preview}
					status={record?.status ?? "Bozza"}
					backTo="/rds"
					editable={!!editable}
					busy={isSubmitting || locked}
					onSave={save}
					onChange={(event) => {
						if (
							issue &&
							event.target instanceof HTMLElement &&
							event.target.getAttribute("name") === issue.name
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
					actions={(ready || revisable || cancellable) && <>
						{ready && <button type="button" className={s.primary} disabled={isSubmitting || locked}
						                  onClick={() => save(undefined, true)}>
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
							{cancellable &&
								<dialog ref={confirmation} className={layout.confirmation} aria-labelledby={titleId}>
									<h2 id={titleId}>Sei sicuro di voler annullare la RdS {record?.number}?</h2>
									<p>L’annullamento è irreversibile. Le firme e l’eventuale approvazione perderanno
										validità.</p>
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
							{record?.status === "Annullata" &&
								<p role="status">RdS annullata. Le eventuali firme non sono più valide.</p>}
							{Object.values(record?.decisions ?? {}).map(({ reason, signer }, i) =>
								reason && <p key={i} role="alert">Rifiutata da {signer} · {reason}</p>)}
							{packing && <p>Puoi modificare solo la sezione Colli / Imballi.</p>}
							{message && <p role="alert">{message}</p>}
							{conflict && (
								<p role="alert">
									Un altro operatore ha modificato la bozza. Le tue modifiche sono ancora qui.{" "}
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
