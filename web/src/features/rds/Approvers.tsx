import { useQuery } from "@tanstack/react-query";
import { dataProvider } from "../../dataProvider";
import { CatalogPicker } from "../../shared/catalog/CatalogPicker";
import { ClearButton } from "../../shared/SearchField";
import { useEffect, useRef, useState } from "react";
import { useFieldArray, useFormContext } from "react-hook-form";
import {
	ArrowDown,
	ArrowUp,
	GripVertical,
	Pencil,
	Plus,
	SeparatorHorizontal,
	Trash2,
	UsersRound,
} from "lucide-react";
import { separator, type Approver, type RecordData, type Values } from "./DraftFields";
import type { Site } from "./types";
import app from "../../App.module.css";
import s from "./Approvals.module.css";

const roles: Record<string, string> = {
	rds: "RdS",
	urs: "Ufficio Ricezione & Spedizione",
	customs: "Custom & Logistics",
};

export function Approvers ({ sites, editable, busy, record }: {
	sites: Site[];
	editable: boolean;
	busy: boolean;
	record?: RecordData;
}) {
	const { control } = useFormContext<Values>();
	const { fields, append, update, remove, move } = useFieldArray({ control, name: "approvers" });
	const [index, edit] = useState<number>();
	const [drag, setDrag] = useState<{ pointer: number; from: number; to: number; y: number; offset: number }>();
	const [message, announce] = useState("");
	let position = 0;

	function reorder (from: number, to: number) {
		if (from === to || to < 0 || to >= fields.length) return;
		move(from, to);
		announce("Riga spostata in posizione " + (to + 1));
	}

	return <>
		<div className={s.heading}>
			<h2>Approvatori</h2>
			{editable && <div className={s.toolbar} role="group" aria-label="Azioni approvatori">
				<button type="button" className={app.outline} disabled={busy} onClick={() => append(separator)}>
					<SeparatorHorizontal/> Aggiungi separatore
				</button>
				<button type="button" className={app.primary} disabled={busy} onClick={() => edit(-1)}>
					<Plus/> Aggiungi approvatore
				</button>
			</div>}
		</div>
		{!fields.length && <div className={app.empty}>
			<UsersRound aria-hidden="true"/>
			<h3>Nessun approvatore</h3>
		</div>}
		<ol className={s.order} onKeyDown={(event) => {
			if (event.key === "Escape") setDrag(undefined);
		}}>
			{fields.map((row, i) => {
				const label = row.separator ? "Separatore" : row.username || roles[row.role] || row.role || "Approvatore";
				const decision = row.separator ? undefined : record?.decisions?.[++position];
				const active = drag?.from === i;
				return <li key={row.id} data-divider={row.separator} data-active={active}
				           style={active ? { translate: "0 " + drag.offset + "px" } : undefined}
				           data-drop={drag?.to === i && !active ? drag.from < i ? "after" : "before" : undefined}>
					{editable && <button type="button" className={s.grip} aria-label={"Sposta " + label}
					                     disabled={busy} title="Sposta"
					                     onKeyDown={(event) => {
						                     if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
						                     event.preventDefault();
						                     reorder(i, i + (event.key === "ArrowUp" ? -1 : 1));
					                     }}
					                     onPointerDown={(event) => {
						                     if (drag || !event.isPrimary || event.button !== 0) return;
						                     event.currentTarget.focus();
						                     event.currentTarget.setPointerCapture(event.pointerId);
						                     setDrag({
							                     pointer: event.pointerId,
							                     from: i,
							                     to: i,
							                     y: event.clientY,
							                     offset: 0
						                     });
					                     }}
					                     onPointerMove={(event) => {
						                     if (drag?.pointer !== event.pointerId) return;
						                     const list = event.currentTarget.closest("ol")!;
						                     const y = event.clientY - list.getBoundingClientRect().top;
						                     const to = Array.from(list.children).filter((child, j) =>
							                     j !== i && child instanceof HTMLElement && child.offsetTop + child.offsetHeight / 2 < y).length;
						                     setDrag({ ...drag, to, offset: event.clientY - drag.y });
					                     }}
					                     onLostPointerCapture={(event) => {
						                     if (drag?.pointer === event.pointerId) setDrag(undefined);
					                     }}
					                     onPointerUp={(event) => {
						                     if (drag?.pointer === event.pointerId) {
							                     reorder(i, drag.to);
							                     setDrag(undefined);
						                     }
					                     }}><GripVertical/></button>}
					<strong>{row.separator ? "Gruppo successivo" : label}</strong>
					<span>{[row.username && (roles[row.role] || row.role), ...selectedSites(row).map((id) => sites.find((site) => site.id === id)?.name ?? id)]
						.filter(Boolean).join(" · ")}</span>
					{decision && <b>{decision.reason ? "Rifiutata" : "Approvata"} · {decision.signer}</b>}
					{editable && <>
						{!row.separator && <button type="button" disabled={busy} aria-label={"Modifica " + label}
						                           onClick={() => edit(i)}><Pencil/></button>}
						<button type="button" disabled={busy || !i} aria-label={"Sali " + label}
						        onClick={() => reorder(i, i - 1)}><ArrowUp/></button>
						<button type="button" disabled={busy || i === fields.length - 1} aria-label={"Scendi " + label}
						        onClick={() => reorder(i, i + 1)}><ArrowDown/></button>
						<button type="button" disabled={busy} aria-label={"Rimuovi " + label}
						        onClick={() => remove(i)}><Trash2/></button>
					</>}
				</li>;
			})}
		</ol>
		<span role="status" className={s.announcement}>{message}</span>
		{index !== undefined && <ApproverDialog sites={sites} row={fields[index]} close={() => edit(undefined)}
		                                        save={(value) => {
			                                        if (index < 0) append(value);
			                                        else update(index, value);
		                                        }}/>}
	</>;
}

