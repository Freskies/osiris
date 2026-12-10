const main = document.querySelector("#main");
const site = document.querySelector("#site");
const dialog = document.querySelector("#dialog");
const live = document.querySelector("#live");
const nav = [
	["Operazioni", [["home", "⌂", "Scrivania"], ["rds", "▤", "Richieste di spedizione"], ["sign", "✓", "Approvazioni"]]],
	["Magazzino", [["cmr", "↓", "Entrata merce · CMR"], ["ddc", "↑", "Uscita merce · DDC"], ["stock", "▦", "Giacenze"]]],
	["Custom & Logistics", [["im", "↳", "Pratiche Import"], ["ex", "↗", "Pratiche Export"], ["temp", "◷", "Merce in temporanea"]]],
];
const rows = [
	{
		id: "26-RDS-TO-0184",
		page: "rds",
		name: "Gruppo di collaudo",
		site: "Torino",
		status: "Bozza",
		action: "Continua la compilazione",
		owner: "Richiedente",
	},
	{
		id: "26-RDS-GE-0081",
		page: "rds",
		name: "Ricambi per manutenzione",
		site: "Genova",
		status: "In Firma",
		action: "Esamina e firma",
		owner: "Approvatori",
	},
	{
		id: "26-GE-0051",
		page: "cmr",
		name: "Componenti in arrivo",
		site: "Genova",
		status: "Attesa pratica",
		action: "Segui la pratica Import",
		owner: "Custom & Logistics",
	},
	{
		id: "26-RDS-TO-0179",
		page: "rds",
		name: "Banchi di prova",
		site: "Torino",
		status: "Autorizzata",
		action: "Consolida i colli",
		owner: "Magazzino",
	},
	{
		id: "26-EX-0042",
		page: "ex",
		name: "Strumenti per dimostrazione",
		site: "Torino",
		status: "Bozza",
		action: "Conferma la pratica Export",
		owner: "Custom & Logistics",
	},
	{
		id: "26-RDS-TO-0173",
		page: "rds",
		name: "Supporti di montaggio",
		site: "Torino",
		status: "Rifiutata",
		action: "Crea una bozza corretta",
        reason: "Manca il numero di serie del supporto sulla riga 1.",
        rejectedBy: "Anna Neri",
		owner: "Richiedente",
	},
	{
		id: "26-IM-0028",
		page: "im",
		name: "Componenti in arrivo",
		site: "Genova",
		status: "Bozza",
		action: "Conferma la pratica Import",
		owner: "Custom & Logistics",
	},
	{
		id: "26-TO-0092",
		page: "ddc",
		name: "Strumenti per dimostrazione",
		site: "Torino",
		status: "Attesa pratica",
		action: "Attendi la conferma Export",
		owner: "Custom & Logistics",
	},
];
const tabs = ["Dati principali", "Materiali", "Trade Compliance", "Colli e imballi", "Allegati", "Attività"];
const storeKey = "osiris-ux-demo-v1";
let saved;
try {
	saved = JSON.parse(localStorage.getItem(storeKey) || "{}");
} catch {
	saved = {};
}
const drafts = {};
const parentCorrections = new Map();
const balance = { initial: 12, movements: [{ id: "26-IM-0017", qty: 4 }] };
let pending;
let timer;

function escapeHtml (value = "") {
	return String(value).replace(/[&<>"']/g, char => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;",
		"'": "&#39;",
	})[char]);
}

function notify (message) {
	live.textContent = message;
	clearTimeout(timer);
	timer = setTimeout(() => {
		live.textContent = "";
	}, 4500);
}

function route () {
	const [page = "home", id = "", tab = ""] = location.hash.slice(1).split("/");
	return { page: page || "home", id, tab: Number(tab) || 0 };
}

function href (row, tab = 0) {
	return "#" + row.page + "/" + row.id + "/" + tab;
}

function heading (title, copy, action = "") {
	return "<div class=\"hero\"><div><h1 tabindex=\"-1\">" + title + "</h1><p>" + copy + "</p></div>" + action + "</div>";
}

function table (label, columns, body) {
	return "<div class=\"table-wrap\" tabindex=\"0\" role=\"region\" aria-label=\"" + label + "\"><table><thead><tr>" +
		columns.map(col => "<th scope=\"col\">" + col + "</th>").join("") + "</tr></thead><tbody>" + body + "</tbody></table></div>";
}

function pill (status) {
	const tone = ["Autorizzata", "Completata", "Consolidata"].includes(status) ? "good" :
		status === "Rifiutata" ? "bad" : ["In Firma", "Attesa pratica"].includes(status) ? "wait" : "";
	return "<span class=\"pill " + tone + "\">" + status + "</span>";
}

