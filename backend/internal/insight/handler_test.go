package insight_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// seed writes an insight row for the Resident behind email. text "" seeds a
// failed attempt (null texts); dismissed seeds dismissed_at.
func seed(t *testing.T, app *apitest.App, email, week, text string, dismissed bool) {
	t.Helper()
	var texts, dis any
	if text != "" {
		texts = text
	}
	if dismissed {
		dis = time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC)
	}
	_, err := app.DB.Exec(context.Background(), `
		INSERT INTO weekly_insights (resident_id, home_id, week_start, summary_en, summary_pt, recommendation_en, recommendation_pt, created_at, dismissed_at)
		SELECT r.id, r.home_id, $2::date, $3::text, $3::text || ' pt', $3::text || ' rec', $3::text || ' rec pt', '2026-03-02T07:00:00Z', $4
		FROM residents r JOIN users u ON u.id = r.user_id WHERE u.email = $1`, email, week, texts, dis)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
}

func dismissedAt(t *testing.T, app *apitest.App, email, week string) (at *time.Time) {
	t.Helper()
	err := app.DB.QueryRow(context.Background(), `
		SELECT w.dismissed_at FROM weekly_insights w JOIN residents r ON r.id = w.resident_id JOIN users u ON u.id = r.user_id
		WHERE u.email = $1 AND w.week_start = $2`, email, week).Scan(&at)
	if err != nil {
		t.Fatalf("read dismissed_at: %v", err)
	}
	return at
}

func current(t *testing.T, c *apitest.Client) (string, any) {
	t.Helper()
	r := c.Get("/home/insights/current")
	if r.Status != http.StatusOK {
		t.Fatalf("GET /home/insights/current = %d %s", r.Status, r.Raw)
	}
	return string(r.Raw), r.Body["weekStart"]
}

func wantNull(t *testing.T, c *apitest.Client) {
	t.Helper()
	if raw, _ := current(t, c); raw != "null\n" {
		t.Errorf("current = %q, want null", raw)
	}
}

func TestCurrent(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name  string
		now   time.Time
		week  string
		text  string
		dis   bool
		start string // the weekStart expected; "" means null
	}{
		{name: "Monday after the job", now: apitest.MondayAt(9), week: "2026-02-23", text: "x", start: "2026-02-23"},
		{name: "Monday before the Allocation time: only the previous insight exists, so null", now: apitest.MondayAt(6), week: "2026-02-16", text: "x"},
		{name: "a failed attempt", now: apitest.MondayAt(9), week: "2026-02-23", text: ""},
		{name: "dismissed", now: apitest.MondayAt(9), week: "2026-02-23", text: "x", dis: true},
		{name: "two weeks ago only", now: apitest.MondayAt(9), week: "2026-02-16", text: "x"},
		{name: "the Sunday of its own week", now: apitest.MondayAt(9).AddDate(0, 0, 6), week: "2026-02-23", text: "x", start: "2026-02-23"},
		{name: "the next Monday leaves it behind", now: apitest.MondayAt(9).AddDate(0, 0, 7), week: "2026-02-23", text: "x"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			app := apitest.Start(t)
			c := apitest.HomeWithResident(t, app, "a@example.com")
			seed(t, app, "a@example.com", tt.week, tt.text, tt.dis)
			app.Clock.Set(tt.now)
			raw, start := current(t, c)
			if tt.start == "" {
				if raw != "null\n" {
					t.Errorf("current = %q, want null", raw)
				}
				return
			}
			if start != tt.start {
				t.Errorf("weekStart = %v, want %s (%s)", start, tt.start, raw)
			}
		})
	}
}

// The Home's zone decides the day: 01:00 UTC on Monday is still Sunday in São Paulo.
func TestCurrentUsesTheHomesZone(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	c := app.SignInAs("a@example.com")
	if r := c.Post("/home", apitest.HomeBody("America/Sao_Paulo", "07:00")); r.Status != http.StatusCreated {
		t.Fatalf("POST /home = %d %s", r.Status, r.Raw)
	}
	seed(t, app, "a@example.com", "2026-02-16", "local", false)
	seed(t, app, "a@example.com", "2026-02-23", "utc", false)
	app.Clock.Set(apitest.MondayAt(1)) // Sunday 22:00 locally, so the week of the 16th; in UTC it would be the 23rd
	if _, start := current(t, c); start != "2026-02-16" {
		t.Errorf("weekStart = %v, want 2026-02-16", start)
	}
}

