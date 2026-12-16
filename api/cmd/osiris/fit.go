package main

import (
	"fmt"
	"math/big"
	"slices"
)

type size3 [3]*big.Rat

func (s size3) volume() *big.Rat {
	return new(big.Rat).Mul(new(big.Rat).Mul(s[0], s[1]), s[2])
}

func checkDimensions(boxes []parcel) error {
	seen := map[string]bool{}
	children := map[string][]int{}
	for i, b := range boxes {
		if b.ID == "" || seen[b.ID] {
			return fmt.Errorf("%s · Identificativo non valido", b.label(i))
		}
		seen[b.ID] = true
		if b.ParentID != "" {
			children[b.ParentID] = append(children[b.ParentID], i)
		}
	}
	sizes := make([]size3, len(boxes))
	for i, b := range boxes {
		if b.ParentID != "" && !seen[b.ParentID] {
			return fmt.Errorf("%s · Contenitore non trovato", b.label(i))
		}
		nested := b.ParentID != "" || len(children[b.ID]) > 0
		for axis, m := range []measurement{{"length", "Lunghezza", b.Length}, {"width", "Larghezza", b.Width}, {"height", "Altezza", b.Height}} {
			if m.value == "" && !nested {
				continue
			}
			v := amount(m.value)
			if v == nil || v.Sign() <= 0 {
				return &invalidField{"boxes." + b.ID + "." + m.key, fmt.Sprintf("%s · %s mancante o non positiva.", b.label(i), m.label)}
			}
			sizes[i][axis] = v
		}
	}
	search := fitSearch{remaining: 100000}
	for i, b := range boxes {
		group := children[b.ID]
		if len(group) == 0 {
			continue
		}
		search.container = sizes[i]
		search.options = nil
		search.limited = false
		path := "boxes." + b.ID + ".length"
		noSpace := &invalidField{path, fmt.Sprintf("%s · Gli imballi non entrano insieme, anche ruotandoli.", b.label(i))}
		free := sizes[i].volume()
		for _, j := range group {
			free.Sub(free, sizes[j].volume())
			choices := orientations(sizes[j], sizes[i])
			if len(choices) == 0 || free.Sign() < 0 {
				return noSpace
			}
			search.options = append(search.options, choices)
		}
		if search.fitsGrid() {
			continue
		}
		slices.SortStableFunc(search.options, func(a, b []size3) int { return len(a) - len(b) })
		search.placed = make([]cuboid, len(group))
		if !search.place(0, 0) {
			if search.limited {
				return &invalidField{path, fmt.Sprintf("%s · Verifica troppo complessa. Suddividi gli imballi.", b.label(i))}
			}
			return noSpace
		}
	}
	return nil
}

func orientations(s, limit size3) []size3 {
	var result []size3
	for _, p := range [][3]int{{0, 1, 2}, {0, 2, 1}, {1, 0, 2}, {1, 2, 0}, {2, 0, 1}, {2, 1, 0}} {
		r := size3{s[p[0]], s[p[1]], s[p[2]]}
		if r[0].Cmp(limit[0]) > 0 || r[1].Cmp(limit[1]) > 0 || r[2].Cmp(limit[2]) > 0 {
			continue
		}
		if !slices.ContainsFunc(result, func(t size3) bool {
			return r[0].Cmp(t[0]) == 0 && r[1].Cmp(t[1]) == 0 && r[2].Cmp(t[2]) == 0
		}) {
			result = append(result, r)
		}
	}
	return result
}

type cuboid struct{ start, end size3 }
type fitSearch struct {
	container size3
	options   [][]size3
	placed    []cuboid
	remaining int
	limited   bool
}

// A regular grid of equal cells is a quick positive proof for large batches.
// If it fails, mixed orientations and irregular arrangements are still possible.
func (s *fitSearch) fitsGrid() bool {
	for _, cell := range s.options[0] {
		capacity := big.NewInt(1)
		for axis, side := range cell {
			ratio := new(big.Rat).Quo(s.container[axis], side)
			capacity.Mul(capacity, new(big.Int).Quo(ratio.Num(), ratio.Denom()))
		}
		if capacity.Cmp(big.NewInt(int64(len(s.options)))) < 0 {
			continue
		}
		fits := true
		for _, choices := range s.options {
			if !slices.ContainsFunc(choices, func(r size3) bool {
				return r[0].Cmp(cell[0]) <= 0 && r[1].Cmp(cell[1]) <= 0 && r[2].Cmp(cell[2]) <= 0
			}) {
				fits = false
				break
			}
		}
		if fits {
			return true
		}
	}
	return false
}

// Every collision must be resolved along at least one axis in one of two
// directions. Move just to the touching face, allowing earlier boxes to
// move too. Undo on backtracking. Bound work while a draft is locked.
func (s *fitSearch) place(n, depth int) bool {
	if depth > 1024 || s.remaining <= 0 {
		s.limited = true
		return false
	}
	s.remaining--
	for i := n - 1; i >= 1; i-- {
		for j := 0; j < i; j++ {
			s.remaining--
			if s.remaining < 0 {
				s.limited = true
				return false
			}
			a, b := s.placed[i], s.placed[j]
			overlap := true
			for axis := range 3 {
				if a.start[axis].Cmp(b.end[axis]) >= 0 || b.start[axis].Cmp(a.end[axis]) >= 0 {
					overlap = false
					break
				}
			}
			if !overlap {
				continue
			}
			for axis := range 3 {
				for _, k := range []int{i, j} {
					old := s.placed[k]
					start := s.placed[i+j-k].end[axis]
					width := new(big.Rat).Sub(old.end[axis], old.start[axis])
					end := width.Add(width, start)
					if end.Cmp(s.container[axis]) > 0 {
						continue
					}
					s.placed[k].start[axis], s.placed[k].end[axis] = start, end
					if s.place(n, depth+1) {
						return true
					}
					s.placed[k] = old
					if s.remaining <= 0 {
						return false
					}
				}
			}
			return false
		}
	}
	if n == len(s.options) {
		return true
	}
	for _, choice := range s.options[n] {
		s.placed[n] = cuboid{size3{new(big.Rat), new(big.Rat), new(big.Rat)}, choice}
		if s.place(n+1, depth+1) {
			return true
		}
		if s.remaining <= 0 {
			return false
		}
	}
	return false
}
