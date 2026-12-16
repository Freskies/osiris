package main

import (
	"encoding/json"
	"testing"
)

func TestPackingInvalidField(t *testing.T) {
	d := draftBody{Lines: []material{{ID: "a", Quantity: "1"}}, Boxes: []parcel{{ID: "first", Tare: "bad"}}}
	issue, ok := d.validatePacking().(*invalidField)
	if !ok || issue.path != "boxes.first.tare" {
		t.Fatalf("invalid field = %#v", issue)
	}
}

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

func TestPackingHierarchy(t *testing.T) {
	valid := draftBody{Boxes: []parcel{
		{ID: "outer"},
		{ID: "inner", ParentID: "outer"},
		{ID: "leaf", ParentID: "inner"},
	}}
	for i := range valid.Boxes {
		b := &valid.Boxes[i]
		b.Length, b.Width, b.Height = "3", "3", "3"
	}
	if err := valid.validatePacking(); err != nil {
		t.Fatal(err)
	}
	for _, boxes := range [][]parcel{
		{{ID: "child", ParentID: "missing"}},
		{{ID: "self", ParentID: "self"}},
		{{ID: "first", ParentID: "second"}, {ID: "second", ParentID: "first"}},
	} {
		d := draftBody{Boxes: boxes}
		if err := d.validatePacking(); err == nil {
			t.Fatalf("accepted invalid hierarchy %#v", boxes)
		}
	}
}

func TestParcelParentIDJSON(t *testing.T) {
	d := draftBody{Boxes: []parcel{{ID: "outer"}, {ID: "inner", ParentID: "outer"}}}
	encoded, err := json.Marshal(d)
	if err != nil {
		t.Fatal(err)
	}
	var restored draftBody
	if err := json.Unmarshal(encoded, &restored); err != nil {
		t.Fatal(err)
	}
	if restored.Boxes[1].ParentID != "outer" || restored.Boxes[0].ParentID != "" {
		t.Fatalf("parent IDs were not preserved: %#v", restored.Boxes)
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

func TestPackingWeights(t *testing.T) {
	d := draftBody{Lines: []material{{ID: "a", Quantity: "3", UnitWeight: "200"}}}
	for _, b := range []parcel{{Gross: "30", Net: "600", Tare: "-570"}, {Gross: "30"}, {Net: "30", Gross: "30"}, {Tare: "-1"}, {Gross: "601", Tare: "2"}} {
		b.ID = "box"
		b.Contents = map[string]string{"a": "3"}
		d.Boxes = []parcel{b}
		if d.validatePacking() == nil {
			t.Errorf("accepted %+v", b)
		}
	}
	d.Boxes[0].Gross = "602"
	if err := d.validatePacking(); err != nil {
		t.Fatal(err)
	}
}

func TestPackingFit(t *testing.T) {
	d := draftBody{Boxes: []parcel{
		{ID: "outer", Length: "6", Width: "4", Height: "1"},
		{ID: "a", ParentID: "outer", Length: "4", Width: "2", Height: "1"},
		{ID: "b", ParentID: "outer", Length: "4", Width: "2", Height: "1"},
		{ID: "c", ParentID: "outer", Length: "4", Width: "2", Height: "1"},
	}}
	if err := d.validatePacking(); err != nil {
		t.Fatal(err)
	}
	// Two horizontal boxes plus a rotated third, with no uniform grid.
	d.Boxes[0].Length = "5"
	d.Boxes[1].Length = "3"
	d.Boxes[2].Length = "3"
	if err := d.validatePacking(); err != nil {
		t.Fatal(err)
	}
	d.Boxes[3].Height = ""
	if d.validatePacking() == nil {
		t.Fatal("missing dimension")
	}
	d.Boxes = d.Boxes[:3]
	// Both fit individually, and their volumes sum to less than the container.
	d.Boxes[1].Width = "2,1"
	d.Boxes[2].Width = "2.1"
	d.Boxes[0].Length = "4.1"
	d.Boxes[0].Width = "4.1"
	d.Boxes[1].Length = "3.9"
	d.Boxes[2].Length = "3.9"
	if d.validatePacking() == nil {
		t.Fatal("overlap")
	}
	d.Boxes[0].Width = "4,2"
	if err := d.validatePacking(); err != nil {
		t.Fatal(err)
	}
}

func TestContainerWeights(t *testing.T) {
	d := draftBody{Boxes: []parcel{
		{ID: "outer", Length: "6", Width: "4", Height: "2"},
		{ID: "inner", ParentID: "outer", Length: "3", Width: "4", Height: "2", Gross: "3,1", Tare: "1"},
		{ID: "leaf", ParentID: "inner", Length: "2", Width: "2", Height: "1", Gross: "2,1"},
		{ID: "other", ParentID: "outer", Length: "3", Width: "4", Height: "2", Gross: "1.2"},
	}}
	if err := d.validatePacking(); err != nil || d.Boxes[0].Net != "4,3" || d.Boxes[1].Net != "2,1" {
		t.Fatal(d.Boxes, err)
	}
	d.Boxes[0].Net = "4"
	if d.validatePacking() == nil {
		t.Fatal("accepted incorrect net")
	}
	d.Boxes[3].Gross = ""
	if d.validatePacking() == nil {
		t.Fatal("accepted net with missing child gross")
	}
	d.Boxes[0].Net = ""
	if err := d.validatePacking(); err != nil || d.Boxes[0].Net != "" {
		t.Fatal("expected unknown net", err)
	}
}
