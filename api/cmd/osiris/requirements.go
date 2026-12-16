package main

import (
	"fmt"
	"strings"
)

// Use row IDs so the client can locate errors even after filtering the list.
func (b draftBody) requiredFields(submit bool) map[string]string {
	fields := map[string]string{}
	blank := func(value string) bool { return strings.TrimSpace(value) == "" }
	require := func(key, value string) {
		if blank(value) {
			fields[key] = "Campo obbligatorio."
		}
	}
	if blank(b.Reason) {
		fields["reason"] = "Seleziona la causale della spedizione."
	}
	if submit {
		require("openingDate", b.OpeningDate)
		require("kind", b.Kind)
		require("location", b.Location)
		require("packingDate", b.PackingDate)
		require("recipient", b.Recipient)
		require("address", b.Address)
		require("country", b.CountryCode)
		require("phone", b.Phone)
		require("purchaseOrder", b.PurchaseOrder)
		require("salesContract", b.SalesContract)
		require("rda", b.Rda)
		require("incoterms", b.Incoterms)
		require("porto", b.Porto)
		require("currency", b.Currency)
		require("owner", b.Owner)
		require("ownerAttention", b.OwnerAttention)
	}
	for i, l := range b.Lines {
		prefix := "lines." + l.ID + "."
		row := fmt.Sprintf("Merce, riga %d · ", i+1)
		if blank(l.Code) {
			fields[prefix+"code"] = row + "Seleziona il codice materiale."
		}
		if blank(l.MaterialType) {
			fields[prefix+"materialType"] = row + "Seleziona la tipologia materiale."
		}
		if !submit {
			continue
		}
		require(prefix+"description", l.Description)
		require(prefix+"partNumber", l.PartNumber)
		require(prefix+"serialNumber", l.SerialNumber)
		require(prefix+"lot", l.Lot)
		require(prefix+"origin", l.OriginCode)
		require(prefix+"quantity", l.Quantity)
		require(prefix+"unit", l.Unit)
		require(prefix+"unitWeight", l.UnitWeight)
		require(prefix+"unitValue", l.UnitValue)
		require(prefix+"program", l.Program)
		if blank(l.Project) && blank(l.CostCenter) {
			fields[prefix+"project"] = row + "Seleziona una commessa oppure un CdC."
			fields[prefix+"costCenter"] = fields[prefix+"project"]
		}
		for key, value := range map[string]string{"dangerous": l.Dangerous, "xray": l.Xray} {
			if value != "Sì" && value != "No" {
				fields[prefix+key] = row + "Seleziona Sì o No."
			}
		}
		if l.Controlled {
			require(prefix+"exportCode", l.ExportCode)
		}
		if l.Classified {
			require(prefix+"classification", l.Classification)
		}
		if l.Cold {
			require(prefix+"temperature", l.Temperature)
		}
		if l.Lift {
			require(prefix+"liftNotes", l.LiftNotes)
		}
		if l.Asset {
			require(prefix+"capex", l.Capex)
		}
		if l.Dangerous == "Sì" {
			require(prefix+"dangerousWeight", l.DangerousWeight)
		}
		if l.Xray == "No" {
			require(prefix+"xrayNotes", l.XrayNotes)
		}
	}
	return fields
}
