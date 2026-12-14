import { ListView } from "../../shared/list/ListView";
import { useCustom } from "@refinedev/core";
import { type FormEvent, useState } from "react";
import { dataProvider } from "../../dataProvider";
import styles from "../../App.module.css";

type Group = { id: number; name: string };
type User = { username: string; groups: string };

const usersURL = "/api/users";
const groupsURL = "/api/user-groups";

export function UserManagement () {
	const users = useCustom<User[]>({ url: usersURL, method: "get", queryOptions: { retry: false } });
	const groups = useCustom<Group[]>({ url: groupsURL, method: "get", queryOptions: { retry: false } });
	const userList = users.query.data?.data;
	const groupList = groups.query.data?.data;
	const [pending, setPending] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");

	async function save (event: FormEvent<HTMLFormElement>, kind: "user" | "group") {
		event.preventDefault();
		const form = event.currentTarget;
		const values = new FormData(form);
		const isUser = kind === "user";
		const groupIds = values.getAll("groups").map(Number);
		setNotice("");
		setError("");
		if (isUser && groupIds.length === 0) {
			setError("Seleziona almeno un gruppo.");
			form.querySelector<HTMLInputElement>('input[name="groups"]')?.focus();
			return;
		}
		setPending(true);
		try {
			await dataProvider.custom!({
				url: isUser ? usersURL : groupsURL,
				method: "post",
				payload: isUser
					? { username: values.get("username"), password: values.get("password"), groupIds }
					: { name: values.get("name") },
			});
			form.reset();
			setNotice(isUser ? "Utente creato." : "Gruppo creato.");
			await (isUser ? users : groups).query.refetch();
		} catch (failure) {
			const status = (failure as { statusCode?: number }).statusCode;
			if (status === 409) {
				setError(isUser ? "Nome utente già in uso." : "Nome del gruppo già in uso.");
			} else if (status === 400) {
				setError("Controlla i valori inseriti e i gruppi selezionati.");
			} else {
				setError("Salvataggio non riuscito. Riprova.");
			}
		} finally {
			setPending(false);
		}
	}

	return (
		<>
			<h2 id="new-user">Nuovo utente</h2>
			<form method="post" aria-labelledby="new-user" onSubmit={(event) => void save(event, "user")}>
				<label htmlFor="new-username">Nome utente</label>
				<input
					id="new-username"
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
				<fieldset className={styles.groups}>
					<legend>Gruppi (almeno uno)</legend>
					{groups.query.isPending && <p>Caricamento…</p>}
					{groups.query.isError && <p role="alert">Impossibile caricare i gruppi.</p>}
					{groupList?.map((group) => (
						<label key={group.id}>
							<input type="checkbox" name="groups" value={group.id}/> {group.name}
						</label>
					))}
				</fieldset>
				<button type="submit" disabled={pending || !groupList}>
					Crea utente
				</button>
			</form>
			<h2 id="new-group">Nuovo gruppo</h2>
			<form method="post" aria-labelledby="new-group" onSubmit={(event) => void save(event, "group")}>
				<label htmlFor="group-name">Nome del gruppo</label>
				<input id="group-name" name="name" required maxLength={100}/>
				<button type="submit" disabled={pending}>
					Crea gruppo
				</button>
			</form>
			{notice && <p role="status">{notice}</p>}
			{error && <p role="alert">{error}</p>}
			<h2>Utenti registrati</h2>
			{users.query.isPending && <p>Caricamento…</p>}
			{users.query.isError && <p role="alert">Impossibile caricare gli utenti.</p>}
			{userList && (
				<ListView
					label="Utenti registrati"
					rows={userList}
					rowKey={(user) => user.username}
					columns={[
						{ key: "username", label: "Nome utente", width: 150, value: (user) => user.username },
						{ key: "groups", label: "Gruppi", width: 150, value: (user) => user.groups || "Nessuno" },
					]}
				/>
			)}
		</>
	);
}
