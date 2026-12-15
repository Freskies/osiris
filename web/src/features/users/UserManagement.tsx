import { Settings2, UserPlus } from "lucide-react";
import { useCustom } from "@refinedev/core";
import { type FormEvent, useState } from "react";
import { dataProvider } from "../../dataProvider";
import { useColumnFilters } from "../../shared/list/useColumnFilters";
import { ListView } from "../../shared/list/ListView";
import { Permissions, roleNames } from "./Permissions";
import styles from "../../App.module.css";
import s from "./UserManagement.module.css";

type User = { username: string; isAdmin: boolean; roles: string[]; sites: string };

export function UserManagement ({ refresh }: { refresh: () => void }) {
	const filters = useColumnFilters();
	const [creating, setCreating] = useState(false);
	const [selected, setSelected] = useState<string>();
	const [pending, setPending] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const { query: users } = useCustom<User[]>({
		url: "/api/users", method: "get", queryOptions: { retry: false },
	});

	async function create (event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (pending) return;
		const values = new FormData(event.currentTarget);
		const username = String(values.get("username")).trim();
		setPending(true);
		setError("");
		try {
			await dataProvider.custom!({
				url: "/api/users",
				method: "post",
				payload: {
					username,
					password: values.get("password"),
					isAdmin: values.has("admin"),
				},
			});
			setNotice("Utente creato.");
			setSelected(username);
			setCreating(false);
			void users.refetch();
		} catch (failure) {
			const status = (failure as { statusCode?: number }).statusCode;
			if (status === 409) {
				setError("Nome utente già in uso.");
			} else {
				setError("Creazione non riuscita. Controlla i dati e riprova.");
			}
		} finally {
			setPending(false);
		}
	}

	if (selected) {
		return (
			<>
				<h1>Gestione utenti</h1>
				{notice && <p role="status">{notice}</p>}
				<Permissions
					username={selected}
					close={() => {
						setNotice("");
						setSelected(undefined);
					}}
					refresh={() => {
						setNotice("");
						void users.refetch();
						refresh();
					}}
				/>
			</>
		);
	}

	if (creating) {
		return (
			<>
				<h1 id="new-user">Nuovo utente</h1>
				<p className={s.intro}>Dopo la creazione potrai assegnare ruoli, competenze e sedi dell’ufficio.</p>
				<form method="post" aria-labelledby="new-user" onSubmit={create}>
					<label htmlFor="new-username">Nome utente</label>
					<input
						id="new-username"
						autoFocus
						name="username"
						autoComplete="section-newuser username"
						autoCapitalize="none"
						autoCorrect="off"
						spellCheck={false}
						required
						maxLength={128}
					/>
					<label htmlFor="new-password">Password (almeno 8 caratteri)</label>
					<input
						id="new-password"
						name="password"
						type="password"
						autoComplete="section-newuser new-password"
						required
						minLength={8}
						maxLength={1024}
					/>
					<label className={s.admin}>
						<input type="checkbox" name="admin" disabled={pending}/>
						Amministratore
					</label>
					<p className={s.hint}>Consente di gestire utenti e tabelle.</p>
					{error && <p role="alert">{error}</p>}
					<button type="submit" disabled={pending}>Crea utente e assegna ruoli</button>
				</form>
				<button type="button" disabled={pending} onClick={() => setCreating(false)}>Annulla</button>
			</>
		);
	}

	return (
		<>
			<div className={s.heading}>
				<h1>Gestione utenti</h1>
				<button className={styles.primary} onClick={() => {
					setError("");
					setCreating(true);
				}}>
					<UserPlus/> Aggiungi utente
				</button>
			</div>
			{users.isPending && <p>Caricamento…</p>}
			{users.isError && <p role="alert">Impossibile caricare gli utenti.</p>}
			{users.data && (
				<ListView
					label="Utenti registrati"
					rows={users.data.data}
					filters={filters}
					rowKey={(user) => user.username}
					actions={({ username }) => (
						<button aria-label={"Permessi di " + username} onClick={() => setSelected(username)}>
							<Settings2/>
						</button>
					)}
					columns={[
						{ key: "username", label: "Nome utente", kind: "text", width: 180, value: (u) => u.username },
						{ key: "isAdmin", label: "Amministratore", kind: "text", width: 160, value: (u) => u.isAdmin ? "Sì" : "No" },
						{ key: "roles", label: "Ruoli", kind: "text", width: 260, value: (item) => roleNames(item.roles) },
						{ key: "sites", label: "Sedi ufficio", kind: "text", width: 260, value: (u) => u.sites || "—" },
					]}
				/>
			)}
		</>
	);
}
