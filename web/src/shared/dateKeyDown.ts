import type { KeyboardEvent } from "react";

export function dateKeyDown (event: KeyboardEvent) {
	const input = event.target;
	if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;

	const date = input instanceof HTMLInputElement && input.type === "date" && !input.disabled;
	if (date && event.key === "Enter" && !event.shiftKey && !input.readOnly) {
		event.preventDefault();
		if (!event.repeat) input.showPicker?.();
	}

	if (event.key !== "Tab") return;
	if (date) {
		// Start native Tab navigation outside the date's internal segments and calendar button.
		const anchor = document.createElement("span");
		anchor.tabIndex = -1;
		input.insertAdjacentElement(event.shiftKey ? "beforebegin" : "afterend", anchor);
		anchor.focus({ preventScroll: true });
		anchor.remove();
	}

	// Reverse tabbing can land on Chromium's calendar button. Focus the editable part instead.
	if (event.shiftKey) {
		const focusDate = ({ target }: FocusEvent) => {
			if (target instanceof HTMLInputElement && target.type === "date") target.focus();
		};
		document.addEventListener("focusin", focusDate, { once: true });
		window.setTimeout(() => document.removeEventListener("focusin", focusDate), 0);
	}
}