func TestCurrentShape(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	c := apitest.HomeWithResident(t, app, "a@example.com")
	seed(t, app, "a@example.com", "2026-02-23", "x", false)
	app.Clock.Set(apitest.MondayAt(9))
	r := c.Get("/home/insights/current")
	summary, _ := r.Body["summary"].(map[string]any)
	rec, _ := r.Body["recommendation"].(map[string]any)
	if r.Body["weekEnd"] != "2026-03-01" || summary["en-US"] != "x" || summary["pt-BR"] != "x pt" ||
		rec["en-US"] != "x rec" || rec["pt-BR"] != "x rec pt" || r.Body["dismissed"] != false ||
		r.Body["createdAt"] != "2026-03-02T07:00:00Z" || len(r.Body) != 6 {
		t.Errorf("body = %s", r.Raw)
	}
}

func history(t *testing.T, c *apitest.Client, query string) (weeks []string, next any) {
	t.Helper()
	r := c.Get("/home/insights" + query)
	if r.Status != http.StatusOK {
		t.Fatalf("GET /home/insights%s = %d %s", query, r.Status, r.Raw)
	}
	entries, ok := r.Body["entries"].([]any)
	if !ok {
		t.Fatalf("entries is not an array: %s", r.Raw)
	}
	for _, e := range entries {
		weeks = append(weeks, e.(map[string]any)["weekStart"].(string))
	}
	return weeks, r.Body["next"]
}

func TestHistory(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	c := apitest.HomeWithResident(t, app, "a@example.com")
	seed(t, app, "a@example.com", "2026-02-09", "old", false)
	seed(t, app, "a@example.com", "2026-02-16", "", false) // failed: skipped
	seed(t, app, "a@example.com", "2026-02-23", "dismissed", true)
	weeks, next := history(t, c, "")
	if len(weeks) != 2 || weeks[0] != "2026-02-23" || weeks[1] != "2026-02-09" || next != nil {
		t.Errorf("weeks = %v next = %v, want [2026-02-23 2026-02-09] null", weeks, next)
	}
	r := c.Get("/home/insights")
	if e := r.Body["entries"].([]any)[0].(map[string]any); e["dismissed"] != true {
		t.Errorf("dismissed row = %v", e)
	}
	if weeks, _ := history(t, c, "?before=2026-02-23"); len(weeks) != 1 || weeks[0] != "2026-02-09" {
		t.Errorf("before the 23rd = %v", weeks)
	}
}

func TestHistoryPages(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	c := apitest.HomeWithResident(t, app, "a@example.com")
	first := time.Date(2025, 1, 6, 0, 0, 0, 0, time.UTC) // a Monday
	for i := range 51 {
		seed(t, app, "a@example.com", first.AddDate(0, 0, 7*i).Format(time.DateOnly), "x", false)
	}
	weeks, next := history(t, c, "")
	last := first.AddDate(0, 0, 7*1).Format(time.DateOnly)
	if len(weeks) != 50 || next != last || weeks[49] != last {
		t.Fatalf("page 1: %d entries, next %v, want 50 and %s", len(weeks), next, last)
	}
	weeks, next = history(t, c, "?before="+fmt.Sprint(next))
	if len(weeks) != 1 || weeks[0] != first.Format(time.DateOnly) || next != nil {
		t.Errorf("page 2 = %v next %v", weeks, next)
	}
}

func TestHistoryRejectsABadCursor(t *testing.T) {
	t.Parallel()
	c := apitest.HomeWithResident(t, apitest.Start(t), "a@example.com")
	r := c.Get("/home/insights?before=garbage")
	if r.Status != http.StatusBadRequest || r.Body["error"] != "invalid_cursor" {
		t.Errorf("= %d %s", r.Status, r.Raw)
	}
}

