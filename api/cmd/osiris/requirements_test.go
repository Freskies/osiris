package main

import "testing"

func TestDraftRequirements(t *testing.T) {
	b := draftBody{Reason: "Reso"}
	if fields := b.requiredFields(false); len(fields) != 0 {
		t.Fatal(fields)
	}
	b.Lines = []material{{ID: "one", Code: "  "}, {ID: "two", Code: "B", MaterialType: "T"}}
	if fields := b.requiredFields(false); len(fields) != 2 || fields["lines.one.code"] == "" || fields["lines.one.materialType"] == "" {
		t.Fatal(fields)
	}
}

func TestSignatureRequirements(t *testing.T) {
	b := draftBody{
		Reason: "Reso", OpeningDate: "2026-01-02", Kind: "A", Location: "B", PackingDate: "2026-01-03",
		Recipient: "Test", Address: "Via A", CountryCode: "IT", Phone: "+390612345678", Owner: "Test", OwnerAttention: "Test",
		PurchaseOrder: "A", SalesContract: "B", Rda: "C", Incoterms: "FCA", Porto: "A", Currency: "EUR",
		Lines: []material{{
			ID: "one", Code: "A", Description: "Test", MaterialType: "B", PartNumber: "C", SerialNumber: "D",
			Lot: "E", OriginCode: "IT", Quantity: "1", Unit: "NR", UnitWeight: "1", UnitValue: "1",
			Dangerous: "No", Xray: "Sì", accounting: accounting{Program: "P", Project: "A"},
		}},
	}
	if fields := b.requiredFields(true); len(fields) != 0 {
		t.Fatal(fields)
	}
	l := &b.Lines[0]
	l.Xray = "No"
	if fields := b.requiredFields(false); len(fields) != 0 {
		t.Fatal(fields)
	}
	if fields := b.requiredFields(true); len(fields) != 1 || fields["lines.one.xrayNotes"] == "" {
		t.Fatal(fields)
	}
	l.XrayNotes = "Sensibile ai raggi X"
	l.Project, l.CostCenter = "", "C"
	if fields := b.requiredFields(true); len(fields) != 0 {
		t.Fatal(fields)
	}
	b.Owner, b.Phone = " ", ""
	l.CostCenter, l.Program, l.Dangerous, l.Xray = "", "", "", "invalid"
	fields := b.requiredFields(true)
	for _, key := range []string{"owner", "phone", "lines.one.project", "lines.one.costCenter", "lines.one.program", "lines.one.dangerous", "lines.one.xray"} {
		if fields[key] == "" {
			t.Errorf("missing error for %s", key)
		}
	}
	l.Dangerous, l.Cold = "Sì", true
	fields = b.requiredFields(true)
	if fields["lines.one.dangerousWeight"] == "" || fields["lines.one.temperature"] == "" {
		t.Fatal(fields)
	}
}
