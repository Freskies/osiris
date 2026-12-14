export const shipmentFields = {
	"Dati della spedizione": {
		kind: ["Tipologia", "kind"],
		location: ["Ubicazione del materiale", "text"],
		packingDate: ["Data imballo", "date"],
		notes: ["Note", "area"],
	},
	Destinatario: {
		recipient: ["Ragione sociale", "party"],
		address: ["Indirizzo", "text"],
		countryCode: ["Codice nazione", "text"],
		country: ["Nazione", "text"],
		contact: ["Referente (POC)", "text"],
		email: ["Email", "text"],
		phone: ["Telefono", "text"],
		delivery: ["Data consegna", "date"],
		hours: ["Orario ricezione merci", "text"],
	},
	"Ordini e contratti": {
		purchaseOrder: ["Ordine d’acquisto", "text"],
		salesContract: ["Contratto di vendita", "text"],
		rda: ["RDA", "text"],
		incoterms: ["Incoterms", "incoterms"],
		porto: ["Porto", "porto"],
		currency: ["Valuta", "currency"],
	},
} as const;
export const additionalFields = {
	"Altre informazioni": {
		inspection: ["Obbligo collaudo", "check"],
		inspectionNotes: ["Dettagli collaudo", "text"],
		additionalNotes: ["Note aggiuntive", "area"],
	},
	Proprietario: {
		owner: ["Nominativo proprietario", "party"],
		ownerAttention: ["All’attenzione di (proprietario)", "text"],
	},
	Cessionario: {
		transferee: ["Nominativo cessionario", "party"],
		transfereeAttention: ["All’attenzione di (cessionario)", "text"],
	},
	"Custom Broker": {
		broker: ["Nominativo broker", "party"],
		brokerAttention: ["All’attenzione di (broker)", "text"],
		brokerEmail: ["Email broker", "text"],
		brokerPhone: ["Telefono broker", "text"],
	},
} as const;
export const headerFields = { ...shipmentFields, ...additionalFields };
export const commonFields = {
	"Dati contabili": {
		project: ["Commessa", "text"],
		projectName: ["Descrizione commessa", "text"],
		cig: ["CIG", "text"],
		cup: ["CUP", "text"],
		program: ["Programma", "text"],
		programName: ["Descrizione programma", "text"],
		costCenter: ["CdC", "text"],
		costCenterName: ["Descrizione CdC", "text"],
	},
} as const;
export const lineFields = {
	Identificazione: {
		quantity: ["Quantità", "decimal"],
		unit: ["UM", "unit"],
		code: ["Codice materiale", "text"],
		description: ["Descrizione materiale", "text"],
		partNumber: ["Part Number", "text"],
		serialNumber: ["Serial Number", "text"],
		lot: ["Lotto / Batch", "text"],
		materialType: ["Tipologia materiale", "text"],
		originCode: ["Codice paese", "text"],
		origin: ["Paese di origine", "text"],
		partial: ["Informazioni parziali", "check"],
	},
	"Valore articolo": {
		unitWeight: ["Peso netto unitario (kg)", "decimal"],
		unitValue: ["Valore unitario", "decimal"],
	},
	"Controlli e sicurezza": {
		controlled: ["Export Controlled", "check"],
		article28: ["Ex Art. 28", "check"],
		dualUse: ["Dual Use", "check"],
		law185: ["Legge 185/90", "check"],
		exportCode: ["Codice export", "text"],
		classified: ["Classificazione sicurezza", "check"],
		classification: ["Livello di sicurezza", "text"],
	},
	"Specifiche trasporto": {
		cold: ["Refrigerato", "check"],
		temperature: ["Temperatura", "text"],
		lift: ["Sponda idraulica", "check"],
		liftNotes: ["Note sponda idraulica", "text"],
		dangerous: ["Dangerous", "choice"],
		dangerousWeight: ["Peso netto pericoloso (kg)", "decimal"],
		xray: ["Sottoponibile a raggi X", "choice"],
		xrayNotes: ["Note raggi X", "text"],
	},
	"Beni aziendali": { asset: ["Capex / Cespite", "check"], capex: ["Codice CAPEX", "text"] },
} as const;
export const boxFields = {
	"Identificazione collo": {
		mem: ["Bollini MEM", "text"],
		boxType: ["Tipo box", "text"],
		boxDescription: ["Descrizione box", "text"],
		boxId: ["Box ID", "text"],
	},
	"Dimensioni e pesi": {
		length: ["Lunghezza (cm)", "decimal"],
		width: ["Larghezza (cm)", "decimal"],
		height: ["Altezza (cm)", "decimal"],
		tare: ["Tara (kg)", "decimal"],
		net: ["Peso netto (kg)", "decimal"],
		gross: ["Peso lordo (kg)", "decimal"],
	},
	Movimentazione: {
		stackable: ["Colli sovrapponibili", "check"],
		stackNotes: ["Note sovrapposizione", "text"],
		shock: ["Shock Recorder", "check"],
		shockNotes: ["Note Shock Recorder", "text"],
	},
} as const;
export const approverFields = {
	Approvazione: {
		sequence: ["Sequenza", "text"],
		division: ["Divisione", "site"],
		role: ["Ruolo", "text"],
		username: ["Utente", "text"],
	},
} as const;