function scoped () {
	return rows.filter(row => site.value === "Tutti i siti" || row.site === site.value);
}

function renderQueue (page) {
    const titles = Object.fromEntries(nav.flatMap(([, links]) => links.map(([key, , label]) => [key, label])));
    const visible = scoped().filter(row => page === "sign" ?
        row.status === "In Firma" && row.stage !== 2 : row.page === page);
    const newButton = page === "rds" ? '<button class="primary" data-action="new">+ Nuova RDS</button>' : '';
    main.innerHTML = heading(titles[page], "Pratiche nel sito selezionato.", newButton) +
        '<section class="panel"><div class="section-head"><div><h2>Pratiche</h2><p id="count"></p></div></div>' +
        '<search class="toolbar"><label>Cerca <input type="search" id="query" placeholder="Pratica, materiale, sito"></label>' +
        '<label>Stato <select id="status-filter"><option>Tutti</option>' +
        [...new Set(visible.map(row => row.status))].map(status => "<option>" + status + "</option>").join("") +
        '</select></label></search><div id="results"></div></section>';
	const query = document.querySelector("#query");
	const filter = document.querySelector("#status-filter");
	const update = () => {
		const matches = visible.filter(row => [row.id, row.name, row.site].join(" ").toLowerCase().includes(query.value.trim().toLowerCase()) &&
			(filter.value === "Tutti" || filter.value === row.status));
		document.querySelector("#count").textContent = matches.length + " pratiche";
		document.querySelector("#results").innerHTML = table("Pratiche operative", ["Pratica", "Sito", "Stato", "Prossimo passaggio"],
			matches.map(row => "<tr><th scope=\"row\"><a href=\"" + href(row) + "\">" + row.id + "</a></th><td>" + row.site +
				"</td><td>" + pill(row.status) + "</td><td>" + row.action + "<small>" + row.name + " · " + row.owner + "</small></td></tr>").join("") ||
			"<tr><td colspan=\"4\">Nessuna pratica corrisponde ai filtri.</td></tr>");
	};
	query.addEventListener("input", update);
	filter.addEventListener("change", update);
	update();
}

function field (label, key, data, editable, type = "text") {
	return "<label class=\"field\">" + label + "<input type=\"" + type + "\" name=\"" + key + "\" value=\"" +
		escapeHtml(data[key]) + "\"" + (editable ? "" : " readonly") + "></label>";
}

function group (title, fields) {
	return "<fieldset><legend>" + title + "</legend><div class=\"fields\">" + fields + "</div></fieldset>";
}

function outstanding () {
	return balance.initial - balance.movements.reduce((sum, item) => sum + item.qty, 0);
}

