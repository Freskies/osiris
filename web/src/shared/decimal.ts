import Big from "big.js";

export function numberOf (text?: string) {
	return text && text.length <= 128 && /^[+-]?\d+([.,]\d+)?$/.test(text)
		? new Big(text.replace(",", ".").replace(/^\+/, ""))
		: null;
}
