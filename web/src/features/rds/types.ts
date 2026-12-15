export type Site = {
	id: string;
	name: string;
	canCreate: boolean;
	responsible: boolean;
	ursResponsible?: boolean;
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
type Option = { code: string; name: string };
export type Catalogs = {
	causes?: Option[];
	kinds?: Option[];
	porto?: Option[];
	materialTypes?: Option[];
	choices?: Option[];
	incoterms?: Option[];
	currencies?: Option[];
	countries?: (Option & { alias?: string })[];
	phones?: (Option & { prefix: string; alias?: string })[];
};
export type Directory = { sites: Site[]; deskCount: number; approvalCount?: number };
