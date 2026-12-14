import type { AuthProvider } from "@refinedev/core";
import { useState } from "react";
import { dataProvider } from "../../dataProvider";
import styles from "../../App.module.css";

export type Identity = { authenticated: boolean; username: string; isAdmin: boolean; expiresAt: number };

export async function session (method: "get" | "post" | "delete", payload?: object) {
	return (await dataProvider.custom!<Identity>({ url: "/api/session", method, payload })).data;
}

export const authProvider = {
	check: () => session("get"),
	login: async (payload: object) => ({ success: true, user: await session("post", payload) }),
	logout: async () => {
		await session("delete");
		return { success: true };
	},
	onError: async (error: { statusCode?: number }) => {
		if (error.statusCode === 401 || error.statusCode === 403)
			window.dispatchEvent(new Event("session-check"));
		return {};
	},
} satisfies AuthProvider;

export function Logo () {
	return (
		<strong className={styles.logo}>
			<svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
				<path fill="#285cff" d="M18 0 34 9v18l-16 9L2 27V9Z"/>
				<path fill="#77abff" d="M18 0v18l16-9Z"/>
				<path fill="#123cc9" d="M2 27l16-9v18Z"/>
				<path
					fill="white"
					fillRule="evenodd"
					d="M18 8 27 13v10l-9 5-9-5V13Zm0 5-4.5 2.5v5L18 23l4.5-2.5v-5Z"
				/>
			</svg>
			Osiris
		</strong>
	);
}

export function Login ({ enter, expired }: { enter: (user: Identity) => Promise<void>; expired: boolean }) {
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	return (
		<main className={styles.login}>
			<section className={styles.panel}>
				<Logo/>
				<h1>Accedi a Osiris</h1>
				{expired && <p>Sessione scaduta. Accedi di nuovo per continuare.</p>}
				<form
					method="post"
					onSubmit={async (e) => {
						e.preventDefault();
						const form = new FormData(e.currentTarget);
						setBusy(true);
						setError("");
						try {
							const { user } = await authProvider.login(Object.fromEntries(form));
							await enter(user);
						} catch (err) {
							setError(
								(err as { statusCode: number }).statusCode === 401
									? "Nome utente o password non validi."
									: "Accesso non disponibile. Riprova.",
							);
						} finally {
							setBusy(false);
						}
					}}
				>
					<label htmlFor="username">Nome utente</label>
					<input id="username" name="username" autoComplete="username" required maxLength={128}/>
					<label htmlFor="password">Password</label>
					<input
						id="password"
						name="password"
						type="password"
						autoComplete="current-password"
						required
						maxLength={1024}
					/>
					{error && <p role="alert">{error}</p>}
					<button disabled={busy}>Accedi</button>
				</form>
			</section>
		</main>
	);
}
