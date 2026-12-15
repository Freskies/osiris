import layout from "./Practice.module.css";
import { createContext, useEffect, useRef, type FormEventHandler, type ReactNode } from "react";
import { ArrowLeft, Save } from "lucide-react";
import { useFormContext } from "react-hook-form";
import { useNavigate } from "react-router";
import s from "../../App.module.css";

export const PracticeActions = createContext<ReactNode>(null);

export function PracticeForm ({
	                              title,
	                              status,
	                              subtitle,
	                              backTo,
	                              editable,
	                              busy,
	                              onSave,
	                              onChange,
	                              actions,
	                              alerts,
	                              children,
										}: {
	title: string;
	status: string;
	subtitle: ReactNode;
	backTo?: string;
	editable: boolean;
	busy: boolean;
	onSave: (returnTo?: string) => void;
	onChange?: FormEventHandler<HTMLFormElement>;
	actions?: ReactNode;
	alerts?: ReactNode;
	children: ReactNode;
}) {
	const navigate = useNavigate();
	const confirmation = useRef<HTMLDialogElement>(null);
	const { formState: { isDirty } } = useFormContext();
	const pending = editable && isDirty;
	const form = useRef<HTMLFormElement>(null);
	useEffect(() => {
		function shortcut (event: KeyboardEvent) {
			if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
			event.preventDefault();
			if (pending && !busy && !event.repeat && !confirmation.current?.open) form.current?.requestSubmit();
		}

		window.addEventListener("keydown", shortcut);
		return () => window.removeEventListener("keydown", shortcut);
	}, [pending, busy]);

	const commands = pending ? (
		<>
			<button type="submit" className={s.primary} disabled={busy}>
				<Save/> Salva bozza
			</button>
			{actions}
		</>
	) : actions;

	return (
		<form
			className={layout.form}
			ref={form}
			noValidate
			onChange={onChange}
			onKeyDown={(event) => {
				const input = event.target;
				if (event.key !== "Enter" || event.defaultPrevented || event.nativeEvent.isComposing) return;
				if (!(input instanceof HTMLInputElement) || input.type === "file") return;
				event.preventDefault();
				if (input.type === "checkbox" && !event.repeat) input.click();
			}}
			onSubmit={(event) => {
				event.preventDefault();
				if (pending && !busy) onSave();
			}}
		>
			<header>
				{backTo && <button
					type="button"
					className={s.outline}
					aria-label="Torna alla lista delle pratiche"
					title="Torna alla lista delle pratiche"
					disabled={busy}
					onClick={() => pending ? confirmation.current?.showModal() : navigate(backTo)}
				>
					<ArrowLeft aria-hidden="true"/>
				</button>}
				<div>
					<h1>
						{title} <span className={s.badge}>{status}</span>
					</h1>
					<div className={s.subtitle}>{subtitle}</div>
				</div>
			</header>
			{backTo && <dialog ref={confirmation} className={layout.confirmation} aria-labelledby="leave-title">
				<h2 id="leave-title">Salvare le modifiche prima di uscire?</h2>
				<div>
					<button type="button" onClick={() => confirmation.current?.close()}>Resta nella pratica</button>
					<button type="button" className={s.outline} onClick={() => navigate(backTo)}>
						Esci senza salvare
					</button>
					<button type="button" className={s.primary} disabled={busy} onClick={() => {
						confirmation.current?.close();
						onSave(backTo);
					}}>
						Salva ed esci
					</button>
				</div>
			</dialog>}
			{alerts}
			<PracticeActions.Provider value={commands}>{children}</PracticeActions.Provider>
		</form>
	);
}