func TestDismiss(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	c := apitest.HomeWithResident(t, app, "a@example.com")
	seed(t, app, "a@example.com", "2026-02-23", "x", false)
	app.Clock.Set(apitest.MondayAt(9))

	if r := c.Post("/home/insights/2026-02-23/dismiss", nil); r.Status != http.StatusNoContent {
		t.Fatalf("dismiss = %d %s", r.Status, r.Raw)
	}
	wantNull(t, c)
	if r := c.Get("/home/insights"); r.Body["entries"].([]any)[0].(map[string]any)["dismissed"] != true {
		t.Errorf("history = %s", r.Raw)
	}
	first := dismissedAt(t, app, "a@example.com", "2026-02-23")
	if first == nil || !first.Equal(apitest.MondayAt(9)) {
		t.Fatalf("dismissed_at = %v, want the clock's time", first)
	}
	app.Clock.Set(apitest.MondayAt(12))
	if r := c.Post("/home/insights/2026-02-23/dismiss", nil); r.Status != http.StatusNoContent {
		t.Fatalf("second dismiss = %d %s", r.Status, r.Raw)
	}
	if again := dismissedAt(t, app, "a@example.com", "2026-02-23"); !again.Equal(*first) {
		t.Errorf("dismissed_at moved from %v to %v", first, again)
	}
}

func TestDismissRefusals(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	c := apitest.HomeWithResident(t, app, "a@example.com")
	seed(t, app, "a@example.com", "2026-02-16", "", false)
	tests := []struct {
		week   string
		status int
		code   string
	}{
		{"2026-02-09", 404, "not_found"}, // unknown week
		{"2026-02-16", 404, "not_found"}, // failed attempt
		{"not-a-date", 400, "invalid_week"},
		{"2026-02-30", 400, "invalid_week"},
	}
	for _, tt := range tests {
		r := c.Post("/home/insights/"+tt.week+"/dismiss", nil)
		if r.Status != tt.status || r.Body["error"] != tt.code {
			t.Errorf("%s = %d %s, want %d %s", tt.week, r.Status, r.Raw, tt.status, tt.code)
		}
	}
	if dismissedAt(t, app, "a@example.com", "2026-02-16") != nil {
		t.Error("a failed row was dismissed")
	}
}

func TestAHousemateNeverSeesAnothersInsight(t *testing.T) {
	t.Parallel()
	app, a, b := apitest.TwoResidents(t)
	seed(t, app, "a@example.com", "2026-02-23", "for A", false)
	app.Clock.Set(apitest.MondayAt(9))

	if _, start := current(t, a); start != "2026-02-23" {
		t.Fatalf("A's current = %v", start)
	}
	wantNull(t, b)
	if weeks, _ := history(t, b, ""); len(weeks) != 0 {
		t.Errorf("B's history = %v", weeks)
	}
	if r := b.Post("/home/insights/2026-02-23/dismiss", nil); r.Status != http.StatusNotFound {
		t.Errorf("B dismiss = %d %s", r.Status, r.Raw)
	}
	if dismissedAt(t, app, "a@example.com", "2026-02-23") != nil {
		t.Error("B dismissed A's row")
	}
}

func TestInsightRoutesNeedAResident(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	noHome := app.SignInAs("nohome@example.com")
	for name, r := range map[string]apitest.Response{
		"current signed out": app.Get("/home/insights/current"), "history signed out": app.Get("/home/insights"),
		"dismiss signed out": app.Post("/home/insights/2026-02-23/dismiss", nil),
	} {
		if r.Status != http.StatusUnauthorized {
			t.Errorf("%s = %d %s, want 401", name, r.Status, r.Raw)
		}
	}
	for name, r := range map[string]apitest.Response{
		"current no home": noHome.Get("/home/insights/current"), "history no home": noHome.Get("/home/insights"),
		"dismiss no home": noHome.Post("/home/insights/2026-02-23/dismiss", nil),
	} {
		if r.Status != http.StatusNotFound || r.Body["error"] != "no home" {
			t.Errorf("%s = %d %s, want 404 no home", name, r.Status, r.Raw)
		}
	}
}
