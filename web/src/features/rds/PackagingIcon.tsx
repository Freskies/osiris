import { Package } from "lucide-react";

// Singular and plural catalog entries share the same silhouette.
const bag = "M3 7h18l-1 14H4L3 7ZM8 10V6a4 4 0 0 1 8 0v4";
const bundle = "M2 7h20v10H2zM2 12h5m10 0h5M7 5h3v14H7zM14 5h3v14h-3z";
const block = "M2 9l13-5 7 4v8l-13 5-7-4zM2 9l7 4 13-5M9 13v8";
const box = "M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10";
const hardCase = "M3 7h18v13H3zM8 7V4h8v3M7 7v13M17 7v13";
const coil = "M21 19h-9a8 8 0 1 1 8-8 6 6 0 1 1-12 0 4 4 0 1 1 8 0 2 2 0 1 1-4 0";
const crate = "M3 3h18v18H3zM3 7h18M3 17h18M5 7l14 10M5 17L19 7";
const carton = "M3 5h18v15H3zM9 5v7l3-2 3 2V5M6 17h4";
const lump = "M2 16l4-9 8-4 6 6 2 8-7 4H6zM6 7l5 5 9-3M11 12l4 9";
const piece = "M5 5h14v14H5z";
const parcel = "M3 5h18v15H3zM12 5v15M3 12h18";
const pallet = "M2 14l4-9h12l4 9v3H2zM8 14l2-9m4 0 2 9M2 14h20M3 17v3h3v-3m5 0v3h2v-3m5 0v3h3v-3";
const slab = "M2 13l12-7 8 5v3l-12 7-8-5zM2 13l8 5 12-7M10 18v3";
const tranche = "M3 18V8l18 6v4zM3 8l5-4 13 10";

const shapes = new Map(Object.entries({
	BAG: bag, BAGS: bag,
	BDL: bundle, BDLS: bundle,
	BLC: block, BLCS: block,
	BOX: box, BOXS: box,
	BUL: "M2 19h20L15 9l-3 3-3-5zM8 16h.1m6-1h.1M15 5h.1M5 10h.1",
	CAS: hardCase, CASS: hardCase,
	COI: coil, COIS: coil,
	CRA: crate, CRAS: crate,
	CRT: carton, CRTS: carton,
	LUM: lump, LUMS: lump,
	PAIR: "M2 7h8v10H2zM14 7h8v10h-8z",
	PC: piece, PCS: piece,
	PKG: parcel, PKGS: parcel,
	PLT: pallet, PLTS: pallet,
	REE: "M3 3h18v3H3zM3 18h18v3H3zM6 6v12M18 6v12M6 11l12-4M6 16l12-4M12 18l6-2",
	SLA: slab, SLAS: slab,
	TRA: tranche, TRAS: tranche,
}));

export function PackagingIcon ({ code }: { code: string }) {
	const path = shapes.get(code.toUpperCase());
	if (!path) return <Package size={20} aria-hidden="true"/>;
	return (
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
		     strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d={path}/>
		</svg>
	);
}
