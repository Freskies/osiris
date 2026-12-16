package main

import (
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"reflect"
	"strings"
	"time"
)

func amount(value string) *big.Rat {
	if len(value) > 128 || !decimal.MatchString(value) {
		return nil
	}
	n, ok := new(big.Rat).SetString(strings.Replace(value, ",", ".", 1))
	if !ok {
		return nil
	}
	return n
}

type invalidField struct{ path, message string }

func (f *invalidField) Error() string { return f.message }

type measurement struct{ key, label, value string }

func (b parcel) label(index int) string {
	if name := strings.TrimSpace(b.BoxId); name != "" {
		return name
	}
	return fmt.Sprintf("Collo %d", index+1)
}

func (d *draftBody) changesMem(previous draftBody) bool {
	before := make(map[string]string, len(previous.Boxes))
	for _, box := range previous.Boxes {
		before[box.ID] = box.Mem
	}
	for _, box := range d.Boxes {
		if box.Mem != before[box.ID] {
			return true
		}
	}
	return false
}

func (d *draftBody) validatePacking() error {
	return d.checkPacking(false)
}

func (d *draftBody) checkPacking(consolidate bool) error {
	if consolidate && (len(d.Lines) == 0 || len(d.Boxes) == 0) {
		return errors.New("Per consolidare servono merce e colli.")
	}
	weights := map[string]*big.Rat{}
	remaining := map[string]*big.Rat{}
	for i, l := range d.Lines {
		for _, m := range []measurement{{"quantity", "Quantità", l.Quantity}, {"unitWeight", "Peso netto unitario", l.UnitWeight}, {"unitValue", "Valore unitario", l.UnitValue}, {"dangerousWeight", "Peso netto pericoloso", l.DangerousWeight}} {
			if m.value != "" && amount(m.value) == nil {
				return &invalidField{"lines." + l.ID + "." + m.key, fmt.Sprintf("Merce, riga %d · %s: inserisci un numero, ad esempio 2,5.", i+1, m.label)}
			}
		}
		weights[l.ID] = amount(l.UnitWeight)
		if weight := weights[l.ID]; weight != nil && weight.Sign() < 0 {
			return &invalidField{"lines." + l.ID + ".unitWeight", "Il peso unitario non può essere negativo."}
		}
		remaining[l.ID] = amount(l.Quantity)
		if consolidate && (remaining[l.ID] == nil || remaining[l.ID].Sign() <= 0) {
			return &invalidField{"lines." + l.ID + ".quantity", "Per consolidare serve una quantità positiva."}
		}
	}
	seen := map[string]bool{}
	for i := range d.Boxes {
		b := &d.Boxes[i]
		if consolidate && strings.TrimSpace(b.Mem) == "" {
			return &invalidField{"boxes." + b.ID + ".mem", b.label(i) + " · Inserisci il bollino MEM."}
		}
		if b.Contents == nil {
			b.Contents = map[string]string{}
		}
		if b.ID == "" {
			b.ID = rand.Text()
		}
		if !lineID.MatchString(b.ID) || seen[b.ID] {
			return errors.New("Identificativo collo non valido.")
		}
		seen[b.ID] = true
	}
	for i := range d.Boxes {
		b := &d.Boxes[i]
		if b.ParentID == "" {
			continue
		}
		path := "boxes." + b.ID + ".parentId"
		if !lineID.MatchString(b.ParentID) || !seen[b.ParentID] {
			return &invalidField{path, fmt.Sprintf("%s: il contenitore selezionato non esiste più.", b.label(i))}
		}
		if b.ParentID == b.ID {
			return &invalidField{path, fmt.Sprintf("%s: un collo non può contenere se stesso.", b.label(i))}
		}
	}
	children := map[string][]int{}
	parents := map[string]string{}
	for i, b := range d.Boxes {
		if b.ParentID != "" {
			children[b.ParentID] = append(children[b.ParentID], i)
		}
		parents[b.ID] = b.ParentID
	}
	for i := range d.Boxes {
		b := &d.Boxes[i]
		ancestors := map[string]bool{}
		for id := b.ID; id != ""; id = parents[id] {
			if ancestors[id] {
				return &invalidField{"boxes." + b.ID + ".parentId", fmt.Sprintf("%s: l'annidamento non può creare un ciclo.", b.label(i))}
			}
			ancestors[id] = true
		}
	}
	for i := range d.Boxes {
		b := &d.Boxes[i]
		for _, m := range []measurement{{"net", "Peso netto", b.Net}, {"gross", "Peso lordo", b.Gross}, {"tare", "Tara", b.Tare}} {
			if m.value != "" && amount(m.value) == nil {
				return &invalidField{"boxes." + b.ID + "." + m.key, fmt.Sprintf("%s · %s: inserisci un numero, ad esempio 2,5.", b.label(i), m.label)}
			}
		}
		known := true
		computed := new(big.Rat)
		for id, value := range b.Contents {
			if value == "" {
				delete(b.Contents, id)
				continue
			}
			q := amount(value)
			available := remaining[id]
			path := "boxes." + b.ID + ".contents." + id
			if _, exists := remaining[id]; !exists {
				return fmt.Errorf("%s: il materiale associato non esiste più", b.label(i))
			}
			if q == nil || q.Sign() <= 0 {
				return &invalidField{path, fmt.Sprintf("%s: inserisci una quantità positiva o svuota il campo.", b.label(i))}
			}
			if available == nil {
				return &invalidField{"lines." + id + ".quantity", fmt.Sprintf("%s · Manca la quantità del materiale assegnato.", b.label(i))}
			}
			if available.Cmp(q) < 0 {
				return &invalidField{path, fmt.Sprintf("%s: la quantità supera il residuo disponibile per questo materiale.", b.label(i))}
			}
			available.Sub(available, q)
			if weight := weights[id]; weight != nil {
				computed.Add(computed, new(big.Rat).Mul(q, weight))
			} else {
				known = false
			}
		}
		path := "boxes." + b.ID + "."
		net, gross, tare := amount(b.Net), amount(b.Gross), amount(b.Tare)
		if nested := children[b.ID]; len(nested) > 0 {
			sum := new(big.Rat)
			for _, child := range nested {
				value := amount(d.Boxes[child].Gross)
				if value == nil {
					sum = nil
					break
				}
				sum.Add(sum, value)
			}
			if net != nil && (sum == nil || net.Cmp(sum) != 0) {
				return &invalidField{path + "net", fmt.Sprintf("%s · Il netto deve corrispondere alla somma dei lordi dei colli interni.", b.label(i))}
			}
			net = sum
			if sum != nil && b.Net == "" {
				precision, _ := sum.FloatPrec()
				b.Net = strings.Replace(sum.FloatString(precision), ".", ",", 1)
			}
		} else if known && len(b.Contents) > 0 {
			if net != nil && net.Cmp(computed) != 0 {
				return &invalidField{path + "net", fmt.Sprintf("%s · Il netto non corrisponde alla merce.", b.label(i))}
			}
			net = computed
		}
		if net != nil && net.Sign() < 0 {
			return &invalidField{path + "net", "Il peso netto non può essere negativo."}
		}
		if gross != nil && (gross.Sign() < 0 || net != nil && gross.Cmp(net) < 0) {
			return &invalidField{path + "gross", fmt.Sprintf("%s · Il lordo non può essere negativo o inferiore al netto.", b.label(i))}
		}
		if tare != nil && tare.Sign() < 0 {
			return &invalidField{path + "tare", "La tara non può essere negativa."}
		}
		if gross != nil && tare != nil && (gross.Cmp(tare) < 0 || net != nil && new(big.Rat).Add(net, tare).Cmp(gross) != 0) {
			return &invalidField{path + "gross", fmt.Sprintf("%s · Verifica lordo, netto e tara.", b.label(i))}
		}
	}
	if consolidate {
		for i, line := range d.Lines {
			if remaining[line.ID].Sign() != 0 {
				return &invalidField{"lines." + line.ID + ".quantity", fmt.Sprintf("Assegna ai colli tutta la quantità della riga %d.", i+1)}
			}
		}
	}
	return checkDimensions(d.Boxes)
}

// Always reconstruct audit data from the locked previous version.
func (d *draftBody) stamp(previous draftBody, username string) {
	now := time.Now().UTC().Format(time.RFC3339Nano)
	fresh := change{CreatedAt: now, CreatedBy: username, UpdatedAt: now, UpdatedBy: username}
	lines := map[string]material{}
	for _, line := range previous.Lines {
		lines[line.ID] = line
	}
	for i := range d.Lines {
		l := &d.Lines[i]
		l.change = fresh
		if old, ok := lines[l.ID]; ok {
			l.change = old.change
			if *l != old {
				l.UpdatedAt = now
				l.UpdatedBy = username
			}
		}
	}
	boxes := map[string]parcel{}
	for _, box := range previous.Boxes {
		boxes[box.ID] = box
	}
	for i := range d.Boxes {
		b := &d.Boxes[i]
		b.change = fresh
		if old, ok := boxes[b.ID]; ok {
			b.change = old.change
			if !reflect.DeepEqual(*b, old) {
				b.UpdatedAt = now
				b.UpdatedBy = username
			}
		}
	}
}
