import { useContext } from "react";
import type { CountryCode } from "libphonenumber-js/max";
import { useFormContext } from "react-hook-form";
import { phoneFields, phoneRegion } from "./contacts";
import { DraftContext, MissingContext, type Values } from "./DraftFields";
import { CatalogPicker } from "../../shared/catalog/CatalogPicker";
import s from "../../shared/practice/Fields.module.css";

function caption (name: string, code: string) {
	return [name, code && "(" + code.toUpperCase() + ")"].filter(Boolean).join(" ");
}

export function CountryField ({ origin }: { origin?: `lines.${number}` }) {
	const { catalogs } = useContext(DraftContext);
	const { watch, setValue, getValues } = useFormContext<Values>();
	const name = origin ? `${origin}.origin` as const : "country";
	const { missing, pending } = useContext(MissingContext);
	const invalid = missing.has(name);
	const codeName = origin ? `${origin}.originCode` as const : "countryCode";
	const [country, code, addressId] = watch([name, codeName, "recipientAddressId"]);
	if (!origin && addressId) {
		return (
			<label>
				Nazione
				<input aria-invalid={invalid} data-pending={pending.has(name) || undefined} name="country" readOnly
				       value={caption(country, code)}/>
			</label>
		);
	}
	const countryOptions = (catalogs.countries ?? []).map(({ name, code, alias }) => ({
		code,
		label: caption(name, code),
		keywords: alias,
	}));
	return (
		<CatalogPicker
			pending={pending.has(name)}
			invalid={invalid}
			name={name}
			label={origin ? "Paese di origine" : "Nazione"}
			placeholder="Cerca nazione"
			entries={countryOptions}
			value={code || country}
			fallbackLabel={caption(country, code)}
			onSelect={(next) => {
				const selected = catalogs.countries?.find((item) => item.code === next);
				const dirty = { shouldDirty: true };
				setValue(name, selected?.name ?? "", dirty);
				setValue(codeName, next, dirty);
				if (!origin && !getValues("phone")) setValue("phoneCountry", phoneRegion(next), dirty);
			}}
		/>
	);
}

export function PhoneField ({ error }: { error: string }) {
	const { watch, setValue } = useFormContext<Values>();
	const { catalogs } = useContext(DraftContext);
	const { missing, pending } = useContext(MissingContext);
	const phoneOptions = (catalogs.phones ?? []).map(({ code, name, prefix, alias }) => ({
		code,
		label: code + " +" + prefix,
		description: name,
		keywords: alias,
	}));
	const [phone, region] = watch(["phone", "phoneCountry"]);

	function update (value: string, code: CountryCode) {
		const next = phoneFields(value, code);
		setValue("phoneCountry", next.phoneCountry, { shouldDirty: true });
		setValue("phone", next.phone, { shouldDirty: true });
	}

	return (
		<div>
			<label htmlFor="recipient-phone">Telefono</label>
			<div className={s.phone}>
				<CatalogPicker
					name="phoneCountry"
					label="Paese telefono"
					hideLabel
					clearable={false}
					placeholder="Cerca"
					value={region}
					entries={phoneOptions}
					onSelect={(code) => update(phone, code as CountryCode)}
				/>
				<input
					id="recipient-phone"
					name="phone"
					type="tel"
					data-pending={pending.has("phone") || undefined}
					value={phone}
					aria-invalid={missing.has("phone") || !!error}
					title={error || undefined}
					onChange={({ target }) => {
						if (target.value.length > phone.length && target.selectionStart === target.value.length)
							update(target.value, region);
						else setValue("phone", target.value, { shouldDirty: true });
					}}
					onBlur={({ target }) => update(target.value, region)}
				/>
			</div>
		</div>
	);
}
