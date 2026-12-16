import { useEffect, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { dataProvider } from "../../dataProvider";
import app from "../../App.module.css";
import s from "./Permissions.module.css";

const roles = [
	{ code: "rds", label: "RdS", scope: "Tutte le sedi. Legge, compila e mette in firma le RdS." },
	{
		code: "urs",
		label: "Ufficio Ricezione & Spedizione",
		scope: "Nelle sedi selezionate gestisce entrate, uscite e giacenze. Legge import, export e RdS, cura gli imballi e consolida le RdS autorizzate.",
	},
	{ code: "customs", label: "Custom & Logistics", scope: "Tutte le sedi. Crea e modifica le pratiche import ed export e legge gli altri documenti." },
] as const;

type Role = typeof roles[number]["code"];
type Grant = { role: Role; sites: string[]; responsibleSites: string[]; responsible: boolean };
type PermissionsData = { isAdmin: boolean; sites: { id: string; name: string }[]; roles: Grant[]; version: number };
type Props = {
	username: string;
	close: () => void;
	refresh: () => void;
};

function toggle (sites: string[], id: string, checked: boolean) {
	return checked ? [...sites, id] : sites.filter((site) => site !== id);
}

export function roleNames (codes: string[]) {
	return roles.filter(({ code }) => codes.includes(code)).map(({ label }) => label).join(", ") || "Nessuno";
}

export function Permissions ({ username, close, refresh }: Props) {
	const url = "/api/users/permissions";
	const [admin, setAdmin] = useState(false);
	const [saved, setSaved] = useState<PermissionsData>();
	const [draft, setDraft] = useState<Grant[]>([]);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [reload, retry] = useState(0);

	useEffect(() => {
		let active = true;
		setBusy(true);
		setError("");
		dataProvider.custom!<PermissionsData>({ url, query: { username }, method: "get" }).then(({ data }) => {
			if (!active) return;
			setSaved(data);
			setAdmin(data.isAdmin);
			setDraft(data.roles);
			setNotice("");
		}).catch(() => {
			if (active) setError("Impossibile caricare i permessi.");
		}).finally(() => {
			if (active) setBusy(false);
		});
		return () => { active = false; };
	}, [url, username, reload]);

	const sites = saved?.sites ?? [];
	const office = draft.find((g) => g.role === "urs");
	const missingSites = office?.sites.length === 0;
	const changes: string[] = [];
	if (saved && admin !== saved.isAdmin) {
		changes.push(admin ? "Concedi accesso amministratore" : "Revoca accesso amministratore");
	}
	function describe (grant?: Grant) {
		if (!grant) return "Disabilitato";
		if (grant.role === "urs") {
			return sites.filter(({ id }) => grant.sites.includes(id))
				.map(({ id, name }) => name + (grant.responsibleSites.includes(id) ? " · di competenza" : " · assistenza"))
				.join(", ") || "Nessuna sede";
		}
		return "Tutte le sedi" + (grant.responsible ? " · di competenza" : " · assistenza");
	}

	for (const { code, label } of roles) {
		const before = describe(saved?.roles.find((g) => g.role === code));
		const after = describe(draft.find((g) => g.role === code));
		if (before !== after) changes.push(label + " — " + before + " → " + after);
	}

	function update (code: Role, grant?: Grant) {
		const next = draft.filter((g) => g.role !== code);
		if (grant) next.push(grant);
		setDraft(next);
		setNotice("");
	}

	async function save () {
		if (!saved || busy || !changes.length || missingSites) return;
		setBusy(true);
		setError("");
		try {
			const { data } = await dataProvider.custom!<{ version: number }>({
				url: url + "?username=" + encodeURIComponent(username),
				method: "put",
				payload: {
					version: saved.version,
					roles: draft,
					isAdmin: admin,
				},
			});
			setSaved({ ...saved, isAdmin: admin, roles: draft, version: data.version });
			setNotice("Permessi salvati.");
			refresh();
		} catch (failure) {
			const error = failure as { response?: { data?: { message?: string } } };
			setError(error.response?.data?.message ?? "Salvataggio non riuscito. Controlla i dati e riprova.");
		} finally {
			setBusy(false);
		}
	}

	function leave (action: () => void) {
		if (!changes.length || window.confirm("Scartare le modifiche ai permessi?")) action();
	}

	return (
		<section className={s.panel} aria-busy={busy}>
			<button disabled={busy} onClick={() => leave(close)}><ArrowLeft/> Tutti gli utenti</button>
			<h2>Ruoli · {username}</h2>
			<label className={s.add}>
				<input type="checkbox" checked={admin} disabled={busy || !saved}
					onChange={(e) => {
						setAdmin(e.target.checked);
						setNotice("");
					}}/>
				Amministratore
			</label>
			<p>Abilita uno o più ruoli. Spunta «Di competenza» per ricevere le attività del ruolo in Scrivania e le notifiche.
				Per la sola assistenza lascia la spunta vuota.</p>
			<fieldset disabled={busy || !saved} className={s.controls}>
				<legend>Ruoli abilitati ({draft.length})</legend>
				{roles.map(({ code, label, scope }) => {
					const grant = draft.find((g) => g.role === code);
					return (
						<div key={code} className={s.role}>
							<div>
								<label>
									<input type="checkbox" checked={!!grant} onChange={(e) => update(code,
										e.target.checked ? { role: code, responsible: false, sites: [], responsibleSites: [] } : undefined,
									)}/>
									<strong>{label}</strong>
								</label>
								<small>{scope}</small>
							</div>
							{code !== "urs" && <label>
								<input type="checkbox" disabled={!grant} checked={grant?.responsible ?? false}
									aria-label={"Di competenza · " + label}
									onChange={(e) => grant && update(code, { ...grant, responsible: e.target.checked })}/>
								Di competenza
							</label>}
							{code === "urs" && office && (
								<fieldset className={s.site}>
									<legend>Sedi dell’ufficio ({office.sites.length} di {sites.length})</legend>
									<button type="button" onClick={() => update("urs", {
										...office,
										responsibleSites: office.sites.length === sites.length ? [] : office.responsibleSites,
										sites: office.sites.length === sites.length ? [] : sites.map((item) => item.id),
									})}>
										{office.sites.length === sites.length ? "Deseleziona tutte" : "Seleziona tutte"}
									</button>
									<div className={s.options}>
										{sites.map(({ id, name }) => (
											<div key={id} className={s.siteRow}>
												<label>
													<input type="checkbox" checked={office.sites.includes(id)}
														onChange={(e) => update("urs", {
															...office,
															sites: toggle(office.sites, id, e.target.checked),
															responsibleSites: office.responsibleSites.filter((site) => site !== id),
														})}/>
													{name}
												</label>
												<label>
													<input type="checkbox" disabled={!office.sites.includes(id)}
														aria-label={"Di competenza · " + name}
														checked={office.responsibleSites.includes(id)}
														onChange={(e) => update("urs", {
															...office,
															responsibleSites: toggle(office.responsibleSites, id, e.target.checked),
														})}/>
													Di competenza
												</label>
											</div>
										))}
									</div>
									{missingSites && <p role="alert">Seleziona almeno una sede per l’ufficio.</p>}
								</fieldset>
							)}
						</div>
					);
				})}
			</fieldset>
			{!!changes.length && (
				<details open>
					<summary>Modifiche da salvare ({changes.length})</summary>
					{changes.map((change) => <p key={change}>{change}</p>)}
				</details>
			)}
			{notice && <p role="status">{notice}</p>}
			{error && <p role="alert">{error}</p>}
			<div className={s.actions}>
				<button className={app.primary} disabled={busy || missingSites || !changes.length} onClick={save}>
					<Check/> Salva permessi
				</button>
				<button disabled={busy} onClick={() => leave(() => retry(reload + 1))}>Ricarica</button>
			</div>
		</section>
	);
}