function renderRecord (row, tab) {
	const editable = row.status === "Bozza";
	const data = drafts[row.id] ??= {
		destination: row.created ? "" : row.name,
		qty: row.created ? "" : 6,
		material: row.created ? "" : "MAT-1042",
		program: row.created ? "" : "PRG-24", ...saved[row.id],
	};
	const sections = row.page === "rds" ? [...tabs, "Approvatori"] :
		["im", "ex"].includes(row.page) ? [...tabs, "Dati bolla", "Fatture", "Costi"] : tabs;
	const cmr = rows.find(item => item.id === "26-GE-0051");
	const im = rows.find(item => item.id === "26-IM-0028");
	const ex = rows.find(item => item.page === "ex");
	const ddc = rows.find(item => item.page === "ddc");
	const source = rows.find(item => item.id === "26-RDS-TO-0179");
	const related = {
		[cmr.id]: [im], [im.id]: [cmr], [ex.id]: [source, ...(ex.status === "Completata" ? [ddc] : [])],
		[ddc.id]: [source, ex], [source.id]: source.status === "Consolidata" ? [ex] : [],
	}[row.id] || (row.origin ? [rows.find(item => item.id === row.origin)] : []);
	let action = "";
	let note = "";
	if (row.status === "Rifiutata") {
		action = "<button class=\"primary\" data-action=\"copy\">Crea nuova bozza</button>";
		note = "<strong>Motivo del rifiuto · " + escapeHtml(row.rejectedBy || "Approvazione") + "</strong><br>" + escapeHtml(row.reason || "Motivazione non disponibile.");
	} else if (row.status === "In Firma" && row.stage === 2) {
		note = "Sequenza 1 completata · La sequenza 2 attende la firma nominativa di Anna Neri.";
	} else if (row.status === "In Firma" && row.created) {
		note = "In attesa della firma degli approvatori assegnati.";
	} else if (row.status === "In Firma") {
		action = "<button class=\"primary\" data-action=\"sign\">Firma assegnazione</button>";
		note = "Sequenza 1 in corso · 2 firme su 3. La sequenza 2 si apre dopo tutte le firme del gruppo.";
	} else if (row.status === "Autorizzata") {
		action = "<button class=\"primary\" data-action=\"pack\">Consolida</button>";
		note = "Verifica Bollini MEM, quantità e colli annidati prima del passaggio a Custom &amp; Logistics.";
	} else if (row === cmr && im.status !== "Completata") {
		note = "Completa sarà disponibile dopo la conferma della pratica Import collegata.";
	} else if (row === ddc && ex.status !== "Completata") {
		note = "Crea DDC sarà disponibile dopo la conferma della pratica Export collegata.";
	} else if (row === ex && source.status !== "Consolidata" && editable) {
		note = "Conferma sarà disponibile dopo il consolidamento della RDS internazionale di origine.";
	} else if (row === cmr && row.status !== "Completata") {
		action = "<button class=\"primary\" data-action=\"receive\">Completa CMR</button>";
		note = "Pratica Import confermata. La ricezione registrerà le quantità nel sito Genova.";
	} else if (row === ddc && row.status === "Attesa pratica") {
		action = "<button class=\"primary\" data-action=\"dispatch\">Crea DDC</button>";
		note = "Export confermato. Il DDC riprende la RDS e la pratica Export collegate.";
	} else if (editable && row.page === "rds") {
		action = "<button class=\"primary\" data-action=\"submit\">Invia in firma</button>";
	} else if (editable && ["im", "ex"].includes(row.page)) {
		action = "<button class=\"primary\" data-action=\"customs\">Conferma pratica</button>";
	} else if (editable && row === ddc) {
		note = "Bozza DDC pronta per la revisione. Controlli finali e momento dello scarico fisico da definire.";
	}
	let content;
	switch (sections[tab]) {
		case "Materiali":
			content = "<p class=\"muted\">Quantità e riferimenti appartengono alla riga. Origine: <a href=\"#stock\">giacenza e CMR</a>.</p>" +
				table("Materiali della pratica", ["Codice materiale", "Quantità", "Numero di serie", "Commessa riga", "Programma riga"],
					"<tr><th scope=\"row\">" + field("Codice", "material", data, editable) + "</th><td>" + field("Quantità (pz)", "qty", data, editable, "number") +
					"</td><td>" + field("Numero di serie", "serial", data, editable) + "</td><td>" + field("Commessa", "lineProject", data, editable) + "</td><td>" + field("Programma", "lineProgram", data, editable) + "</td></tr>") +
				group("Dettaglio materiale", field("Descrizione", "materialDescription", data, editable) +
					field("Part number", "partNumber", data, editable) + field("Lotto", "batch", data, editable) +
					field("Paese di origine", "countryOfOrigin", data, editable) + field("Unità di misura", "uom", data, editable) +
					field("Peso netto unitario (kg)", "unitNetWeight", data, editable, "number"));
			break;
		case "Trade Compliance":
			content = group("Dati della pratica", field("Licenza", "license", data, editable) + field("PECP/CECC", "pecp", data, editable) +
					field("Note Export Controlled", "controlNote", data, editable) + ["Export Controlled", "Ex Art. 28", "Legge 185/90"].map((label, index) =>
						"<label class=\"field checkbox\"><input type=\"checkbox\" name=\"flag" + index + "\"" + (data["flag" + index] ? " checked" : "") +
						(editable ? "" : " disabled") + "> " + label + "</label>").join("")) +
				group("Dati della riga " + escapeHtml(data.material), field("Codice export", "exportCode", data, editable) +
					field("Classifica di sicurezza", "security", data, editable));
			break;
		case "Colli e imballi":
			content = group("Gerarchia dei colli", "<div><details open><summary>PAL-001 · Pallet</summary><ul><li>BOX-014 · Cassa interna · MAT-1042</li></ul></details></div>" +
					field("Bollini MEM", "mem", { mem: "MEM-0642", ...data }, editable || row.status === "Autorizzata")) +
				"<p class=\"muted\">Esempio di collo annidato. Le regole di ripartizione delle quantità e dei pesi sono in revisione.</p>";
			break;
		case "Approvatori":
			content = table("Sequenze di firma", ["Sequenza", "Divisione", "Ruolo", "Utente", "Firma"], [
					["1", row.site, "Responsabile", "Qualsiasi utente idoneo", "Luca Bianchi"],
					["1", row.site, "Responsabile", "Qualsiasi utente idoneo", "Sara Verdi"],
					["1", row.site, "Responsabile", "Qualsiasi utente idoneo", row.stage === 2 ? "Maria Rossi" : "In attesa"],
					["2", row.site, "Custom & Logistics", "Anna Neri", row.stage === 2 ? "In attesa" : "Da attivare"],
				].map(values => "<tr>" + values.map((value, index) => index ? "<td>" + value + "</td>" : "<th scope=\"row\">" + value + "</th>").join("") + "</tr>").join("")) +
				"<p class=\"muted\">Gli incarichi senza utente nella stessa sequenza richiedono firmatari distinti.</p>";
			break;
		case "Allegati":
			content = "<h2>Allegati della pratica</h2><p class=\"muted\">Packing list · Documento di esempio</p>";
			break;
		case "Attività":
			content = "<h2>Attività</h2><p class=\"muted\">Verifica documenti di spedizione · Da completare</p>";
			break;
		case "Dati bolla":
			content = group("Dichiarazione doganale", field("Numero bolla", "declaration", data, editable) +
				field("MRN", "mrn", data, editable) + field("Data bolla", "declarationDate", data, editable, "date") +
				field("Scadenza doganale", "customsDueDate", data, editable, "date") +
				field("Valore statistico", "statisticalValue", data, editable, "number"));
			break;
		case "Fatture":
		case "Costi":
			content = "<p class=\"muted\">Sezione riservata alla revisione dei campi e delle regole operative.</p>";
			break;
		default:
			content = group("Spedizione", field("Destinatario", "destination", data, editable) +
					field("Note", "notes", data, editable) + "<p><strong>Sito</strong><br>" + row.site + "</p><p><strong>Divisione</strong><br>Torino</p>") +
				"<details><summary>Consegna e trasporto</summary>" +
				group("Consegna", field("Indirizzo", "deliveryAddress", data, editable) +
					field("Paese", "deliveryCountry", data, editable) + field("Data consegna", "deliveryDate", data, editable, "date") +
					field("Orario di ricezione", "receivingHours", data, editable) +
					field("AWB", "awb", data, editable) + field("HAWB", "hawb", data, editable)) + "</details>" +
				group("Riferimenti comuni", ["Commessa", "CIG", "CUP", "Programma", "CdC"].map(label => field(label, label.toLowerCase(), data, editable)).join("")) +
				"<p class=\"muted\">In applicazione, questi valori saranno proposti sulle righe. Le eccezioni si gestiscono in Materiali.</p>";
	}
	main.innerHTML = heading(row.id + " " + pill(row.status), row.name + " · Sito " + row.site, action) +
		(note ? "<div class=\"notice\">" + note + "</div>" : "") + "<div class=\"layout\"><section class=\"panel\">" +
		"<nav class=\"tabs\" aria-label=\"Sezioni pratica\">" + sections.map((label, index) => "<a href=\"" + href(row, index) + "\"" +
			(tab === index ? " aria-current=\"page\"" : "") + ">" + label + "</a>").join("") + "</nav>" +
		"<form id=\"record-form\" method=\"post\" aria-label=\"Dati pratica\"><div class=\"panel-body stack\">" + content + "</div>" +
		"<div class=\"footer\"><span id=\"save-state\">" + (editable ? "Modifiche gestite in questa demo locale" : "Pratica in consultazione") + "</span>" +
		(editable ? "<button type=\"submit\">Salva bozza <small>Ctrl+S</small></button>" : "") + "</div></form></section>" +
		"<aside class=\"rail\"><h2>Processi correlati</h2>" +
		(related.map(item => "<div class=\"rail-item\"><a href=\"" + href(item) + "\">" + item.id + "</a><p>" + pill(item.status) + "</p></div>").join("") ||
			"<p class=\"muted\">Nessuna pratica collegata.</p>") + "</aside></div>";
	const form = document.querySelector("#record-form");
	form.addEventListener("input", event => {
		const input = event.target;
		if (!input.name) return;
		data[input.name] = input.type === "checkbox" ? input.checked : input.value;
		document.querySelector("#save-state").textContent = "Modifiche da salvare";
	});
	form.addEventListener("submit", event => {
		event.preventDefault();
		saved[row.id] = { ...data, record: row.created ? row : undefined };
		try {
			localStorage.setItem(storeKey, JSON.stringify(saved));
			document.querySelector("#save-state").textContent = "Bozza salvata in questo browser";
			notify("Bozza salvata");
		} catch {
			notify("Memorizzazione del browser non disponibile");
		}
	});
}

