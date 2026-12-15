import { useEffect, useState, useRef } from "react";
import { useForm, FormProvider } from "react-hook-form";
import { useNavigate, useParams } from "react-router";
import { PracticeForm } from "../../shared/practice/PracticeForm";
import { authProvider } from "../auth/Session";
import type { Catalogs, Site, Unit } from "./types";
import { dataProvider } from "../../dataProvider";
import s from "../../App.module.css";

import {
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

	const [issue, setIssue] = useState<Issue>();
	const [message, setMessage] = useState("");
	const [conflict, setConflict] = useState(false);
	const [denied, deny] = useState(false);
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

	const revise = handleSubmit(async () => {
		if (!record?.actions.includes("revise") || locked || saving.current) return;
		saving.current = true;
		try {
			const { data } = await dataProvider.custom!<RecordData>({
				url: url + "/revisions",
				method: "post",
				payload: { siteId: record.siteId, version: record.version },
			});
			refresh();
			navigate(data.self);
		} catch (e) {
			setMessage((e as Error).message || "Creazione della revisione non riuscita.");
			void authProvider.onError(e as { statusCode?: number });
		} finally {
			saving.current = false;
		}
	});
	const save = (returnTo?: string) => handleSubmit(async (data) => {
		if (!editable || locked || saving.current || denied) return;
		setIssue(undefined);
		setMessage("");
		if (!allowed.some((site) => site.id === data.siteId)) {
			setIssue({ name: "siteId", message: "Seleziona il sito della spedizione." });
			return;
		}
		if (!packing && !data.openingDate) {
			setIssue({ name: "openingDate", message: "Inserisci la data di apertura." });
			return;
		}
		if (!packing && !data.reason.trim()) {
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
		if (invalid) {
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
				response?: { data?: { fieldErrors?: Record<string, string> } };
			};
			const field = serverIssue(data, failure.response?.data?.fieldErrors);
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
			<DraftContext.Provider value={{ catalogs, units, issue }}>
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
					actions={
						record?.actions.includes("revise") && (
							<button type="button" className={s.primary} disabled={isSubmitting} onClick={revise}>
								Crea nuova revisione
							</button>
						)
					}
					alerts={
						<>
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
