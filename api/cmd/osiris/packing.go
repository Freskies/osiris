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

func (d *draftBody) validatePacking() error {
	remaining := map[string]*big.Rat{}
	for i, l := range d.Lines {
		for _, m := range []measurement{{"quantity", "Quantità", l.Quantity}, {"unitWeight", "Peso netto unitario", l.UnitWeight}, {"unitValue", "Valore unitario", l.UnitValue}, {"dangerousWeight", "Peso netto pericoloso", l.DangerousWeight}} {
			if m.value != "" && amount(m.value) == nil {
				return &invalidField{"lines." + l.ID + "." + m.key, fmt.Sprintf("Merce, riga %d · %s: inserisci un numero, ad esempio 2,5.", i+1, m.label)}
			}
		}
		remaining[l.ID] = amount(l.Quantity)
	}
	seen := map[string]bool{}
	for i := range d.Boxes {
		b := &d.Boxes[i]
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
		for _, m := range []measurement{{"length", "Lunghezza", b.Length}, {"width", "Larghezza", b.Width}, {"height", "Altezza", b.Height}, {"net", "Peso netto", b.Net}, {"gross", "Peso lordo", b.Gross}, {"tare", "Tara", b.Tare}} {
			if m.value != "" && amount(m.value) == nil {
				return &invalidField{"boxes." + b.ID + "." + m.key, fmt.Sprintf("Collo %d · %s: inserisci un numero, ad esempio 2,5.", i+1, m.label)}
			}
		}
		for id, value := range b.Contents {
			if value == "" {
				delete(b.Contents, id)
				continue
			}
			q := amount(value)
			available := remaining[id]
			path := "boxes." + b.ID + ".contents." + id
			if _, exists := remaining[id]; !exists {
				return fmt.Errorf("Collo %d: il materiale associato non esiste più.", i+1)
			}
			if q == nil || q.Sign() <= 0 {
				return &invalidField{path, fmt.Sprintf("Collo %d: inserisci una quantità positiva o svuota il campo.", i+1)}
			}
			if available == nil {
				return &invalidField{"lines." + id + ".quantity", fmt.Sprintf("Manca la quantità del materiale assegnato al collo %d.", i+1)}
			}
			if available.Cmp(q) < 0 {
				return &invalidField{path, fmt.Sprintf("Collo %d: la quantità supera il residuo disponibile per questo materiale.", i+1)}
			}
			available.Sub(available, q)
		}
	}
	return nil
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