function renderStock () {
	const stock = [
		["MAT-1042", "Torino", "26-TO-0041", "12 pz"],
		["MAT-2081", "Genova", "26-GE-0044", "8 pz"],
	];
	const completed = rows.find(row => row.page === "cmr" && row.status === "Completata");
	if (completed) stock.push(["MAT-1042", completed.site, completed.id, drafts[completed.id].qty + " pz"]);
	const visible = stock.filter(item => site.value === "Tutti i siti" || site.value === item[1]);
	main.innerHTML = heading("Giacenze", "Disponibilità fisica e provenienza per riga di entrata.") +
		"<section class=\"panel\"><div class=\"section-head\"><h2>Materiali disponibili</h2></div>" +
		table("Giacenza fisica per sito", ["Materiale", "Sito fisico", "CMR · Riga origine", "Disponibile"],
			visible.map(([code, location, receipt, quantity]) => "<tr><th scope=\"row\">" + code + "</th><td>" + location +
				"</td><td>" + receipt + " · 1</td><td class=\"num\">" + quantity + "</td></tr>").join("")) + "</section>";
}

function renderRegister () {
	const visible = site.value !== "Genova";
	main.innerHTML = heading("Temporanea doganale", "Consulta i carichi originari, i residui e gli scarichi collegati.") +
		"<div class=\"layout\"><section class=\"panel\"><div class=\"section-head\"><h2>Registro temporaneo</h2></div>" +
		"<search class=\"toolbar\"><label>Sigla pratica <select id=\"sigla\"><option>Tutte</option><option>EX</option><option>IM</option></select></label>" +
		"<label>Codice programma <input id=\"program-filter\" type=\"search\" size=\"9\"></label>" +
		"<label><input id=\"zero\" type=\"checkbox\"> Mostra anche righe a 0</label></search><div id=\"register-results\"></div></section>" +
		"<aside class=\"rail\"><h2>Scarichi collegati</h2><div id=\"register-history\"></div></aside></div>";
	const filter = document.querySelector("#sigla");
	const program = document.querySelector("#program-filter");
	const zero = document.querySelector("#zero");
	const update = () => {
		const matches = visible && filter.value !== "IM" && "PRG-24".includes(program.value.trim().toUpperCase()) && (outstanding() || zero.checked);
		document.querySelector("#register-results").innerHTML = table("Carichi e residui", ["Carico EX", "Materiale", "Carico", "Residuo"],
			matches ? "<tr><th scope=\"row\"><a href=\"#temp/carico\">26-EX-0021</a></th><td>MAT-1042<small>PRG-24 · Torino</small></td>" +
				"<td class=\"num\">12 pz</td><td class=\"num\">" + outstanding() + " pz</td></tr>" :
				"<tr><td colspan=\"4\">Nessun carico corrisponde ai filtri.</td></tr>");
		document.querySelector("#register-history").innerHTML = matches ? balance.movements.map(item =>
				"<div class=\"rail-item\"><a href=\"#temp/" + item.id + "\">" + item.id + "</a><p class=\"muted\">" + item.qty + " pz scaricati</p></div>").join("") +
			(outstanding() ? "<div class=\"rail-item\"><a href=\"#temp/rientro\">Prepara un rientro →</a></div>" : "") :
			"<p class=\"muted\">Nessun movimento nei risultati.</p>";
	};
	filter.addEventListener("change", update);
	program.addEventListener("input", update);
	zero.addEventListener("change", update);
	update();
}

