import { useCustom } from "@refinedev/core";
import { type FormEvent, useState } from "react";
import { dataProvider } from "./dataProvider";
import { UserManagement } from "./UserManagement";
import styles from "./App.module.css";

type Identity = {
	authenticated: boolean;
	isAdmin: boolean;
};

const sessionURL = "/api/session";

export function Admin () {
	const { query } = useCustom<Identity>({
		url: sessionURL,
		method: "get",
		queryOptions: { retry: false },
	});
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const identity = query.data?.data;
	let heading = "Verifica dell’accesso…";
	if (query.isError) {
		heading = "Accesso non disponibile";
	} else if (identity) {
		heading = identity.isAdmin ? "Gestione utenti" : identity.authenticated ? "Area utente" : "Accedi a Osiris";
	}

	async function updateSession (method: "post" | "delete", payload?: object) {
		setBusy(true);
		setError("");
		try {
			await dataProvider.custom!({ url: sessionURL, method, payload });
			await query.refetch();
		} catch (failure) {
			const status = (failure as { statusCode?: number }).statusCode;
			setError(status === 401 ? "Nome utente o password non validi." : "Sessione non disponibile. Riprova.");
		} finally {
			setBusy(false);
		}
	}

	function signIn (event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		void updateSession("post", {
			username: form.get("username"),
			password: form.get("password"),
		});
	}

	return (
		<section className={styles.admin}>
			<h1 aria-live="polite">{heading}</h1>
			{identity?.authenticated ? (
				<button type="button" disabled={busy} onClick={() => void updateSession("delete")}>
					Esci
				</button>
			) : identity && (
				<form method="post" onSubmit={signIn}>
					<label htmlFor="username">Nome utente</label>
					<input id="username" name="username" autoComplete="username" autoCapitalize="none"
					       autoCorrect="off" spellCheck={false} required maxLength={128}/>
					<label htmlFor="password">Password</label>
					<input id="password" name="password" type="password" autoComplete="current-password"
					       required maxLength={1024}/>
					<button type="submit" disabled={busy}>Accedi</button>
				</form>
			)}
			{error && <p role="alert">{error}</p>}
			{identity?.isAdmin && <UserManagement/>}
		</section>
	);
}
