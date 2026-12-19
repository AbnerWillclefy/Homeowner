package insight_test

import (
	"strings"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/explain"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/insight"
)

func TestWeekOf(t *testing.T) {
	t.Parallel()
	d := allocation.NewDate
	tests := []struct {
		name         string
		today        allocation.Date
		start, until allocation.Date
	}{
		{"a Monday reads the week that just ended", d(2026, 3, 2), d(2026, 2, 23), d(2026, 3, 1)},
		{"across a month boundary", d(2026, 3, 2), d(2026, 2, 23), d(2026, 3, 1)},
		{"across a year boundary", d(2026, 1, 5), d(2025, 12, 29), d(2026, 1, 4)},
		{"a leap day inside the week", d(2024, 3, 4), d(2024, 2, 26), d(2024, 3, 3)},
		{"a Wednesday still reads the week before", d(2026, 3, 4), d(2026, 2, 23), d(2026, 3, 1)},
		{"a Sunday reads the Sunday before it, not today", d(2026, 3, 8), d(2026, 2, 23), d(2026, 3, 1)},
	}
	for _, tc := range tests {
		start, end := insight.WeekOf(tc.today)
		if start != tc.start || end != tc.until {
			t.Errorf("%s: WeekOf(%v) = %v..%v, want %v..%v", tc.name, tc.today.Time().Format("2006-01-02"),
				start.Time().Format("2006-01-02"), end.Time().Format("2006-01-02"),
				tc.start.Time().Format("2006-01-02"), tc.until.Time().Format("2006-01-02"))
		}
		if start.Weekday() != 1 || end.Weekday() != 0 || end-start != 6 {
			t.Errorf("%s: %v..%v is not Monday to Sunday", tc.name, start, end)
		}
	}
}

func texts(s string) explain.Texts { return explain.Texts{EnUS: s, PtBR: s} }

func TestValidAnswer(t *testing.T) {
	t.Parallel()
	ok := insight.Answer{Summary: texts("You did well."), Recommendation: texts("Try the floors on Tuesday.")}
	with := func(f func(*insight.Answer)) insight.Answer { a := ok; f(&a); return a }
	tests := []struct {
		name string
		a    insight.Answer
		want bool
	}{
		{"a plain answer", ok, true},
		{"summary at exactly 280", with(func(a *insight.Answer) { a.Summary = texts(strings.Repeat("a", 280)) }), true},
		{"summary at 281", with(func(a *insight.Answer) { a.Summary = texts(strings.Repeat("a", 281)) }), false},
		{"summary 281 in one locale only", with(func(a *insight.Answer) { a.Summary.PtBR = strings.Repeat("a", 281) }), false},
		{"multibyte summary counts runes", with(func(a *insight.Answer) { a.Summary = texts(strings.Repeat("ã", 280)) }), true},
		{"recommendation at exactly 200", with(func(a *insight.Answer) { a.Recommendation = texts(strings.Repeat("a", 200)) }), true},
		{"recommendation at 201", with(func(a *insight.Answer) { a.Recommendation = texts(strings.Repeat("a", 201)) }), false},
		{"recommendation 201 in one locale only", with(func(a *insight.Answer) { a.Recommendation.EnUS = strings.Repeat("a", 201) }), false},
		{"a missing locale", with(func(a *insight.Answer) { a.Summary.PtBR = "" }), false},
		{"markup", with(func(a *insight.Answer) { a.Recommendation = texts("Do <b>this</b>") }), false},
		{"a link", with(func(a *insight.Answer) { a.Recommendation = texts("See https://x.example") }), false},
		{"a newline", with(func(a *insight.Answer) { a.Summary = texts("one\ntwo") }), false},
	}
	for _, tc := range tests {
		if got := insight.ValidAnswer(tc.a); got != tc.want {
			t.Errorf("%s: ValidAnswer = %v, want %v", tc.name, got, tc.want)
		}
	}
}
