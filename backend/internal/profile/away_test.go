package profile_test

import (
	"net/http"
	"sync"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// The harness clock is 2026-03-04 09:00 UTC and the harness Home is in UTC.

func awayOf(t *testing.T, c *apitest.Client) any {
	t.Helper()
	res := c.Get("/me/profile")
	away, ok := res.Body["away"]
	if !ok {
		t.Fatalf("no away key in %s", res.Raw)
	}
	return away
}

// startRunning stores a period that began on the 2nd, then moves the clock to
// the 4th: the API refuses a start in the past, so a running period is made by
// time passing.
func startRunning(t *testing.T, app *apitest.App, me *apitest.Client, to string) {
	t.Helper()
	apitest.AtDay(app, 2)
	if res := me.Put("/me/away", period("2026-03-02", to)); res.Status != http.StatusNoContent {
		t.Fatalf("PUT = %d %s", res.Status, res.Raw)
	}
	apitest.AtDay(app, 4)
}

func period(from, to string) map[string]any { return map[string]any{"startsOn": from, "endsOn": to} }

func TestAwayPeriodIsCreatedReplacedAndDeleted(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")

	if got := awayOf(t, me); got != nil {
		t.Fatalf("a fresh User away = %v, want null", got)
	}
	if res := me.Put("/me/away", period("2026-03-10", "2026-03-12")); res.Status != http.StatusNoContent {
		t.Fatalf("PUT = %d %s, want 204", res.Status, res.Raw)
	}
	if got := awayOf(t, me); got == nil || got.(map[string]any)["startsOn"] != "2026-03-10" || got.(map[string]any)["endsOn"] != "2026-03-12" {
		t.Fatalf("away = %v", got)
	}
	// A second PUT replaces the upcoming period: one open row.
	if res := me.Put("/me/away", period("2026-03-20", "2026-03-22")); res.Status != http.StatusNoContent {
		t.Fatalf("second PUT = %d %s", res.Status, res.Raw)
	}
	if got := awayOf(t, me).(map[string]any); got["startsOn"] != "2026-03-20" || got["endsOn"] != "2026-03-22" {
		t.Fatalf("away = %v, want the second period", got)
	}
	if n := countRows(t, app, "user_away_periods"); n != 1 {
		t.Fatalf("rows = %d, want 1", n)
	}
	for range 2 { // idempotent
		if res := me.Delete("/me/away"); res.Status != http.StatusNoContent {
			t.Fatalf("DELETE = %d %s, want 204", res.Status, res.Raw)
		}
	}
	if got := awayOf(t, me); got != nil {
		t.Errorf("away after DELETE = %v, want null", got)
	}
	if n := countRows(t, app, "user_away_periods"); n != 0 {
		t.Errorf("rows = %d, want an upcoming period deleted", n)
	}
}

func TestDeletingARunningAwayPeriodEndsItYesterdayAndKeepsTheRow(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")

	startRunning(t, app, me, "2026-03-09")
	if res := me.Delete("/me/away"); res.Status != http.StatusNoContent {
		t.Fatalf("DELETE = %d %s", res.Status, res.Raw)
	}
	if got := awayOf(t, me); got != nil {
		t.Errorf("away = %v, want null", got)
	}
	if n := apitest.Count(t, app, `SELECT count(*) FROM user_away_periods WHERE ends_on = '2026-03-03' AND starts_on = '2026-03-02'`); n != 1 {
		t.Errorf("the running period must stay, ended yesterday (rows matching: %d)", n)
	}

	// One that started today has no past day to keep: it is deleted.
	me.Put("/me/away", period("2026-03-04", "2026-03-09"))
	me.Delete("/me/away")
	if n := apitest.Count(t, app, `SELECT count(*) FROM user_away_periods WHERE starts_on = '2026-03-04'`); n != 0 {
		t.Errorf("a period that started today is still stored (%d)", n)
	}
}

func TestAwayPutRulesAndErrors(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")

	cases := []struct {
		name    string
		running string // the end of a period that began on the 2nd, if any
		body    string
		status  int
		errCode string
	}{
		{"end before start", "", `{"startsOn":"2026-03-10","endsOn":"2026-03-09"}`, 409, "away_end_before_start"},
		{"start in the past", "", `{"startsOn":"2026-03-03","endsOn":"2026-03-09"}`, 409, "away_start_in_past"},
		{"start today", "", `{"startsOn":"2026-03-04","endsOn":"2026-03-04"}`, 204, ""},
		{"a one-day period", "", `{"startsOn":"2026-03-10","endsOn":"2026-03-10"}`, 204, ""},
		{"the same start edits the end of a running period", "2026-03-06", `{"startsOn":"2026-03-02","endsOn":"2026-03-08"}`, 204, ""},
		{"a later start replaces a running period and keeps its days", "2026-03-06", `{"startsOn":"2026-03-10","endsOn":"2026-03-12"}`, 204, ""},
		{"another past start on a running period", "2026-03-06", `{"startsOn":"2026-03-03","endsOn":"2026-03-08"}`, 409, "away_start_in_past"},
		{"malformed date", "", `{"startsOn":"10/03/2026","endsOn":"2026-03-12"}`, 400, ""},
		{"missing end", "", `{"startsOn":"2026-03-10"}`, 400, ""},
		{"unknown key", "", `{"startsOn":"2026-03-10","endsOn":"2026-03-12","x":1}`, 400, ""},
		{"not an object", "", `[]`, 400, ""},
	}
	if len(cases) == 0 {
		t.Fatal("no cases")
	}
	for _, c := range cases {
		me.Delete("/me/away")
		if _, err := app.DB.Exec(t.Context(), `DELETE FROM user_away_periods`); err != nil {
			t.Fatal(err)
		}
		if c.running != "" {
			startRunning(t, app, me, c.running)
		}
		res := me.SendRaw(http.MethodPut, "/me/away", []byte(c.body))
		if res.Status != c.status {
			t.Errorf("%s: %d %s, want %d", c.name, res.Status, res.Raw, c.status)
		}
		if c.errCode != "" && res.Body["error"] != c.errCode {
			t.Errorf("%s: error = %v, want %s", c.name, res.Body["error"], c.errCode)
		}
	}
}

func TestAwayNeedsAHome(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := app.SignInAs("a@example.com")

	if res := me.Put("/me/away", period("2026-03-10", "2026-03-12")); res.Status != http.StatusNotFound {
		t.Errorf("PUT with no Home = %d, want 404", res.Status)
	}
	if res := me.Delete("/me/away"); res.Status != http.StatusNotFound {
		t.Errorf("DELETE with no Home = %d, want 404", res.Status)
	}
	if got := awayOf(t, me); got != nil {
		t.Errorf("away = %v, want null", got)
	}
}

func TestTwoConcurrentAwayPutsLeaveOneOpenPeriod(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")

	var wg sync.WaitGroup
	for _, from := range []string{"2026-03-10", "2026-03-20", "2026-03-15", "2026-03-25"} {
		wg.Add(1)
		go func() { defer wg.Done(); me.Put("/me/away", period(from, "2026-03-30")) }()
	}
	wg.Wait()
	if n := apitest.Count(t, app, `SELECT count(*) FROM user_away_periods WHERE ends_on >= '2026-03-04'`); n != 1 {
		t.Errorf("open periods = %d, want 1", n)
	}
}

func TestANewStartEndsARunningPeriodYesterdayInsteadOfOverwritingIt(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")

	startRunning(t, app, me, "2026-03-06")
	if res := me.Put("/me/away", period("2026-03-10", "2026-03-12")); res.Status != http.StatusNoContent {
		t.Fatalf("PUT = %d %s", res.Status, res.Raw)
	}
	if n := apitest.Count(t, app, `SELECT count(*) FROM user_away_periods`); n != 2 {
		t.Errorf("rows = %d, want the running period kept as history plus the new one", n)
	}
	if n := apitest.Count(t, app, `SELECT count(*) FROM user_away_periods WHERE starts_on = '2026-03-02' AND ends_on = '2026-03-03'`); n != 1 {
		t.Errorf("the running period must end yesterday (the 3rd), so the 2nd and 3rd stay away")
	}
}
