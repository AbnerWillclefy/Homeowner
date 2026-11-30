package residents_test

import (
	"context"
	"encoding/base64"
	"net/http"
	"net/url"
	"reflect"
	"sort"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// GET /home/completions: the Home's history, newest first, in keyset pages.

func history(c *apitest.Client, query string) apitest.Response {
	return c.Get("/home/completions" + query)
}

func historyOK(t *testing.T, c *apitest.Client, query string) apitest.Response {
	t.Helper()
	res := history(c, query)
	if res.Status != http.StatusOK {
		t.Fatalf("GET /home/completions%s = %d %s, want 200", query, res.Status, res.Raw)
	}
	return res
}

func entriesOf(t *testing.T, res apitest.Response) []map[string]any {
	t.Helper()
	return apitest.TaskList(t, res.Body["entries"])
}

func idsOf(entries []map[string]any) []string {
	ids := []string{}
	for _, e := range entries {
		ids = append(ids, e["id"].(string))
	}
	return ids
}

func sqlOne(t *testing.T, app *apitest.App, q string, args ...any) string {
	t.Helper()
	var s string
	if err := app.DB.QueryRow(context.Background(), q, args...).Scan(&s); err != nil {
		t.Fatal(err)
	}
	return s
}

func homeOfUser(t *testing.T, app *apitest.App, email string) string {
	return sqlOne(t, app, `SELECT r.home_id::text FROM residents r JOIN users u ON u.id = r.user_id WHERE u.email = $1`, email)
}

func residentOfUser(t *testing.T, app *apitest.App, email string) string {
	return sqlOne(t, app, `SELECT r.id::text FROM residents r JOIN users u ON u.id = r.user_id WHERE u.email = $1`, email)
}

func seedChore(t *testing.T, app *apitest.App, home, name, category string, people int) string {
	return sqlOne(t, app, `
		INSERT INTO chores (home_id, name, category, base_effort, importance, people, builds_up, created_at, updated_at)
		VALUES ($1, $2, $3, 2, 'normal', $4, false, now(), now()) RETURNING id::text`, home, name, category, people)
}

// seedDone writes a done Task and its Completion at the given instant and
// local date, naming the given Residents, and returns the Completion id.
func seedDone(t *testing.T, app *apitest.App, home, chore string, at time.Time, on string, residents ...string) string {
	t.Helper()
	task := sqlOne(t, app, `
		INSERT INTO tasks (chore_id, status, window_start, window_end, current_effort, created_at, closed_on)
		VALUES ($1, 'done', $2::date, $2::date, 2, now(), $2::date) RETURNING id::text`, chore, on)
	id := sqlOne(t, app, `
		INSERT INTO completions (task_id, completed_at, completed_on, home_id) VALUES ($1, $2, $3::date, $4) RETURNING id::text`,
		task, at, on, home)
	for _, r := range residents {
		if _, err := app.DB.Exec(context.Background(), `INSERT INTO completion_residents (completion_id, resident_id) VALUES ($1, $2)`, id, r); err != nil {
			t.Fatal(err)
		}
	}
	return id
}

func TestHistoryNeedsATokenAndAHome(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	apitest.ExpectStatus(t, app.Do(http.MethodGet, "/home/completions", nil), http.StatusUnauthorized)
	apitest.ExpectStatus(t, history(app.SignInAs("a@example.com"), ""), http.StatusNotFound)
}

func TestHistoryPagesBy50NewestFirstWithNoGapAndNoDuplicate(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	app.Clock.Set(apitest.MondayAt(12))
	a := apitest.HomeWithResident(t, app, "a@example.com")
	home, me := homeOfUser(t, app, "a@example.com"), residentOfUser(t, app, "a@example.com")
	chore := seedChore(t, app, home, "Sweep", "cleaning", 1)
	base := apitest.MondayAt(8)
	want := []string{}
	for i := 0; i < 51; i++ {
		at := base.Add(-time.Duration(i) * time.Minute)
		if i == 49 || i == 50 { // two rows with the same time across the page boundary
			at = base.Add(-49 * time.Minute)
		}
		want = append(want, seedDone(t, app, home, chore, at, "2026-03-02", me))
	}

	p1 := historyOK(t, a, "")
	e1 := entriesOf(t, p1)
	if len(e1) != 50 || p1.Body["next"] == nil {
		t.Fatalf("page 1 has %d entries, next %v; want 50 and a cursor", len(e1), p1.Body["next"])
	}
	p2 := historyOK(t, a, "?before="+url.QueryEscape(p1.Body["next"].(string)))
	e2 := entriesOf(t, p2)
	if len(e2) != 1 || p2.Body["next"] != nil {
		t.Fatalf("page 2 has %d entries, next %v; want 1 and null", len(e2), p2.Body["next"])
	}
	got := append(idsOf(e1), idsOf(e2)...)
	seen := map[string]bool{}
	for _, id := range got {
		if seen[id] {
			t.Fatalf("duplicate %s across pages", id)
		}
		seen[id] = true
	}
	sort.Strings(got)
	sort.Strings(want)
	if !reflect.DeepEqual(got, want) {
		t.Errorf("the union of both pages is not the 51 Completions")
	}
	times := []string{}
	for _, e := range append(e1, e2...) {
		times = append(times, e["completedAt"].(string))
	}
	if !sort.IsSorted(sort.Reverse(sort.StringSlice(times))) {
		t.Errorf("entries are not newest first: %v", times)
	}
	if p1.Body["date"] != "2026-03-02" {
		t.Errorf("date = %v, want today 2026-03-02", p1.Body["date"])
	}
}

func TestHistoryEntryCarriesTheAgreedFields(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	app.Clock.Set(apitest.MondayAt(12))
	a := apitest.HomeWithResident(t, app, "a@example.com")
	home, me := homeOfUser(t, app, "a@example.com"), residentOfUser(t, app, "a@example.com")
	chore := seedChore(t, app, home, "Sweep", "cleaning", 2)
	id := seedDone(t, app, home, chore, apitest.MondayAt(8), "2026-03-02", me)

	e := entriesOf(t, historyOK(t, a, ""))
	if len(e) != 1 {
		t.Fatalf("entries = %v", e)
	}
	wantKeys(t, "entry", e[0], "category", "choreId", "choreName", "completedAt", "completedOn", "editable", "id", "people", "residents")
	if e[0]["id"] != id || e[0]["choreId"] != chore || e[0]["choreName"] != "Sweep" || e[0]["category"] != "cleaning" ||
		e[0]["people"] != float64(2) || e[0]["completedAt"] != "2026-03-02T08:00:00Z" || e[0]["completedOn"] != "2026-03-02" || e[0]["editable"] != true {
		t.Errorf("entry = %v", e[0])
	}
	rs := apitest.TaskList(t, e[0]["residents"])
	if len(rs) != 1 || rs[0]["id"] != me {
		t.Fatalf("residents = %v, want only me", rs)
	}
	wantKeys(t, "resident", rs[0], "avatarTone", "id", "initials", "name", "photoUrl")
	if rs[0]["name"] != "a" {
		t.Errorf("name = %v, want the email's local part", rs[0]["name"])
	}
}

func TestHistoryFiltersNarrowAndCombine(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	a := apitest.HomeWithResident(t, app, "a@example.com")
	b := apitest.ExtraResident(t, app, a, "b@example.com")
	home := homeOfUser(t, app, "a@example.com")
	ra, rb := residentOfUser(t, app, "a@example.com"), residentOfUser(t, app, "b@example.com")
	sweep := seedChore(t, app, home, "Sweep", "cleaning", 1)
	mop := seedChore(t, app, home, "Mop", "cleaning", 1)
	water := seedChore(t, app, home, "Water", "garden", 1)
	at := func(m int) time.Time { return apitest.MondayAt(8).Add(time.Duration(m) * time.Minute) }
	sweepA := seedDone(t, app, home, sweep, at(1), "2026-03-02", ra)
	mopB := seedDone(t, app, home, mop, at(2), "2026-03-02", rb)
	waterA := seedDone(t, app, home, water, at(3), "2026-03-02", ra)
	waterAB := seedDone(t, app, home, water, at(4), "2026-03-02", ra, rb)

	for _, tc := range []struct {
		query string
		want  []string
	}{
		{"?resident=" + ra, []string{waterAB, waterA, sweepA}},
		{"?resident=" + rb, []string{waterAB, mopB}},
		{"?category=cleaning", []string{mopB, sweepA}},
		{"?category=garden", []string{waterAB, waterA}},
		{"?chore=" + water, []string{waterAB, waterA}},
		{"?resident=" + rb + "&category=garden", []string{waterAB}},
		{"?resident=" + ra + "&category=cleaning&chore=" + mop, []string{}},
		{"?category=unknown", []string{}},
	} {
		got := idsOf(entriesOf(t, historyOK(t, b, tc.query)))
		if !reflect.DeepEqual(got, tc.want) {
			t.Errorf("%s = %v, want %v", tc.query, got, tc.want)
		}
	}
}

func TestHistoryNeverShowsAnotherHome(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	a := apitest.HomeWithResident(t, app, "a@example.com")
	other := apitest.HomeWithResident(t, app, "other@example.com")
	home, otherHome := homeOfUser(t, app, "a@example.com"), homeOfUser(t, app, "other@example.com")
	mine := seedChore(t, app, home, "Sweep", "cleaning", 1)
	theirs := seedChore(t, app, otherHome, "Mop", "cleaning", 1)
	theirRes := residentOfUser(t, app, "other@example.com")
	seedDone(t, app, home, mine, apitest.MondayAt(8), "2026-03-02", residentOfUser(t, app, "a@example.com"))
	seedDone(t, app, otherHome, theirs, apitest.MondayAt(9), "2026-03-02", theirRes)

	if e := entriesOf(t, historyOK(t, a, "")); len(e) != 1 || e[0]["choreName"] != "Sweep" {
		t.Errorf("entries = %v, want only my Home's", e)
	}
	if e := entriesOf(t, historyOK(t, other, "")); len(e) != 1 || e[0]["choreName"] != "Mop" {
		t.Errorf("entries = %v, want only their Home's", e)
	}
	for _, q := range []string{"?chore=" + theirs, "?resident=" + theirRes} {
		if e := entriesOf(t, historyOK(t, a, q)); len(e) != 0 {
			t.Errorf("%s gave %v, want an empty page", q, e)
		}
	}
}

func TestHistoryEditableEndsAfterTheThirtyLocalDays(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := app.SignInAs("a@example.com")
	if r := me.Post("/home", apitest.HomeBody("America/Sao_Paulo", "07:00")); r.Status != http.StatusCreated {
		t.Fatalf("POST /home = %d %s", r.Status, r.Raw)
	}
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	app.Clock.Set(time.Date(2026, 3, 10, 12, 0, 0, 0, loc)) // today is 2026-03-10; today-29 is 02-09
	home, ra := homeOfUser(t, app, "a@example.com"), residentOfUser(t, app, "a@example.com")
	chore := seedChore(t, app, home, "Sweep", "cleaning", 1)
	// 23:30 local on 02-09 is already 02:30 UTC on the 10th: the local date rules.
	last := seedDone(t, app, home, chore, time.Date(2026, 2, 9, 23, 30, 0, 0, loc), "2026-02-09", ra)
	first := seedDone(t, app, home, chore, time.Date(2026, 2, 8, 23, 59, 0, 0, loc), "2026-02-08", ra)

	res := historyOK(t, me, "")
	if res.Body["date"] != "2026-03-10" {
		t.Errorf("date = %v, want 2026-03-10", res.Body["date"])
	}
	got := map[string]any{}
	for _, e := range entriesOf(t, res) {
		got[e["id"].(string)] = e["editable"]
	}
	if len(got) != 2 || got[last] != true || got[first] != false {
		t.Errorf("editable = %v, want %s true (today-29) and %s false (today-30)", got, last, first)
	}
}

func TestHistoryOfAResidentWhoLeftHasNoResidentsButStaysListed(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	a := apitest.HomeWithResident(t, app, "a@example.com")
	apitest.ExtraResident(t, app, a, "b@example.com")
	home, rb := homeOfUser(t, app, "a@example.com"), residentOfUser(t, app, "b@example.com")
	chore := seedChore(t, app, home, "Sweep", "cleaning", 1)
	seedDone(t, app, home, chore, apitest.MondayAt(8), "2026-03-02", rb)
	if _, err := app.DB.Exec(context.Background(), `DELETE FROM residents WHERE id = $1`, rb); err != nil {
		t.Fatal(err)
	}

	res := historyOK(t, a, "")
	e := entriesOf(t, res)
	if len(e) != 1 || !reflect.DeepEqual(e[0]["residents"], []any{}) {
		t.Errorf("entries = %s, want the entry with residents []", res.Raw)
	}
}

func TestHistoryRejectsMalformedFiltersAndCursors(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	a := apitest.HomeWithResident(t, app, "a@example.com")
	enc := func(s string) string { return base64.RawURLEncoding.EncodeToString([]byte(s)) }
	for _, tc := range []struct{ query, code string }{
		{"?resident=nope", "invalid_filter"},
		{"?chore=nope", "invalid_filter"},
		{"?before=!!!", "invalid_cursor"},
		{"?before=" + enc("garbage"), "invalid_cursor"},
		{"?before=" + enc("2026-03-02T08:00:00Z|nope"), "invalid_cursor"},
		{"?before=" + enc("yesterday|"+unknownID), "invalid_cursor"},
		{"?before=" + enc("2026-03-02T08:00:00Z|"+unknownID+"|x"), "invalid_cursor"},
	} {
		res := history(a, tc.query)
		if res.Status != http.StatusBadRequest || res.Body["error"] != tc.code {
			t.Errorf("%s = %d %s, want 400 %s", tc.query, res.Status, res.Raw, tc.code)
		}
	}
	apitest.ExpectStatus(t, history(a, "?unknown=1"), http.StatusOK)
}

func TestHistoryRunsTheSameQueriesOnEveryPage(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	a := apitest.HomeWithResident(t, app, "a@example.com")
	home, me := homeOfUser(t, app, "a@example.com"), residentOfUser(t, app, "a@example.com")
	chore := seedChore(t, app, home, "Sweep", "cleaning", 1)
	for i := 0; i < 55; i++ {
		seedDone(t, app, home, chore, apitest.MondayAt(8).Add(-time.Duration(i)*time.Minute), "2026-03-02", me)
	}
	p1 := historyOK(t, a, "")
	q := "?before=" + url.QueryEscape(p1.Body["next"].(string))
	one := app.QueriesFor(func() { history(a, "") })
	two := app.QueriesFor(func() { history(a, q) })
	if one == 0 || one != two {
		t.Errorf("queries: %d for page 1, %d for page 2; want the same non-zero number", one, two)
	}
}