function renderMovement (id) {
	const movement = balance.movements.find(item => item.id === id);
	const isReturn = id === "rientro";
	const title = isReturn ? "Rientro · Bozza IM" : movement ? movement.id : "26-EX-0021";
	main.innerHTML = heading(title, "MAT-1042 · PRG-24 · Sito Torino", "<a href=\"#temp\">Torna al registro</a>") +
		"<section class=\"panel\"><div class=\"panel-body stack\"><h2>" + (movement ? "Scarico doganale" : "Carico originario") + "</h2>" +
		"<p><a href=\"#temp/carico\">26-EX-0021</a> · Riga 1 · Carico 12 pz · Residuo <strong>" + outstanding() + " pz</strong></p>" +
		(movement ? "<p>Quantità scaricata: " + movement.qty + " pz</p>" : "") +
		(isReturn && outstanding() ? "<form id=\"discharge\" method=\"post\" class=\"stack\"><p>Tipo Intrastat 6 · Rientro s/regolamento</p>" +
			"<label class=\"field\">Quantità da scaricare (pz)<input style=\"max-width:12rem\" type=\"number\" name=\"qty\" required min=\"1\" max=\"" +
			outstanding() + "\" aria-describedby=\"available\"></label><p id=\"available\" class=\"muted\">Disponibili " + outstanding() +
			" pz sulla riga selezionata.</p><button class=\"primary\" type=\"submit\">Verifica e conferma rientro</button></form>" : "") + "</div></section>";
	document.querySelector("#discharge")?.addEventListener("submit", event => {
		event.preventDefault();
		const qty = Number(new FormData(event.currentTarget).get("qty"));
		confirmAction("Conferma rientro", "Scarica " + qty + " pz dal carico 26-EX-0021. Residuo previsto: " + (outstanding() - qty) + " pz.", () => {
			if (qty > outstanding()) {
				notify("Il residuo è cambiato. Verifica la quantità.");
				render();
				return;
			}
			balance.movements.push({ id: "26-IM-00" + (30 + balance.movements.length), qty });
			location.hash = "temp";
			notify("Scarico registrato nella demo");
		});
	});
}

