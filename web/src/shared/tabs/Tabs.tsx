import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import s from "./Tabs.module.css";

export type Tab<Id extends string> = { id: Id; label: string; count?: number; separatorBefore?: boolean };

export function Tabs<Id extends string> ({
	                                         label,
	                                         items,
	                                         active,
	                                         onChange,
	                                         children,
	                                      }: {
	label: string;
	items: readonly Tab<Id>[];
	active: Id;
	onChange: (id: Id) => void;
	children: ReactNode;
}) {
	const prefix = useId();
	const selected = useRef<HTMLButtonElement>(null);
	useLayoutEffect(() => {
		const button = selected.current;
		if (button && button.parentElement!.scrollWidth > button.parentElement!.clientWidth) {
			button.scrollIntoView({ block: "nearest", inline: "nearest" });
		}
	}, [active]);

	return (
		<>
			<div role="tablist" aria-label={label} className={s.tabs}>
				{items.map(({ id, label, count, separatorBefore }, index) => (
					<button
						key={id}
						className={separatorBefore ? s.groupStart : undefined}
						id={prefix + id}
						type="button"
						role="tab"
						ref={active === id ? selected : undefined}
						aria-selected={active === id}
						tabIndex={active === id ? 0 : -1}
						onClick={() => onChange(id)}
						onKeyDown={(event) => {
							const next =
								event.key === "ArrowRight"
									? (index + 1) % items.length
									: event.key === "ArrowLeft"
										? (index + items.length - 1) % items.length
										: event.key === "Home"
											? 0
											: event.key === "End"
												? items.length - 1
												: undefined;
							if (next === undefined) return;
							event.preventDefault();
							document.getElementById(prefix + items[next].id)?.focus();
						}}
					>
						{label}
						{count !== undefined && <b>{count}</b>}
					</button>
				))}
			</div>
			<div role="tabpanel" aria-labelledby={prefix + active}>
				{children}
			</div>
		</>
	);
}
