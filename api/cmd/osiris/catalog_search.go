package main

import "strings"

const partySearchFields = `pec,city,code,eori,name,email,name2,phone,street,street2,website,
	category,province,tax_code,vat_number,catalog_date(obsolete_on),other_phone,
	postal_code,country_code,street_number`

// The order matches the former jsonb_each_text projection (key length then bytes).
// Keep the indexed expressions in sync with migration 27. Only fixed SQL fragments
// are used here, including the names in the join definitions.
func catalogSearch(kind, term string, bind bindParam) (sourceFilter, rowFilter string) {
	var fields string
	switch kind {
	case "materials":
		return "", containsSQL(`t.code || ' ' || t.name || coalesce(' ' || t.status,'') || coalesce(' ' || t.source_unit,'')`, term, bind)
	case "licenses", "countries", "units":
		fields = "code,name"
	case "export_notes":
		fields = "code,name,document,template,secondary"
	case "customs_codes":
		fields = "code,name,obsolete::text"
	case "parties":
		fields = partySearchFields
	case "phones":
		fields = "code,name,prefix"
	case "programs", "cost_centers":
		fields = "code,name,closed::text"
	case "projects", "pairs", "addresses":
		return joinedSearch(kind, term, bind)
	case "sites":
		// can_edit is specific to the current user and must stay outside the index.
		fields = "code,name,can_edit::text,short_code"
		word := longestWord(term)
		if !strings.Contains("true", strings.ToLower(word)) && !strings.Contains("false", strings.ToLower(word)) {
			sourceFilter = " AND " + containsSQL("catalog_text(id,name,short_code)", word, bind)
		}
	default:
		fields = "code,name,registry,direction,is_default::text"
	}
	return sourceFilter, containsSQL("catalog_text("+fields+")", term, bind)
}

// A candidate must still match the picker's narrower predicate, including
// phrases across name and name2. Short terms have no usable trigrams.
func pickerPattern(term string) *string {
	word := longestWord(term)
	if len([]rune(word)) < 3 {
		return nil
	}
	pattern := containsPattern(word)
	return &pattern
}

func longestWord(term string) string {
	longest := ""
	for _, word := range strings.Split(term, " ") {
		if len(word) > len(longest) {
			longest = word
		}
	}
	return longest
}

// A word cannot cross the separator between a local field and a linked code.
// Union the matching IDs from the two indexes, then check the complete phrase
// against the original projection. This also handles a renamed parent immediately.
func joinedSearch(kind, term string, bind bindParam) (string, string) {
	var child, parent, foreignKey, id, local, projection string
	switch kind {
	case "projects":
		child, parent, foreignKey, id = "projects", "programs", "program_id", "p.id"
		local = "code,description,coalesce(closed,false)::text"
		projection = "code,name,closed::text,program"
	case "pairs":
		child, parent, foreignKey, id = "project_cig_cup", "projects", "project_id", "c.id"
		local = "cig,cup,id::text"
		projection = "cig,cup,code,project"
	case "addresses":
		child, parent, foreignKey, id = "party_addresses", "parties", "party_id", "a.id"
		local = "city,id,name,name2,phone,street,street2,province,attention,postal_code,country_code,street_number"
		projection = "city,code,name,name2,party,phone,street,street2,province,attention,postal_code,country_code,street_number"
	}
	word := longestWord(term)
	candidates := " WHERE " + id + " IN (SELECT id FROM " + child + " WHERE " + containsSQL("catalog_text("+local+")", word, bind) +
		" UNION SELECT x.id FROM " + child + " x JOIN " + parent + " y ON y.id=x." + foreignKey + " WHERE " + containsSQL("y.code", word, bind) + ")"
	return candidates, containsSQL("catalog_text("+projection+")", term, bind)
}