function render (moveFocus = false) {
	const { page, id, tab } = route();
	document.querySelector("#nav").innerHTML = nav.map(([groupName, links]) => "<div class=\"nav-group\">" + groupName + "</div>" +
		links.map(([key, icon, label]) => "<a class=\"nav-link\" href=\"#" + key + "\"" + (page === key ? " aria-current=\"page\"" : "") +
			"><span class=\"nav-icon\" aria-hidden=\"true\">" + icon + "</span>" + label + "</a>").join("")).join("");
	document.querySelector("#crumb").textContent = (document.querySelector(".nav-link[aria-current]")?.textContent.slice(1) || "Scrivania") +
		(id ? " / Dettaglio" : "");
	const row = scoped().find(item => item.id === id && item.page === page);
	if (page === "home") renderDesk();
    else if (page === "stock") renderStock();
	else if (page === "temp") {
		if (id && site.value !== "Genova") renderMovement(id);
		else renderRegister();
	} else if (row) renderRecord(row, tab);
	else if (id) main.innerHTML = heading("Pratica non disponibile", "Controlla il filtro Sito o torna alla coda.", "<a href=\"#home\">Torna alla scrivania</a>");
	else renderQueue(nav.some(([, links]) => links.some(([key]) => key === page)) ? page : "rds");
	if (moveFocus) main.querySelector("h1")?.focus();
}

function confirmAction (title, copy, callback, label = "Conferma") {
	document.querySelector("#dialog-title").textContent = title;
	document.querySelector("#dialog-copy").textContent = copy;
	document.querySelector("#confirm").textContent = label;
	dialog.returnValue = "";
	pending = callback;
	dialog.showModal();
}

dialog.addEventListener("close", () => {
	const callback = pending;
	pending = undefined;
	if (dialog.returnValue === "confirm") callback?.();
});

function newDraft (source, kind = "rds") {
	const sequence = String(185 + rows.filter(row => row.created).length).padStart(4, "0");
	const locationCode = (source?.site || site.value) === "Genova" ? "GE" : "TO";
	const prefixes = { rds: "RDS-" + locationCode, cmr: locationCode, im: "IM" };
	const titles = { rds: "Nuova richiesta", cmr: "Nuova entrata merce", im: "Nuova pratica Import" };
	const next = {
		id: "26-" + prefixes[kind] + "-" + sequence,
		page: kind,
		name: source?.name || titles[kind],
		site: source?.site || (site.value === "Genova" ? "Genova" : "Torino"),
		status: "Bozza",
		action: "Continua la compilazione",
		owner: { rds: "Richiedente", cmr: "Magazzino", im: "Custom & Logistics" }[kind],
		created: true,
		origin: source?.id,
	};
	rows.unshift(next);
	if (source) {
		drafts[next.id] = { destination: source.name, qty: 6, material: "MAT-1042", program: "PRG-24", ...drafts[source.id] };
		parentCorrections.set(source.id, next.id);
	}
	location.hash = href(next);
}

