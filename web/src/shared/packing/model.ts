import Big from "big.js";
import { display, numberOf, product, quantityLabel, total } from "../decimal";
import { type AuditData, type Fields, type Issue, type Merge, editableRow } from "../practice/fieldTypes";

export type PackingLine = {
	id: string;
	code: string;
	description: string;
	unit: string;
	quantity: string;
	unitWeight: string;
};

export type PackagingType = { code: string; name: string };
export type PackingDraft = { lines: PackingLine[]; boxes: Box[] };

export const boxFields = {
	"Identificazione collo": {
		mem: ["Bollini MEM", "text"],
		boxType: ["Tipo imballo", "packaging"],
		boxId: ["Box ID", "text"],
		boxDescription: ["Note", "area"],
	},
	"Dimensioni e pesi": {
		length: ["Lunghezza", "decimal", "cm"],
		width: ["Larghezza", "decimal", "cm"],
		height: ["Altezza", "decimal", "cm"],
		tare: ["Tara", "decimal", "kg"],
		net: ["Peso netto", "decimal", "kg"],
		gross: ["Peso lordo", "decimal", "kg"],
	},
	Movimentazione: {
		stackable: ["Colli sovrapponibili", "check"],
		stackNotes: ["Note sovrapposizione", "text"],
		shock: ["Shock Recorder", "check"],
		shockNotes: ["Note Shock Recorder", "text"],
	},
} as const;

export type Box = Merge<Fields<typeof boxFields>> & AuditData & {
	id: string;
	parentId?: string;
	contents: Record<string, string>;
};

export function normalizeBoxes (boxes?: Box[]) {
	return (boxes ?? []).map((box) => ({ ...box, parentId: box.parentId ?? "", contents: box.contents ?? {} }));
}

export function boxesForSave ({ lines, boxes }: PackingDraft) {
	const weights = boxWeights(lines, boxes);
	return boxes.map((box, index) => ({
		...editableRow(box),
		parentId: box.parentId || undefined,
		...weights[index],
	}));
}

export function dimensionErrors (boxes: Box[]) {
	const errors: Issue[] = [];
	const parents = new Set(boxes.map((box) => box.parentId));
	for (const [i, box] of boxes.entries()) {
		for (const key of ["length", "width", "height"] as const) {
			if (!box[key] && !box.parentId && !parents.has(box.id)) continue;
			if (!numberOf(box[key])?.gt(0)) errors.push({
				name: "boxes." + i + "." + key,
				message: boxTitle(box, i) + " · " + boxFields["Dimensioni e pesi"][key][0] + " mancante o non positiva.",
			});
		}
	}
	return errors;
}

export function contentWeight (lines: PackingLine[], contents: Box["contents"]) {
	return total(lines.filter(({ id }) => contents[id]).map(({ id, unitWeight }) => product(unitWeight, contents[id])));
}

// Keep the operator's input verbatim while typing. Saved pairs use tare as the fixed packaging weight.
export function boxWeights (lines: PackingLine[], boxes: Box[]) {
	const children = new Map<string, Box[]>();
	for (const box of boxes) {
		if (!box.parentId) continue;
		const group = children.get(box.parentId) ?? [];
		group.push(box);
		children.set(box.parentId, group);
	}
	const results = new Map<Box, ReturnType<typeof resolveWeights>>();

	function calculate (box: Box): ReturnType<typeof resolveWeights> {
		const saved = results.get(box);
		if (saved) return saved;
		const nested = children.get(box.id);
		const weight = nested
			? total(nested.map((child) => numberOf(calculate(child).gross)))
			: contentWeight(lines, box.contents);
		const result = resolveWeights(box, weight);
		results.set(box, result);
		return result;
	}

	return boxes.map(calculate);
}

function resolveWeights (box: Box, weight: Big | null) {
	const net = weight ? display(weight) : "";
	const tare = numberOf(box.tare);
	const gross = numberOf(box.gross);
	if (box.tare) return { net, tare: box.tare, gross: weight && tare?.gte(0) ? display(weight.plus(tare)) : "" };
	return {
		net,
		gross: box.gross || "",
		tare: weight && gross && gross.gte(weight) ? display(gross.minus(weight)) : ""
	};
}

export function boxTitle (box: Box, index: number) {
	return box.boxId?.trim() || "Collo " + (index + 1);
}

export function weightIssue (box: Box, calculatedNet: string, index: number): Issue | undefined {
	const name = "boxes." + index + ".";
	const prefix = boxTitle(box, index) + " · ";
	if (box.tare) {
		if (!numberOf(box.tare)?.gte(0)) return {
			name: name + "tare",
			message: prefix + "La tara deve essere un numero non negativo."
		};
	} else if (box.gross) {
		const gross = numberOf(box.gross);
		const net = numberOf(calculatedNet);
		if (!gross?.gte(0)) return {
			name: name + "gross",
			message: prefix + "Il lordo deve essere un numero non negativo."
		};
		if (net && gross.lt(net)) return {
			name: name + "gross",
			message: prefix + "Il peso lordo non può essere inferiore al netto di " + display(net) + " kg."
		};
	}
}

export function weightError ({ lines, boxes }: PackingDraft) {
	const weights = boxWeights(lines, boxes);
	for (const [index, box] of boxes.entries()) {
		const issue = weightIssue(box, weights[index].net, index);
		if (issue) return issue;
	}
}

export function packed (boxes: Box[], id: string, except?: number) {
	return boxes.reduce(
		(sum, b, i) => (i === except ? sum : sum.plus(numberOf(b.contents[id]) ?? 0)),
		new Big(0),
	);
}

export function allocationError ({ lines, boxes }: PackingDraft): Issue | undefined {
	const residual = lines.map((line) => numberOf(line.quantity));
	for (const [index, b] of boxes.entries()) {
		for (const [i, l] of lines.entries()) {
			const raw = b.contents[l.id];
			if (!raw) continue;
			const name = "boxes." + index + ".contents." + l.id;
			const qty = numberOf(raw);
			const label =
				boxTitle(b, index) + ", riga " + (i + 1) + " · " + (l.code || l.description || "Merce");
			if (!qty?.gt(0))
				return { name, message: label + ": inserisci una quantità positiva o svuota il campo." };
			const remaining = residual[i];
			if (!remaining)
				return {
					name: "lines." + i + ".quantity",
					message: label + ": inserisci la quantità totale nella scheda Merce.",
				};
			if (qty.gt(remaining))
				return {
					name,
					message:
						label + ": quantità superiore al residuo di " + quantityLabel(display(remaining), l.unit) + ".",
				};
			residual[i] = remaining.minus(qty);
		}
	}
}

export function descendants (boxes: Box[], id: string) {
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
