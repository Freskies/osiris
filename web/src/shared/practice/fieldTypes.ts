export type Groups = Record<string, Record<string, readonly [string, string, string?]>>;
export type Fields<T extends Groups> = {
	[Section in keyof T]: { [K in keyof T[Section]]: T[Section][K][1] extends "check" ? boolean : string };
}[keyof T];
export type Merge<T> = (T extends unknown ? (value: T) => void : never) extends (value: infer R) => void ? R : never;
export type AuditData = {
	inherited?: boolean;
	createdAt?: string;
	createdBy?: string;
	updatedAt?: string;
	updatedBy?: string;
};

export function defaults<T extends Groups> (groups: T) {
	return Object.fromEntries(
		Object.values(groups).flatMap((group) =>
			Object.entries(group).map(([name, [, type]]) => [name, type === "check" ? false : ""]),
		),
	) as Merge<Fields<T>>;
}

export function editableRow<T extends AuditData> (row: T) {
	const { createdAt, createdBy, updatedAt, updatedBy, inherited, ...fields } = row;
	return fields;
}

export type Issue = { name: string; message: string };