main.addEventListener("click", event => {
	const button = event.target.closest("button[data-action]");
	if (!button) return;
	const { id } = route();
	const row = scoped().find(item => item.id === (button.dataset.id || id));
	const refresh = (status, action, owner = row.owner) => {
		Object.assign(row, { status, action, owner });
		render(true);
		notify(status);
	};
	switch (button.dataset.action) {
		case "new":
			newDraft(undefined, button.dataset.kind);
			break;
		case "copy":
			confirmAction("Crea nuova bozza", "Copia i dati e i collegamenti della richiesta. La pratica originale resta rifiutata.", () => newDraft(row), "Crea bozza");
			break;
		case "submit":
			confirmAction("Invia in firma", "Nella demo si attiva la sequenza 1 con le assegnazioni di esempio.", () => refresh("In Firma", "Esamina e firma", "Approvatori"), "Invia in firma");
			break;
		case "sign":
			confirmAction("Firma assegnazione", "La firma di Maria Rossi completa la sequenza 1 e apre l’assegnazione nominativa ad Anna Neri.", () => {
				row.stage = 2;
				refresh("In Firma", "Attendi la firma di Anna Neri", "Approvatori");
			}, "Firma");
			break;
		case "pack":
			confirmAction("Consolida RDS", "La spedizione internazionale passa a Custom & Logistics con la struttura dei colli e i Bollini MEM.", () => refresh("Consolidata", "Apri la pratica Export collegata", "Custom & Logistics"), "Consolida");
			break;
		case "customs":
			confirmAction("Conferma pratica", "Il magazzino potrà proseguire con il movimento collegato.", () => refresh("Completata", "Consulta il movimento collegato"));
			break;
		case "receive":
			confirmAction("Completa CMR", "Registra la ricezione nel sito Genova. La registrazione è simulata.", () => refresh("Completata", "Consulta ricezione"), "Completa CMR");
			break;
		case "dispatch":
			confirmAction("Crea DDC", "Prepara la bozza con i riferimenti alla RDS e alla pratica Export.", () => refresh("Bozza", "Rivedi la bozza DDC", "Magazzino"), "Crea DDC");
			break;
	}
});
document.addEventListener("keydown", event => {
	const save = document.querySelector("#record-form button[type=submit]");
	if (save && !dialog.open && !event.isComposing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
		event.preventDefault();
		save.form.requestSubmit(save);
	}
});
for (const value of Object.values(saved)) {
    if (!value.record) continue;
    rows.unshift(value.record);
    if (value.record.origin) parentCorrections.set(value.record.origin, value.record.id);
}
site.addEventListener("change", () => render());
window.addEventListener("hashchange", () => render(true));





const deskRoles = {
    requester: "Richiedente e approvatore",
    warehouse: "Magazzino",
    customs: "Custom & Logistics",
};
const deskStarts = {
    requester: '<button class="primary" data-action="new">+ Nuova RDS</button>',
    warehouse: '<button class="primary" data-action="new" data-kind="cmr">+ Nuova entrata merce</button>',
    customs: '<button class="primary" data-action="new" data-kind="im">+ Nuova pratica Import</button>',
};
let deskRole = "requester";

