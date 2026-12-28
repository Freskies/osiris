package main

import (
	"bytes"
	"encoding/json"
	"net/url"
	"strings"
)

// A nil filter means all values. An empty array selects none.
// A rule selects every match, including values outside the loaded options.
type textSelection struct {
	Values   []string
	Contains string
	Exclude  []string
	Include  []string
}

func (s *textSelection) UnmarshalJSON(data []byte) error {
	if data[0] == '[' {
		return json.Unmarshal(data, &s.Values)
	}
	var rule struct {
		Contains         string
		Exclude, Include []string
	}
	d := json.NewDecoder(bytes.NewReader(data))
	d.DisallowUnknownFields()
	if err := d.Decode(&rule); err != nil {
		return err
	}
	s.Contains, s.Exclude, s.Include = rule.Contains, rule.Exclude, rule.Include
	return nil
}

type bindParam func(any) string

func (s textSelection) condition(column string, bind bindParam) string {
	if s.Values != nil {
		return column + " = ANY(" + bind(s.Values) + "::text[])"
	}
	match := column + " IS NOT NULL"
	if s.Contains != "" {
		match = containsSQL(column, s.Contains, bind)
	}
	if len(s.Exclude) > 0 {
		match += " AND " + column + " <> ALL(" + bind(s.Exclude) + "::text[])"
	}
	if len(s.Include) > 0 {
		match += " OR " + column + " = ANY(" + bind(s.Include) + "::text[])"
	}
	return "(" + match + ")"
}

func containsPattern(term string) string {
	escaped := strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(term)
	return "%" + escaped + "%"
}

func containsSQL(column, term string, bind bindParam) string {
	return "lower(" + column + ") LIKE lower(" + bind(containsPattern(term)) + "::text) ESCAPE chr(92)"
}

// Keep the old unbounded response for clients that do not request paging.
func listOptions(from, column string, q url.Values, bind bindParam) string {
	where := " WHERE true"
	if term := q.Get("optionQuery"); term != "" {
		where += " AND " + containsSQL(column, term, bind)
	}
	if q.Has("optionAfter") {
		where += " AND " + column + ">" + bind(q.Get("optionAfter")) + "::text"
	}
	values := "SELECT DISTINCT " + column + " AS v FROM " + from + where + " ORDER BY v"
	if q.Get("optionLimit") != "100" {
		return " SELECT jsonb_build_object('options',coalesce(jsonb_agg(v ORDER BY v),'[]')) FROM (" + values + ") opts"
	}
	return ", opts AS (" + values + ` LIMIT 101)
	SELECT jsonb_build_object('options',coalesce((SELECT jsonb_agg(v ORDER BY v) FROM
	(SELECT v FROM opts ORDER BY v LIMIT 100) visible),'[]'),
	'hasMore',EXISTS(SELECT 1 FROM opts OFFSET 100))`
}
