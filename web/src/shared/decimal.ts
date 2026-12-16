import Big from "big.js";

export function numberOf (text?: string) {
	return text && text.length <= 128 && /^[+-]?\d+([.,]\d+)?$/.test(text)
		? new Big(text.replace(",", ".").replace(/^\+/, ""))
		: null;
}

export function display (n?: Big | null) {
	return n?.toFixed().replace(".", ",") ?? "—";
}

export function product (a: string, b: string) {
	const x = numberOf(a),
		y = numberOf(b);
	return x && y ? x.times(y) : null;
}

export function total (values: (Big | null)[]) {
	if (!values.length || values.includes(null)) return null;
	return values.reduce<Big>((sum, value) => sum.plus(value!), new Big(0));
}

export function quantityLabel (value: string, unit: string) {
	return !value || value === "—" ? "—" : !unit || unit === "NR" ? value : value + " " + unit;
}
