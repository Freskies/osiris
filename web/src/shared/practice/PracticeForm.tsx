import layout from "./Practice.module.css";
import { useEffect, useRef, type FormEventHandler, type ReactNode } from "react";
import { Save } from "lucide-react";
import { Link } from "react-router";
import s from "../../App.module.css";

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
	backTo: string;
	editable: boolean;
	busy: boolean;
	onSave: FormEventHandler<HTMLFormElement>;
	onChange?: FormEventHandler<HTMLFormElement>;
	actions?: ReactNode;
	alerts?: ReactNode;
	children: ReactNode;
}) {
	const form = useRef<HTMLFormElement>(null);
	useEffect(() => {
		function shortcut (event: KeyboardEvent) {
			if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
			event.preventDefault();
			if (editable && !busy && !event.repeat) form.current?.requestSubmit();
		}

		window.addEventListener("keydown", shortcut);
		return () => window.removeEventListener("keydown", shortcut);
	}, [editable, busy]);

	return (
		<form
			className={layout.form}
			ref={form}
			noValidate
			onChange={onChange}
			onSubmit={(event) => {
				event.preventDefault();
				if (editable && !busy) onSave(event);
			}}
		>
			<header>
				<div>
					<h1>
						{title} <span className={s.badge}>{status}</span>
					</h1>
					<div className={s.subtitle}>{subtitle}</div>
				</div>
				<Link to={backTo} className={s.outline}>
					{editable ? "Annulla" : "Indietro"}
				</Link>
				{actions}
				{editable && (
					<button type="submit" className={s.primary} disabled={busy}>
						<Save/> Salva bozza
					</button>
				)}
			</header>
			{alerts}
			{children}
		</form>
	);
}
