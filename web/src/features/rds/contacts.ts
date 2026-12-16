import { isSupportedCountry, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";
import type { Values } from "./DraftFields";

export function phoneRegion (code: string): CountryCode {
	return isSupportedCountry(code.toUpperCase()) ? code.toUpperCase() as CountryCode : "IT";
}

export function parsePhone (value: string, region: CountryCode) {
	const number = value.trim().replace(/^00/, "+");
	if (!/^\+?[\d ().-]+$/.test(number)) return;
	const parsed = parsePhoneNumberFromString(number, { defaultCountry: region, extract: false });
	if (parsed?.isValid() && parsed.country && (number.startsWith("+") || parsed.country === region))
		return parsed;
}

export function phoneFields (value: string, code: string) {
	const region = phoneRegion(code);
	const parsed = parsePhone(value, region);
	return {
		phoneCountry: parsed?.country ?? region,
		phone: parsed?.formatNational() ?? value,
	};
}

const emailPattern = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export function contactErrors ({ contact, email, phone, phoneCountry, brokerEmail, brokerPhone }: Values) {
	return {
		contact: contact.trim() && !/^(?=.*\p{L})[\p{L}\p{M} .’'ʼ‐‑-]+$/u.test(contact.trim())
			? "Inserisci il nome del referente."
			: "",
		email: email.trim() && !emailPattern.test(email.trim()) ? "Inserisci un indirizzo email valido." : "",
		brokerEmail: brokerEmail.trim() && !emailPattern.test(brokerEmail.trim()) ? "Inserisci un indirizzo email valido." : "",
		brokerPhone: brokerPhone.trim() && !parsePhone(brokerPhone, "IT")
			? "Inserisci un numero italiano o usa il prefisso internazionale."
			: "",
		phone: phone.trim() && !parsePhone(phone, phoneCountry) ? "Verifica il paese e il numero di telefono." : "",
	};
}
