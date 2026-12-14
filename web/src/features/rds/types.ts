export type Site = {
	id: string;
	name: string;
	canCreate: boolean;
	code: string;
	nextByYear: Record<string, string> | null;
};
export type Row = {
	id: string;
	self: string;
	number: string;
	status: string;
	siteId: string;
	requester: string;
	recipient: string;
	delivery: string;
	materials: number;
	actions: string[];
	updatedAt: string;
	version: number;
};
export type Unit = { code: string; label: string };
export type Directory = { units?: Unit[] | null; sites: Site[]; items: Row[] };
