import { Refine, useCustom } from "@refinedev/core";
import routerProvider from "@refinedev/react-router";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from "react-router";
import { useEffect, useRef, useState } from "react";
import {
	Bot,
	Boxes,
	ChevronDown,
	ClipboardCheck,
	FileInput,
	FileOutput,
	Files,
	History,
	LayoutDashboard,
	LogOut,
	Menu,
	PackageOpen,
	PanelLeft,
	ScrollText,
	Table2,
	Truck,
	Users,
	type LucideIcon
} from "lucide-react";
import { dataProvider } from "./dataProvider";
import { authProvider, type Identity, Login, Logo } from "./features/auth/Session";
import { UserManagement } from "./features/users/UserManagement";
import { Desk } from "./features/desk/Desk";
import type { Directory } from "./features/rds/types";
import { Editor } from "./features/rds/Editor";
import styles from "./App.module.css";
import "@fontsource-variable/inter/index.css";

import { Tables } from "./features/tables/Tables";

function Pending ({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
	return <button className={styles.pending} disabled title={label} aria-label={label}><Icon/><span>{label}</span>
	</button>;
}

function Group ({ title, children }: { title: string; children: React.ReactNode }) {
	const [open, toggle] = useState(true);
	const id = "nav-" + title.split(" ")[0];
	return <>
		<button className={styles.group} aria-controls={id} aria-expanded={open} onClick={() => toggle(!open)}>
			{title}<ChevronDown/>
		</button>
		<div id={id} hidden={!open}>{children}</div>
	</>;
}

function Workspace ({ user, logout, locked }: { user: Identity; logout: () => void; locked: boolean }) {
	const [open, showMenu] = useState(false);
	const [compact, collapse] = useState(false);
	const { pathname } = useLocation();
	const { query } = useCustom<Directory>({
		url: "/api/rds",
		method: "get",
		queryOptions: { retry: false, enabled: !locked },
	});
	const directory = query.data?.data;
	const hasSites = !!directory?.sites.length;
	const count = directory?.items.filter((row) => row.requester === user.username).length;
	return (
		<div className={styles.shell} data-compact={compact}>
			<aside className={styles.sidebar}>
				<div className={styles.brand}>
					<Logo/>
					<button aria-label="Ridimensiona menu" onClick={() => collapse(!compact)}>
						<PanelLeft/>
					</button>
				</div>
				<button className={styles.mobileMenu} aria-label="Menu" aria-controls="primary" aria-expanded={open}
						  onClick={() => showMenu(!open)}><Menu/></button>
				<nav id="primary" aria-label="Principale"
					  onClick={e => { if ((e.target as Element).closest("a")) showMenu(false); }}>
					<NavLink to="/" title="Scrivania">
						<LayoutDashboard/>
						<span>Scrivania</span>
						{!!count && <b>{count}</b>}
					</NavLink>
					<Pending icon={Bot} label="Aiuto"/>
					<Group title="RDS">
						<Pending icon={ClipboardCheck} label="Approvazioni"/>
						{hasSites ? <NavLink to="/rds" title="Richieste di Spedizione">
							<Files/><span>Richieste di Spedizione</span>
						</NavLink> : <Pending icon={Files} label="Richieste di Spedizione"/>}
					</Group>
					<Group title="Ufficio Ricezione & Spedizione">
						<Pending icon={PackageOpen} label="Entrata Merce"/>
						<Pending icon={Truck} label="Uscita Merce"/>
						<Pending icon={Boxes} label="Giacenze"/>
					</Group>
					<Group title="Custom & Logistics">
						<Pending icon={FileInput} label="Pratiche Import"/>
						<Pending icon={FileOutput} label="Pratiche Export"/>
						<Pending icon={History} label="Merce in Temporanea"/>
					</Group>
					{user.isAdmin && <Group title="Admin">
						<NavLink to="/admin/tabelle" title="Tabelle"><Table2/><span>Tabelle</span></NavLink>
						<NavLink to="/admin" end title="Utenti"><Users/><span>Utenti</span></NavLink>
						<Pending icon={ScrollText} label="Audit"/>
					</Group>}
				</nav>
				<div className={styles.profile}>
					<b>{user.username.slice(0, 2).toUpperCase()}</b>
					<span>
						{user.username}
						<br/>
						<em>{user.isAdmin ? "Amministratore" : "Operatore"}</em>
					</span>
					<button onClick={logout} title="Esci" aria-label="Esci">
						<LogOut/>
					</button>
				</div>
			</aside>
			<main className={styles.main}>
				<Routes>
					<Route path="/admin/tabelle"
							 element={user.isAdmin ? <Tables/> : <p role="alert">Accesso non consentito.</p>}/>
					<Route
						path="/admin"
						element={
							user.isAdmin ? (
								<section className={styles.admin}>
									<h1>Gestione utenti</h1>
									<UserManagement/>
								</section>
							) : (
								<p role="alert">Accesso non consentito.</p>
							)
						}
					/>
					{["/", "/rds", "/rds/:id"].map((path) => (
						<Route
							key={path}
							path={path}
							element={
								!directory ? (
									query.isError ? (
										<button onClick={() => void query.refetch()}>Caricamento non riuscito. Riprova</button>
									) : (
										<p>Caricamento…</p>
									)
								) : path !== "/" && !hasSites ? (
									<p role="alert">Nessun sito autorizzato.</p>
								) : path === "/rds/:id" ? (
									<Editor
										key={pathname}
										units={directory.units ?? []}
										sites={directory.sites}
										user={user.username}
										refresh={() => void query.refetch()}
										locked={locked}
									/>
								) : (
									<Desk directory={directory} user={user.username} list={path === "/rds"}/>
								)
							}
						/>
					))}
					<Route path="*" element={<Link to="/">Pagina non trovata. Torna alla Scrivania</Link>}/>
				</Routes>
			</main>
		</div>
	);
}

function Access () {
	const [user, setUser] = useState<Identity>();
	const [locked, lock] = useState(false);
	const [pending, setPending] = useState(true);
	const [failure, setFailure] = useState("");
	const generation = useRef(0);
	const navigate = useNavigate();

	async function enter (next: Identity) {
		const current = ++generation.current;
		if (
			next.authenticated &&
			user?.username === next.username &&
			/^\/rds\/(?!nuova$)[^/]+$/.test(location.pathname)
		) {
			try {
				await dataProvider.custom!({ url: "/api" + location.pathname, method: "get" });
			} catch (error) {
				if (current !== generation.current) return;
				if (![403, 404].includes((error as { statusCode: number }).statusCode)) throw error;
				navigate("/", { replace: true });
			}
		}
		if (current !== generation.current) return;
		if (next.authenticated) setUser(next);
		lock(!next.authenticated);
		setFailure("");
		setPending(false);
	}

	async function check () {
		const current = ++generation.current;
		try {
			const next = await authProvider.check();
			if (current === generation.current) await enter(next);
		} catch {
			if (current === generation.current) setFailure("Verifica dell’accesso non riuscita.");
		}
	}

	function leave () {
		++generation.current;
		setUser(undefined);
		lock(true);
		setPending(false);
		setFailure("");
		navigate("/", { replace: true });
	}

	useEffect(() => {
		const channel = new BroadcastChannel("osiris-session");
		channel.onmessage = (event) => (event.data === "logout" ? leave() : void check());
		window.addEventListener("session-check", check);
		window.addEventListener("focus", check);
		if (pending) void check();
		const timer =
			user && !locked
				? window.setTimeout(() => lock(true), Math.max(0, user.expiresAt * 1000 - Date.now()))
				: undefined;
		return () => {
			channel.close();
			window.clearTimeout(timer);
			window.removeEventListener("focus", check);
			window.removeEventListener("session-check", check);
			generation.current++;
		};
	}, [user, locked, pending]);

	function notify (message: string) {
		const channel = new BroadcastChannel("osiris-session");
		channel.postMessage(message);
		channel.close();
	}

	async function logout () {
		try {
			await authProvider.logout();
			notify("logout");
			leave();
		} catch {
			setFailure("Uscita non riuscita.");
		}
	}

	return (
		<>
			{failure && (
				<div role="alert">
					{failure}
					<button onClick={() => void check()}>Riprova</button>
				</div>
			)}
			{pending && !failure && <p>Verifica dell’accesso…</p>}
			{locked && (
				<Login
					expired={!!user}
					enter={async (next) => {
						await enter(next);
						notify("login");
					}}
				/>
			)}
			{user && (
				<div hidden={locked}>
					<Refine
						key={user.username}
						authProvider={authProvider}
						dataProvider={dataProvider}
						routerProvider={routerProvider}
						options={{ disableTelemetry: true }}
					>
						<Workspace user={user} logout={logout} locked={locked}/>
					</Refine>
				</div>
			)}
		</>
	);
}

export function App () {
	return (
		<BrowserRouter>
			<Access/>
		</BrowserRouter>
	);
}
