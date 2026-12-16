import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { dataProvider } from "../../dataProvider";
import { useContext, useEffect, useId, useRef, useState } from "react";
import { useController, useFormContext } from "react-hook-form";
import { MissingContext, type Values } from "./DraftFields";
import { phoneFields } from "./contacts";
import { CatalogPicker } from "../../shared/catalog/CatalogPicker";
import s from "../../shared/catalog/CatalogPicker.module.css";

type Details = { phone?: string | null };
type Destination = Details & {
	id: string;
	label: string;
	address: string;
	countryCode?: string | null;
	country?: string | null;
	contact?: string | null;
};
type Party = Details & {
	name: string;
	code: string;
	city: string | null;
	email?: string | null;
	addresses?: Destination[];
};
const recipientKey = (code: string) => ["rds", "recipient", code];

export type PartyField = "recipient" | "owner" | "transferee" | "broker" | "carrier";
type Props = { name: PartyField; label: string; invalid: boolean };

function useRecipientDetails (code: string) {
	// Restoring the list must never replace edits in a saved draft.
	return useQuery({
		queryKey: recipientKey(code),
		enabled: !!code,
		staleTime: 30000,
		retry: false,
		queryFn: async () => {
			const { data } = await dataProvider.custom!<{ items: Party[] }>({
				url: "/api/rds/parties",
				method: "get",
				query: { recipient: true, code },
			});
			return data.items.find((item) => item.code === code) ?? null;
		},
	});
}

