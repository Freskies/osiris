import { ListView } from "../../shared/list/ListView";
import type { useColumnFilters } from "../../shared/list/useColumnFilters";
import { PackagingIcon } from "./PackagingIcon";
import {
	boxTitle,
	contentWeight,
	DraftContext,
	display,
	packed,
	product,
	quantityLabel,
	type Values
} from "./DraftFields";
import { Boxes, X } from "lucide-react";
import { Contents } from "./Contents";
import { useContext, useEffect, useRef, useState } from "react";
import app from "../../App.module.css";
import styles from "./Shipment.module.css";

type ListProps = {
	filters: ReturnType<typeof useColumnFilters>;
	open: (index: number) => void;
};

export function Materials ({ lines, boxes, filters, open }: Pick<Values, "lines" | "boxes"> & ListProps) {
	const rows = lines.map((line, i) => ({
		line,
		title: line.code || "Materiale " + (i + 1),
		assigned: display(packed(boxes, line.id)),
		cost: display(product(line.unitValue, line.quantity)),
	}));
	return (
		<ListView
			label="Merce"
			rows={rows}
			rowKey={({ line }) => line.id}
			filters={filters}
			openRow
			empty={<p className={app.empty}>{filters.active ? "Nessun risultato." : "Nessun materiale inserito."}</p>}
			columns={[
				{
					key: "quantity",
					label: "Quantità",
					width: 120,
					kind: "number",
					value: ({ line }) => line.quantity,
					render: ({ line }) => quantityLabel(line.quantity, line.unit),
				},
				{
					key: "material",
					label: "Materiale",
					width: 195,
					rowHeader: true,
					value: ({ title, line }) => (title + " " + line.description).trim(),
					render: ({ title, line }, index) => (
						<>
							<button className={styles.materialCode} type="button" onClick={() => open(index)}>
								{title}
							</button>
							{line.description && <em>{line.description}</em>}
						</>
					),
				},
				{ key: "lot", label: "Batch", width: 115, value: ({ line }) => line.lot },
				{
					key: "assigned",
					label: "Nei colli",
					width: 115,
					kind: "number",
					value: (row) => row.assigned,
					render: ({ assigned, line }) => quantityLabel(assigned, line.unit),
				},
				{ key: "cost", label: "Valore totale", width: 140, kind: "number", value: (row) => row.cost },
			]}
		/>
	);
}

export function Packages ({ lines, boxes, open, move, disabled }: Pick<Values, "lines" | "boxes"> & {
	open: (index: number) => void;
	move?: (id: string, parentId: string) => void;
	disabled: boolean;
}) {
	const { catalogs } = useContext(DraftContext);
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

	function descendants (id: string) {
		const result = new Set<string>([id]);
		let changed = true;
		while (changed) {
			changed = false;
			for (const box of boxes) {
				if (box.parentId && result.has(box.parentId) && !result.has(box.id)) {
					result.add(box.id);
					changed = true;
				}
			}
		}
		return result;
	}

	function drop (event: React.DragEvent<HTMLElement>, parentId: string) {
		event.stopPropagation();
		event.preventDefault();
		setDropTarget(null);
		const id = event.dataTransfer.getData("application/x-osiris-box");
		setDragging(null);
		if (id && id === dragging && !descendants(id).has(parentId)) move?.(id, parentId);
	}

	function card (index: number): React.ReactNode {
		if (rendered.has(index)) return null;
		rendered.add(index);
		const box = boxes[index];
		const packaging = catalogs.packaging?.find(({ code }) => code === box.boxType)?.name || box.boxType;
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
					if (dragging && !descendants(dragging).has(box.id)) {
						event.preventDefault();
						setDropTarget(box.id);
					}
				}}
				onDragLeave={() => setDropTarget(null)}
				onDrop={(event) => drop(event, box.id)}
			>
				<div className={styles.packageHeading}>
					<button type="button" className={styles.packageTitle}
					        title={packaging} onClick={() => open(index)}>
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
			<div className={styles.summary}>
				<h2 id="goods-title">Merce di {boxTitle(boxes[preview], preview)}{net && ` · ${display(net)} kg`}</h2>
				<button type="button" aria-label="Chiudi" onClick={() => dialog.current?.close()}><X/></button>
			</div>
			<Contents index={preview} disabled/>
		</dialog>}
	</section>;
}