function renderDesk () {
    const items = scoped();
    const rowsByRole = {
        requester: [
            ["Approvazioni da fare", items.filter(row => row.status === "In Firma" && row.stage !== 2 && !row.created),
                row => '<a class="action-link" href="' + href(row, 6) + '">Esamina e firma →</a>'],
            ["RDS da correggere", items.filter(row => row.status === "Rifiutata" && !parentCorrections.has(row.id)),
                row => '<button data-action="copy" data-id="' + row.id + '">Crea bozza corretta</button>'],
            ["Bozze da riprendere", items.filter(row => row.page === "rds" && row.status === "Bozza"),
                row => '<a class="action-link" href="' + href(row) + '">Riprendi bozza →</a>'],
            ["In attesa di altri", items.filter(row => row.created && row.page === "rds" && row.status === "In Firma"),
                row => '<a class="action-link" href="' + href(row, 6) + '">Vedi firme →</a>'],
        ],
        warehouse: [
            ["Ricezioni da completare", items.filter(row => row.page === "cmr" && row.status === "Attesa pratica" &&
                rows.some(item => item.id === "26-IM-0028" && item.status === "Completata"))],
            ["RDS da consolidare", items.filter(row => row.status === "Autorizzata")],
            ["DDC da creare", items.filter(row => row.page === "ddc" && row.status === "Attesa pratica" &&
                rows.some(item => item.id === "26-EX-0042" && item.status === "Completata"))],
            ["Bozze da riprendere", items.filter(row => ["cmr", "ddc"].includes(row.page) && row.status === "Bozza")],
            ["In attesa di Custom & Logistics", items.filter(row => row.status === "Attesa pratica" &&
                ((row.page === "cmr" && rows.some(item => item.id === "26-IM-0028" && item.status !== "Completata")) ||
                (row.page === "ddc" && rows.some(item => item.id === "26-EX-0042" && item.status !== "Completata")))),
                row => '<a class="action-link" href="' + href(row) + '">Vedi pratica →</a>'],
        ],
        customs: [
            ["Pratiche da confermare", items.filter(row => row.status === "Bozza" && (row.id === "26-IM-0028" ||
                (row.page === "ex" && rows.some(item => item.id === "26-RDS-TO-0179" && item.status === "Consolidata"))))],
            ["Bozze da riprendere", items.filter(row => row.created && row.page === "im" && row.status === "Bozza")],
        ],
    };
    const groups = rowsByRole[deskRole];
    const visible = [groups[0], ...groups.slice(1).filter(([, records]) => records.length)];
    main.innerHTML = heading("La mia scrivania", "Maria Rossi · " + deskRoles[deskRole],
        '<label class="field">Ruolo demo<select id="desk-role">' +
        Object.entries(deskRoles).map(([key, label]) => '<option value="' + key + '"' +
            (key === deskRole ? ' selected' : '') + '>' + label + '</option>').join("") + '</select></label>') +
        '<div class="desk-grid"><div>' + visible.map(([title, records, action = row =>
            '<a class="action-link" href="' + href(row, row.status === "Autorizzata" ? 3 : 0) + '">' + row.action + ' →</a>']) =>
            '<section class="panel task-group"><div class="section-head"><h2>' + title + ' <span class="pill">' + records.length +
            '</span></h2></div>' + (records.length ? '<ul class="task-list">' + records.map(row =>
                '<li class="task"><div><p><strong>' + escapeHtml(row.name) + '</strong> · <a href="' + href(row) + '">' +
                row.id + '</a></p><p class="muted">' + row.site + ' · ' + row.status + '</p>' +
                (row.reason ? '<p class="reason">' + escapeHtml(row.rejectedBy) + ' · ' + escapeHtml(row.reason) + '</p>' : '') +
                '</div><div class="actions">' + action(row) + '</div></li>').join("") + '</ul>' :
                '<p class="task-empty">Nessuna attività in questa coda.</p>') + '</section>').join("") +
        '</div><aside class="rail stack"><h2>Avvia un’operazione</h2>' + deskStarts[deskRole] +
        (deskRole === "warehouse" ? '<p><a href="#stock">Consulta giacenze →</a></p>' :
            deskRole === "customs" ? '<p><a href="#temp">Consulta registro temporaneo →</a></p>' : '') + '</aside></div>';
    document.querySelector("#desk-role").addEventListener("change", event => {
        deskRole = event.target.value;
        renderDesk();
        document.querySelector("#desk-role").focus();
    });
}

const chat = document.querySelector("#chat");
function answerQuestion (question) {
    const normalized = question.toLowerCase();
    let answer = "Posso mostrarti un esempio su firme, RDS rifiutate, ricezioni internazionali o registro temporaneo.";
    if (normalized.includes("rifiut")) {
        answer = "In La mia scrivania, apri RDS da correggere, leggi la motivazione e seleziona Crea bozza corretta. Correggi i dati e invia la nuova bozza in firma.";
    } else if (normalized.includes("firm") || normalized.includes("approv")) {
        answer = "In La mia scrivania, apri Approvazioni da fare e seleziona Esamina e firma. Puoi firmare quando la tua assegnazione è attiva.";
    } else if (normalized.includes("cmr") || normalized.includes("ricezion")) {
        answer = "Nel CMR internazionale, apri la pratica Import collegata in Processi correlati. Dopo la conferma Import, il magazzino può completare il CMR.";
    } else if (normalized.includes("temporan") || normalized.includes("rientro")) {
        answer = "Apri Merce in temporanea, individua il carico originario e controlla il residuo prima di preparare il rientro.";
    }
    for (const [label, text] of [["Tu", question], ["Assistente", answer]]) {
        const message = document.createElement("p");
        message.textContent = label + " · " + text;
        chat.append(message);
    }
    chat.scrollTop = chat.scrollHeight;
}
document.querySelector("#assistant").addEventListener("click", event => {
    const question = event.target.closest("[data-question]")?.dataset.question;
    if (question) answerQuestion(question);
});
document.querySelector("#chat-form").addEventListener("submit", event => {
    event.preventDefault();
    const input = event.currentTarget.elements.question;
    if (!input.value.trim()) return;
    answerQuestion(input.value.trim());
    input.value = "";
});
render();