export function PartyPicker ({ name, label, invalid }: Props) {
	const { control, getValues, setValue, watch } = useFormContext<Values & { carrier?: string }>();
	const recipient = name === "recipient";
	const code = recipient ? watch("recipientCode") : "";
	const addressId = recipient ? watch("recipientAddressId") : "";
	const client = useQueryClient();
	const details = useRecipientDetails(code);
	const addresses = details.data?.addresses ?? [];
	const manual = useRef<Pick<Values, "address" | "country" | "countryCode" | "contact" | "phone" | "phoneCountry"> | null>(null);
	const { pending } = useContext(MissingContext);
	const { field } = useController({ name, control });
	const id = useId();
	const [open, setOpen] = useState(false);
	const [active, setActive] = useState(-1);
	const [term, setTerm] = useState("");
	const [search, setSearch] = useState<string>();
	const text = search?.trim() ?? "";
	const selected = search === undefined ? field.value : "";
	useEffect(() => {
		const timer = setTimeout(() => setTerm(text), 180);
		return () => clearTimeout(timer);
	}, [text]);
	const query = useInfiniteQuery({
		queryKey: ["rds", "parties", term, selected, recipient],
		initialPageParam: 0,
		queryFn: async ({ pageParam }) => {
			const { data } = await dataProvider.custom!<{ items: Party[] }>({
				url: "/api/rds/parties",
				method: "get",
				query: { q: term, selected, offset: pageParam, recipient },
			});
			return data.items;
		},
		getNextPageParam: (last, _, offset) => (last.length === 25 ? offset + last.length : undefined),
		enabled: open && term === text,
		retry: false,
		staleTime: 30000,
	});
	const loading = term !== text || query.isLoading;
	const items = loading ? [] : (query.data?.pages.flat() ?? []);
	const chosen = items.findIndex((party) =>
		code ? party.code === code : (party.name || party.code) === selected,
	);

	function loadMore () {
		if (query.hasNextPage && !query.isFetching && !loading) void query.fetchNextPage();
	}

	function show (input: HTMLInputElement) {
		if (search === undefined) input.select();
		setOpen(true);
	}

	const optionId = (index: number) => id + "-option-" + index;

	function close () {
		setOpen(false);
		setSearch(undefined);
		setTerm("");
		setActive(-1);
	}

	function applyAddress (party: Party, address?: Destination) {
		const dirty = { shouldDirty: true };
		setValue("recipientAddressId", address?.id ?? "", dirty);
		setValue("address", address?.address ?? "", dirty);
		setValue("countryCode", address?.countryCode ?? "", dirty);
		setValue("country", address?.country ?? "", dirty);
		setValue("contact", address?.contact ?? "", dirty);
		const phone = phoneFields(address?.phone || party.phone || "", getValues("countryCode"));
		setValue("phoneCountry", phone.phoneCountry, dirty);
		setValue("phone", phone.phone, dirty);
	}

	function choose (party: Party) {
		if (recipient) {
			client.setQueryData(recipientKey(party.code), party);
			if (party.code !== getValues("recipientCode")) {
				setValue("recipientCode", party.code, { shouldDirty: true });
				setValue("email", party.email ?? "", { shouldDirty: true });
				manual.current = null;
				applyAddress(party);
			}
		}
		field.onChange(party.name || party.code);
		close();
	}

	return (
		<>
			<div className={s.party}>
				<label htmlFor={id}>{label}</label>
				<input
					{...field}
					data-pending={pending.has(name) || undefined}
					aria-invalid={invalid}
					id={id}
					role="combobox"
					autoComplete="off"
					placeholder="Cerca per nome o codice"
					aria-autocomplete="list"
					aria-expanded={open}
					aria-controls={open ? id + "-list" : undefined}
					aria-activedescendant={open && items[active] ? optionId(active) : undefined}
					onFocus={(event) => show(event.currentTarget)}
					onClick={(event) => show(event.currentTarget)}
					onBlur={() => {
						field.onBlur();
						close();
					}}
					onChange={(event) => {
						if (code) {
							setValue("recipientCode", "", { shouldDirty: true });
							setValue("recipientAddressId", "", { shouldDirty: true });
						}
						setSearch(event.target.value);
						field.onChange(event);
						setOpen(true);
						setActive(-1);
					}}
					onKeyDown={(event) => {
						if (event.nativeEvent.isComposing) return;
						if (event.key === "Escape") close();
						if (event.key === "Enter" && open) {
							event.preventDefault();
							const selected =
								items[active] ?? items[chosen] ?? (text || !field.value ? items[0] : undefined);
							if (selected) choose(selected);
						}
						if (event.key === "ArrowDown" || event.key === "ArrowUp") {
							event.preventDefault();
							setOpen(true);
							const next =
								event.key === "ArrowDown"
									? Math.min(items.length - 1, active + 1)
									: active < 0
										? items.length - 1
										: Math.max(0, active - 1);
							if (next >= items.length - 4) loadMore();
							setActive(next);
							requestAnimationFrame(() =>
								document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" }),
							);
						}
					}}
				/>
				{open && (
					<div
						className={s.choices}
						key={text}
						onScroll={({ currentTarget: el }) => {
							if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) loadMore();
						}}
					>
						<div role="listbox" aria-label={label} id={id + "-list"}>
							{items.map((party, index) => (
								<div
									key={party.code}
									id={optionId(index)}
									role="option"
									aria-selected={chosen === index}
									data-active={active === index}
									onMouseDown={(event) => event.preventDefault()}
									onClick={() => choose(party)}
								>
									{party.name} · {party.code}
									{party.city && " · " + party.city}
								</div>
							))}
						</div>
						{query.isFetchNextPageError && (
							<div role="alert">Caricamento interrotto. Riapri la lista per riprovare.</div>
						)}
						{!items.length && (
							<div role="status">
								{loading
									? "Ricerca…"
									: query.isError
										? "Ricerca non disponibile. Riapri il menu per riprovare."
										: "Nessun soggetto trovato"}
							</div>
						)}
					</div>
				)}
			</div>
			{code && details.isError && (
				<p role="alert">
					Indirizzi non disponibili.{" "}
					<button type="button" onClick={() => void details.refetch()}>
						Riprova
					</button>
				</p>
			)}
			{recipient && (
				<CatalogPicker
					name="recipientAddressId"
					label="Sede di consegna"
					placeholder={addresses.length ? "Manuale o cerca sede" : ""}
					fallbackLabel="Indirizzo salvato"
					disabled={!addresses.length && !addressId}
					value={addressId}
					entries={[
						...(addressId ? [{ code: "", label: "Inserimento manuale" }] : []),
						...addresses.map((item) => ({
							code: item.id,
							label: [item.label, item.address, item.country, item.contact].filter(Boolean).join(" · ") || item.id,
						})),
					]}
					onSelect={(id) => {
						if (!id) {
							const dirty = { shouldDirty: true };
							setValue("recipientAddressId", "", dirty);
							setValue("address", manual.current?.address ?? "", dirty);
							setValue("country", manual.current?.country ?? "", dirty);
							setValue("countryCode", manual.current?.countryCode ?? "", dirty);
							if (manual.current) {
								setValue("contact", manual.current.contact, dirty);
								setValue("phone", manual.current.phone, dirty);
								setValue("phoneCountry", manual.current.phoneCountry, dirty);
							}
							return;
						}
						const address = addresses.find((item) => item.id === id);
						if (!address || !details.data) return;
						if (!addressId) {
							const { address, country, countryCode, contact, phone, phoneCountry } = getValues();
							manual.current = { address, country, countryCode, contact, phone, phoneCountry };
						}
						applyAddress(details.data, address);
					}}
				/>
			)}
		</>
	);
}
