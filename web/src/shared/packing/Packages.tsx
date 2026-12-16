import type { BoxSelection } from "./PackingSection";
import { PackagingIcon } from "./PackagingIcon";
import { boxTitle, contentWeight, descendants, type PackingDraft, type PackagingType } from "./model";
import { display } from "../decimal";
import fields from "../practice/Fields.module.css";
import { Boxes, X } from "lucide-react";
import { Contents } from "./Contents";
import { useEffect, useRef, useState } from "react";
import app from "../../App.module.css";
import styles from "./Packing.module.css";

export function Packages ({ lines, boxes, open, move, disabled, packaging, selection }: PackingDraft & {
	selection?: BoxSelection;
	packaging: PackagingType[];
	open: (index: number) => void;
	move?: (id: string, parentId: string) => void;
	disabled: boolean;
}) {
	const indexes = new Map(boxes.map((box, index) => [box.id, index]));
	const children = new Map<string, number[]>();
	const roots: number[] = [];
	for (const [index, box] of boxes.entries()) {
		if (!box.parentId || !indexes.has(box.parentId)) roots.push(index);
		else children.set(box.parentId, [...(children.get(box.parentId) ?? []), index]);
	}
	const [preview, setPreview] = useState<number | null>(null);
	const net = preview !== null && boxes[preview] ? contentWeight(lines, boxes[preview].contents) : null;
	const dialog = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		if (preview !== null) dialog.current?.showModal();
	}, [preview]);
	const rendered = new Set<number>();
	const [dragging, setDragging] = useState<string | null>(null);
	const [dropTarget, setDropTarget] = useState<string | null>(null);

	function drop (event: React.DragEvent<HTMLElement>, parentId: string) {
		event.stopPropagation();
		event.preventDefault();
		setDropTarget(null);
		const id = event.dataTransfer.getData("application/x-osiris-box");
		setDragging(null);
		if (id && id === dragging && !descendants(boxes, id).has(parentId)) move?.(id, parentId);
	}

	function card (index: number): React.ReactNode {
		if (rendered.has(index)) return null;
		rendered.add(index);
		const box = boxes[index];
		const title = packaging.find(({ code }) => code === box.boxType)?.name || box.boxType;
		const nested = children.get(box.id) ?? [];
		return <li key={box.id} className={styles.packageNode}>
			<article
				className={styles.package + (dropTarget === box.id ? " " + styles.packageDropTarget : "")}
				draggable={!!move && !disabled}
				onDragStart={(event) => {
					event.stopPropagation();
					event.dataTransfer.effectAllowed = "move";
					event.dataTransfer.setData("application/x-osiris-box", box.id);
					setDragging(box.id);
				}}
				onDragEnd={() => {
					setDragging(null);
					setDropTarget(null);
				}}
				onDragOver={(event) => {
					event.stopPropagation();
					if (dragging && !descendants(boxes, dragging).has(box.id)) {
						event.preventDefault();
						setDropTarget(box.id);
					}
				}}
				onDragLeave={() => setDropTarget(null)}
				onDrop={(event) => drop(event, box.id)}
			>
				<div className={styles.packageHeading}>
					<button type="button" className={styles.packageTitle}
					        title={title} onClick={() => open(index)}>
						{box.boxType && <PackagingIcon code={box.boxType}/>}
						{boxTitle(box, index)}
					</button>
					{box.mem && <span className={styles.mem}>MEM {box.mem}</span>}
				</div>
				{Object.values(box.contents).some(Boolean) && <button type="button" className={styles.goods}
				                                                      aria-label={"Merce di " + boxTitle(box, index)}
				                                                      onClick={() => setPreview(index)}>
					<Boxes/>
				</button>}
				{selection && <label className={styles.selectBox}>
					<input type="checkbox" checked={selection.ids.includes(box.id)} disabled={disabled}
					       aria-label={"Includi " + boxTitle(box, index)} onChange={() => selection.toggle(box.id)}/>
					Includi nella DDC
				</label>}
				{nested.length > 0 && <ol className={styles.packageChildren}>{nested.map(card)}</ol>}
			</article>
		</li>;
	}

	return <section aria-label="Gerarchia colli e imballi"
	                className={styles.packages + (dropTarget === "" ? " " + styles.packageDropTarget : "")}
	                onDragOver={(event) => {
		                if (!dragging) return;
		                event.preventDefault();
		                setDropTarget("");
	                }}
	                onDragLeave={() => setDropTarget(null)}
	                onDrop={(event) => drop(event, "")}
	>
		{!boxes.length ? <p className={app.empty}>Nessun collo inserito.</p> : <ol className={styles.packageRoots}>
			{roots.map(card)}
			{boxes.map((_, index) => card(index))}
		</ol>}
		{preview !== null && boxes[preview] && <dialog ref={dialog} className={styles.contentsDialog}
		                                               aria-labelledby="goods-title" onClose={() => setPreview(null)}
		                                               onClick={(event) => {
			                                               if (event.target !== event.currentTarget) return;
			                                               const rect = event.currentTarget.getBoundingClientRect();
			                                               if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.current?.close();
		                                               }}>
			<div className={fields.summary}>
				<h2 id="goods-title">Merce di {boxTitle(boxes[preview], preview)}{net && ` · ${display(net)} kg`}</h2>
				<button type="button" aria-label="Chiudi" onClick={() => dialog.current?.close()}><X/></button>
			</div>
			<Contents index={preview} disabled/>
		</dialog>}
	</section>;
}
