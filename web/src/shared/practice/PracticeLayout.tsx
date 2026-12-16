import layout from "./Practice.module.css";
import { PracticeActions } from "./PracticeForm";
import { useContext, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { useFormState } from "react-hook-form";
import { Tabs, type Tab } from "../tabs/Tabs";
import s from "../../App.module.css";

function PracticeError ({ message }: { message: string }) {
	const { submitCount } = useFormState();
	const [dismissedAt, dismiss] = useState<number>();
	if (dismissedAt === submitCount) return <span hidden id="draft-error">{message}</span>;

	return (
		<div role="alert" className={layout.error}>
			<span id="draft-error">{message}</span>
			<button type="button" aria-label="Chiudi messaggio" onClick={() => dismiss(submitCount)}>
				<X aria-hidden="true"/>
			</button>
		</div>
	);
}

export function PracticeLayout<Id extends string> ({
	                                                   tabs,
	                                                   active,
	                                                   onChange,
	                                                   error,
	                                                   dirty,
	                                                   updatedAt,
	                                                   footerActions,
	                                                   summary,
	                                                   children,
	                                                }: {
	tabs: readonly Tab<Id>[];
	active: Id;
	onChange: (id: Id) => void;
	error?: string;
	dirty: boolean;
	updatedAt?: string;
	footerActions?: ReactNode;
	summary: ReactNode;
	children: ReactNode;
}) {
	const actions = useContext(PracticeActions);
	return (
		<div className={s.split}>
			<section className={s.box + " " + layout.body}>
				<Tabs label="Sezioni pratica" items={tabs} active={active} onChange={onChange}>
					<div className={layout.editor}>
						{error && <PracticeError key={error} message={error}/>}
						{children}
					</div>
				</Tabs>
				<footer>
					<span role="status">
						{dirty
							? "Modifiche non salvate"
							: updatedAt
								? "Salvata alle " + new Date(updatedAt).toLocaleTimeString("it-IT")
								: "Bozza non salvata"}
					</span>
					{footerActions}
				</footer>
			</section>
			<aside className={layout.side}>
				<section className={s.panel}>{summary}</section>
				<section className={s.panel + " " + layout.actions} aria-label="Azioni">
					<h2>Azioni</h2>
					{actions || <span>Nessuna azione disponibile</span>}
				</section>
			</aside>
		</div>
	);
}
