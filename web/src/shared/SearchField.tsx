import { Search, X } from "lucide-react";
import { useRef } from "react";
import s from "./SearchField.module.css";

export function ClearButton ({ label, onClear }: { label: string; onClear: () => void }) {
	return (
		<button type="button" className={s.clear} aria-label={label} onClick={onClear}>
			<X aria-hidden="true"/>
		</button>
	);
}

export function SearchField ({ label, clearLabel, placeholder, value, onChange, icon }: {
	label: string;
	clearLabel: string;
	placeholder: string;
	value: string;
	onChange: (value: string) => void;
	icon?: boolean;
}) {
	const input = useRef<HTMLInputElement>(null);

	function clear () {
		onChange("");
		input.current?.focus();
	}

	return (
		<div className={s.field}>
			{icon && <Search aria-hidden="true"/>}
			<input
				ref={input}
				type="search"
				aria-label={label}
				placeholder={placeholder}
				value={value}
				onChange={(event) => onChange(event.target.value)}
			/>
			{value && <ClearButton label={clearLabel} onClear={clear}/>}
		</div>
	);
}
