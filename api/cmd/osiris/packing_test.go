package main

import "testing"

func TestPacking(t *testing.T) {
	d := draftBody{Lines: []material{{ID: "a", Quantity: "0,3"}, {ID: "b", Quantity: "8"}}, Boxes: []parcel{
		{ID: "first", Contents: map[string]string{"a": "0.1", "b": "3"}},
		{ID: "second", Contents: map[string]string{"a": "0,2"}},
	}}
	if err := d.validatePacking(); err != nil {
		t.Fatal(err)
	}
	for _, value := range []string{"0.200000000000001", "0", "-1", "bad"} {
		d.Boxes[1].Contents["a"] = value
		if d.validatePacking() == nil {
			t.Errorf("accepted invalid split %q", value)
		}
	}
	d.Boxes[1].Contents["a"] = ""
	if err := d.validatePacking(); err != nil || len(d.Boxes[1].Contents) != 0 {
		t.Fatal("failed to unassign")
	}
	d.Lines = d.Lines[1:]
	if d.validatePacking() == nil {
		t.Fatal("accepted deleted material")
	}
}

func TestDraftAudit(t *testing.T) {
	original := draftBody{Lines: []material{{ID: "a", Quantity: "3"}}, Boxes: []parcel{{ID: "x"}}}
	original.stamp(draftBody{}, "first")
	next := draftBody{Lines: []material{{ID: "a", Quantity: "3"}}, Boxes: []parcel{{ID: "x", Contents: map[string]string{"a": "2"}}}}
	next.Lines[0].CreatedBy = "forged"
	next.stamp(original, "second")
	if next.Lines[0].CreatedBy != "first" || next.Lines[0].UpdatedBy != "first" || next.Boxes[0].UpdatedBy != "second" || next.Boxes[0].CreatedBy != "first" {
		t.Fatal("incorrect audit trail")
	}
}
