import { useState } from "react";
import { numberOf } from "../decimal";

export type Range = { kind: "number" | "date"; min: string; max: string };
export type TextRule = { contains: string; exclude: string[]; include: string[] };
export type Filter = Range | string[] | TextRule;

export function selectedBy (rule: TextRule, value: string) {
	return rule.include.includes(value) || (!rule.exclude.includes(value) && value.toLowerCase().includes(rule.contains.toLowerCase()));
}

export type Cells = Record<string, unknown>;

function within (value: string, range: Range) {
	if (!value) return false;
	const { min, max } = range;
	if (range.kind === "date") return (!min || value >= min) && (!max || value <= max);
	const n = numberOf(value);
	return !!n && (!min || n.gte(numberOf(min)!)) && (!max || n.lte(numberOf(max)!));
}

export function useColumnFilters () {
	const [values, setValues] = useState<Record<string, Filter>>({});

	function apply (field: string, filter?: Filter) {
		setValues((previous) => {
			const next = { ...previous };
			if (filter) next[field] = filter;
			else delete next[field];
			return next;
		});
	}

	const entries = Object.entries(values).map(
		([field, filter]) => [field, Array.isArray(filter) ? new Set(filter) : filter] as const,
	);

	function matches (row: Cells, except?: string) {
		return entries.every(([field, filter]) => {
			if (field === except) return true;
			const value = String(row[field] ?? "");
			return filter instanceof Set ? filter.has(value) : "contains" in filter ? selectedBy(filter, value) : within(value, filter);
		});
	}

	return { values, apply, matches, active: entries.length > 0 };
}