function selectedSites (row: Approver) {
	return row.role === "urs" ? row.sites ?? (row.division ? [row.division] : []) : [];
}

function ApproverDialog ({ sites, row, close, save }: {
	sites: Site[];
	row?: Approver;
	close: () => void;
	save: (value: Approver) => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [username, selectUser] = useState(row?.username ?? "");
	const [role, selectRole] = useState(row?.role ?? "");
	const [scope, setScope] = useState(row ? selectedSites(row) : []);
	const filters = { role, site: scope };
	const directory = useQuery({
		queryKey: ["rds", "approvers", filters],
		retry: false,
		gcTime: 0,
		queryFn: async () => {
			const { data } = await dataProvider.custom!<{ items: string[] }>({
				url: "/api/rds/approvers",
				method: "get",
				query: filters
			});
			return data.items.map((code) => ({ code }));
		},
	});
	const valid = username ? directory.data?.some(({ code }) => code === username) :
		Object.hasOwn(roles, role) && (role !== "urs" || scope.length > 0);

	useEffect(() => {
		dialog.current?.showModal();
	}, []);

	function confirm () {
		if (!valid) return;
		save({
			username,
			role: username ? "" : role,
			division: "",
			sites: !username && role === "urs" ? scope : undefined
		});
		dialog.current?.close();
	}

	return <dialog className={s.dialog} ref={dialog} aria-labelledby="approver-title" onClose={close}
	               onKeyDown={(event) => {
		               event.stopPropagation();
		               if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") event.preventDefault();
	               }}>
		<h2 id="approver-title">{row ? "Modifica" : "Aggiungi"} approvatore</h2>
		<label>Ruolo
			<select disabled={!!username} value={role} onChange={(event) => {
				selectRole(event.target.value);
				setScope([]);
			}}>
				<option value="">Tutti i ruoli</option>
				{role && !Object.hasOwn(roles, role) && <option>{role}</option>}
				{Object.entries(roles).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
			</select>
		</label>
		{role === "urs" && <fieldset className={s.sites} disabled={!!username}>
			<legend>Sedi</legend>
			{sites.map(({ id, name }) => <label key={id}>
				<input type="checkbox" checked={scope.includes(id)} onChange={(event) =>
					setScope(event.target.checked ? [...scope, id] : scope.filter((site) => site !== id))}/>
				{name}
			</label>)}
		</fieldset>}
		<div className={s.user}>
			<CatalogPicker name="approverUsername" label="Utente" placeholder="Cerca utente"
			               value={username} entries={directory.data ?? []} onSelect={selectUser}
			               emptyMessage={directory.isPending ? "Caricamento…" : "Nessun utente trovato"}/>
			{username && <ClearButton label="Cancella utente" onClear={() => selectUser("")}/>}
		</div>
		{directory.isError ? <button type="button" onClick={() => void directory.refetch()}>
			Caricamento utenti non riuscito. Riprova
		</button> : username && directory.data && !valid && <p role="alert">Utente non disponibile.</p>}
		<div className={s.toolbar}>
			<button type="button" onClick={() => dialog.current?.close()}>Annulla</button>
			<button type="button" className={app.primary} onClick={confirm} disabled={!valid}>
				{row ? "Conferma" : "Aggiungi"}
			</button>
		</div>
	</dialog>;
}
