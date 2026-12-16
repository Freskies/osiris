import type { AuditData } from "./fieldTypes";
import s from "./Fields.module.css";

export function Audit ({ data }: { data?: AuditData }) {
	if (!data?.createdAt) return null;
	const format = (date?: string) => (date ? new Date(date).toLocaleString("it-IT") : "—");
	return (
		<section className={s.audit}>
			<h3>Ultima modifica</h3>
			<dl>
				{Object.entries({
					"Inserito il": format(data?.createdAt),
					"Inserito da": data?.createdBy,
					"Modificato il": format(data?.updatedAt),
					"Modificato da": data?.updatedBy,
				}).map(([label, value]) => (
					<div key={label}>
						<dt>{label}</dt>
						<dd>{value || "—"}</dd>
					</div>
				))}
			</dl>
			{data.inherited && (
				<small>
					Storico incompleto. I dati mancanti derivano dalla pratica, con la prima data disponibile.
				</small>
			)}
		</section>
	);
}
