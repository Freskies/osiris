import { useEffect, useRef, useState } from "react";
import { useFieldArray, useFormContext } from "react-hook-form";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { defaults, type Issue } from "../practice/fieldTypes";
import { Audit } from "../practice/Audit";
import { boxFields, descendants, type PackingDraft, type PackagingType } from "./model";
import { Contents } from "./Contents";
import { Packages } from "./Packages";
import { BoxFields } from "./BoxFields";
import fields from "../practice/Fields.module.css";
import app from "../../App.module.css";
import s from "./Packing.module.css";

function geometry (boxes: PackingDraft["boxes"]) {
	return boxes.map(({ id, boxId, parentId, length, width, height }) => ({
		id,
		boxId,
		parentId,
		length,
		width,
		height
	}));
}

export type BoxGeometry = ReturnType<typeof geometry>;

export type BoxSelection = {
	ids: string[];
	toggle: (id: string) => void;
};

type Props = {
	detail: number | null;
	open: (index: number | null) => void;
	selection?: BoxSelection;
	busy: boolean;
	packaging: PackagingType[];
	missing: Set<string>;
	issue?: Issue;
} & ({
	editable: boolean;
	canEditMem: boolean;
	checkFit: (boxes: BoxGeometry) => Promise<string>;
	setFitError: (message: string) => void;
} | {
	editable: false;
	canEditMem?: false;
	checkFit?: never;
	setFitError?: never;
});

function ignoreError () {}

export function PackingSection ({
	                                detail,
	                                open,
	                                editable,
	                                canEditMem = false,
	                                busy,
	                                packaging,
	                                missing,
	                                issue,
	                                checkFit,
	                                selection,
	                                setFitError = ignoreError
	                             }: Props) {
	const { control, watch, getValues, setValue } = useFormContext<PackingDraft>();
	const { lines, boxes } = watch();
	const parcels = useFieldArray({ control, name: "boxes", keyName: "key" });
	const disabled = !editable || busy;

	function addBox () {
		parcels.append({
			...defaults(boxFields),
			id: crypto.randomUUID(),
			parentId: "",
			contents: {}
		}, { shouldFocus: false });
		open(boxes.length);
	}

	const [checking, setChecking] = useState(false);
	const fitRequest = useRef(0);
	const dimensions = JSON.stringify(geometry(boxes));
	useEffect(() => () => {
		fitRequest.current++;
		setFitError("");
	}, [setFitError]);
	useEffect(() => {
		setFitError("");
		if (!editable) return;
		const snapshot: ReturnType<typeof geometry> = JSON.parse(dimensions);
		if (!snapshot.some((b) => b.parentId)) return;
		const request = ++fitRequest.current;
		const timer = setTimeout(async () => {
			const message = await checkFit(snapshot);
			if (request === fitRequest.current) setFitError(message);
		}, 200);
		return () => {
			fitRequest.current++;
			clearTimeout(timer);
		};
	}, [dimensions, detail, editable, checkFit, setFitError]);

	async function moveBox (id: string, parentId: string) {
		if (!checkFit || disabled || checking || id === parentId) return;
		const source = boxes.find((box) => box.id === id);
		if (!source || (parentId && !boxes.some((box) => box.id === parentId))) return;
		if (parentId && descendants(boxes, id).has(parentId)) return;
		const index = boxes.indexOf(source);
		const request = ++fitRequest.current;
		setFitError("");
		if (parentId) {
			setChecking(true);
			const proposed = geometry(boxes);
			proposed[index].parentId = parentId;
			const message = await checkFit(proposed);
			setChecking(false);
			const current = getValues("boxes");
			if (request !== fitRequest.current || current[index]?.id !== id ||
				dimensions !== JSON.stringify(geometry(current))) return;
			if (message) {
				setFitError(message);
				return;
			}
		}
		setValue(`boxes.${index}.parentId`, parentId, { shouldDirty: true });
	}

	function removeBox (index: number) {
		const box = boxes[index];
		if (!box) return;
		// Keep child containers and their contents reachable after the parent is removed.
		setValue("boxes", boxes.flatMap((candidate) => {
			if (candidate.id === box.id) return [];
			return [candidate.parentId === box.id ? { ...candidate, parentId: box.parentId ?? "" } : candidate];
		}), { shouldDirty: true });
		open(null);
	}

	if (detail === null || !boxes[detail]) return <>
		<div className={fields.summary}>
			<h2>Colli e imballi</h2>
			{editable && <button type="button" className={app.outline} disabled={busy} onClick={addBox}>
				<Plus/> Aggiungi collo
			</button>}
		</div>
		<Packages lines={lines} boxes={boxes} open={open} packaging={packaging} selection={selection}
		          move={editable ? moveBox : undefined} disabled={busy || checking}/>
	</>;

	return <>
		<Contents index={detail} disabled={disabled} issue={issue} toolbar={(manage) =>
			<div className={s.boxToolbar}>
				<button type="button" onClick={() => open(null)}><ArrowLeft/>Torna alla lista</button>
				{checkFit && manage}
				{editable && <button type="button" disabled={busy} onClick={() => {
					if (window.confirm("Eliminare il collo? Le quantità assegnate torneranno disponibili e gli imballi figli resteranno nel suo contenitore padre.")) removeBox(detail);
				}}><Trash2/>Elimina</button>}
			</div>}/>
		<fieldset className={fields.section} disabled={disabled}>
			<legend>Dettaglio collo</legend>
			<BoxFields index={detail} packaging={packaging} frozen={!!selection || !checkFit}
			           canEditMem={editable && canEditMem} missing={missing}
			           issue={issue}/>
		</fieldset>
		<Audit data={boxes[detail]}/>
	</>;
}
