import { Search, X } from "lucide-react";
import { useRef, useState, useEffect } from "react";
import s from "./SearchField.module.css";

export function ClearButton ({ label, onClear }: { label: string; onClear: () => void }) {
	return (
		<button type="button" className={s.clear} aria-label={label} onClick={onClear}>
			<X aria-hidden="true"/>
		</button>
	);
}

export function SearchField ({ label, clearLabel, placeholder, value, onChange, icon, onSubmit }: {
	label: string;
	clearLabel: string;
	placeholder: string;
	value: string;
	onChange: (value: string) => void;
	icon?: boolean;
	onSubmit?: () => void;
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
				onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) onSubmit?.(); }}
				aria-label={label}
				placeholder={placeholder}
				value={value}
				onChange={(event) => onChange(event.target.value)}
			/>
			{value && <ClearButton label={clearLabel} onClear={clear}/>}
		</div>
	);
}

export function useListSearch () {
	const [text, setText] = useState("");
	const [query, setQuery] = useState("");
	useEffect(() => {
		if (text === query) return;
		const timer = window.setTimeout(() => setQuery(text), 300);
		return () => window.clearTimeout(timer);
	}, [text, query]);
	return {
		query,
		input: {
			value: text,
			onChange: (value: string) => {
				setText(value);
				if (!value) setQuery("");
			},
			onSubmit: () => setQuery(text),
		},
	};
}
