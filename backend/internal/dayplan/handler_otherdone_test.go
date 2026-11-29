package dayplan_test

import (
	"bytes"
	"net/http"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// othersDone is the "done" list of the others[] entry of residentID, or fails
// when that Resident is not listed.
func othersDone(t *testing.T, r apitest.Response, residentID string) []map[string]any {
	t.Helper()
	for _, g := range r.Body["others"].([]any) {
		if m := g.(map[string]any); m["residentId"] == residentID {
			return apitest.TaskList(t, m["done"])
		}
	}
	t.Fatalf("resident %s is not in others: %s", residentID, r.Raw)
	return nil
}

func TestAnotherResidentsDoneListsTheirCompletionsOldestFirstWithoutACompletionID(t *testing.T) {
	t.Parallel()
	app, a, b := apitest.TwoResidents(t)
	aID, bID := residentIDOf(t, app, "a@example.com"), residentIDOf(t, app, "b@example.com")
	mine := apitest.MineOf(t, a)
	app.Clock.Set(apitest.MondayAt(11))
	apitest.MustAct(t, a, "complete", mine[1]["id"].(string))
	app.Clock.Set(apitest.MondayAt(10))
	apitest.MustAct(t, a, "complete", mine[0]["id"].(string))

	r := apitest.DayPlan(t, b)
	done := othersDone(t, r, aID)
	if len(done) != 2 || done[0]["completedAt"] != "2026-03-02T10:00:00Z" || done[1]["completedAt"] != "2026-03-02T11:00:00Z" {
		t.Fatalf("others[A].done = %v, want two, oldest first", done)
	}
	first := done[0]
	if first["id"] != mine[0]["id"] || first["choreName"] != mine[0]["choreName"] || first["category"] == nil || first["category"] == "" {
		t.Fatalf("done[0] = %v, want the Task %v", first, mine[0])
	}
	if w, ok := first["with"].([]any); !ok || len(w) != 0 {
		t.Fatalf("done[0].with = %v, want []", first["with"])
	}
	for _, d := range done {
		if _, has := d["completionId"]; has {
			t.Fatalf("another Resident's done carries a completionId: %v", d)
		}
	}
	// The caller's own list is unchanged: it keeps the completionId.
	own := apitest.TaskList(t, apitest.DayPlan(t, a).Body["doneToday"])
	if len(own) != 2 || own[0]["completionId"] == nil {
		t.Fatalf("A's doneToday = %v", own)
	}
	// B has done nothing: an empty list, never null or missing.
	if got := othersDone(t, apitest.DayPlan(t, a), bID); len(got) != 0 || !bytes.Contains(apitest.DayPlan(t, a).Raw, []byte(`"done":[]`)) {
		t.Fatalf("others[B].done = %v, want []", got)
	}
}

func TestYesterdaysCompletionIsLeftOutOfAnotherResidentsDone(t *testing.T) {
	t.Parallel()
	app, a, b := apitest.TwoResidents(t)
	aID := residentIDOf(t, app, "a@example.com")
	apitest.SetBaseline(t, a, map[string]any{"monday": 4, "tuesday": 4})
	app.Clock.Set(apitest.MondayAt(11))
	apitest.MustAct(t, a, "complete", apitest.MineOf(t, a)[0]["id"].(string))
	if got := othersDone(t, apitest.DayPlan(t, b), aID); len(got) != 1 {
		t.Fatalf("today: others[A].done = %v, want 1", got)
	}

	app.Clock.Set(apitest.MondayAt(11).AddDate(0, 0, 1))
	app.RunAllocation(t)
	r := apitest.DayPlan(t, b)
	if r.Body["date"] != "2026-03-03" {
		t.Fatalf("date = %v", r.Body["date"])
	}
	if len(r.Body["others"].([]any)) == 0 {
		t.Fatalf("others is empty, so the check below proves nothing: %s", r.Raw)
	}
	for _, g := range r.Body["others"].([]any) {
		if d := apitest.TaskList(t, g.(map[string]any)["done"]); len(d) != 0 {
			t.Fatalf("yesterday's Completion shows today: %s", r.Raw)
		}
	}
}

func TestATwoPersonCompletionShowsUnderBothHoldersNamingTheOther(t *testing.T) {
	t.Parallel()
	app, a, b := apitest.DuoHome(t, 2, 3)
	aID, bID := residentIDOf(t, app, "a@example.com"), residentIDOf(t, app, "b@example.com")
	app.Clock.Set(apitest.MondayAt(9))
	apitest.MustAct(t, a, "complete", apitest.MineOf(t, a)[0]["id"].(string))

	for _, tc := range []struct {
		viewer *apitest.Client
		holder string
		with   string
	}{{b, aID, bID}, {a, bID, aID}} {
		done := othersDone(t, apitest.DayPlan(t, tc.viewer), tc.holder)
		if len(done) != 1 || done[0]["choreName"] != "Carry" {
			t.Fatalf("others[%s].done = %v, want Carry", tc.holder, done)
		}
		// With names the holder's partner: the viewer.
		if w, _ := done[0]["with"].([]any); len(w) != 1 || w[0] != tc.with {
			t.Fatalf("others[%s].done[0].with = %v, want [%s]", tc.holder, done[0]["with"], tc.with)
		}
	}
}

func TestACompletionNearMidnightIsOnTheHomesLocalDay(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	a := app.SignInAs("a@example.com")
	if r := a.Post("/home", apitest.HomeBody("Pacific/Auckland", "00:00")); r.Status != http.StatusCreated {
		t.Fatalf("POST /home = %d %s", r.Status, r.Raw)
	}
	b := apitest.ExtraResident(t, app, a, "b@example.com")
	for _, c := range []*apitest.Client{a, b} {
		apitest.SetBaseline(t, c, map[string]any{"tuesday": 4})
	}
	// 11:30 UTC on 2 March is 00:30 on Tuesday the 3rd in Auckland.
	app.Clock.Set(time.Date(2026, time.March, 2, 11, 30, 0, 0, time.UTC))
	apitest.CreateChore(t, a, apitest.Chore("Dishes", 7, 2, "normal", []string{}))
	app.RunAllocation(t)
	mine := apitest.MineOf(t, a)
	if len(mine) == 0 {
		mine = apitest.MineOf(t, b)
		a, b = b, a
	}
	apitest.MustAct(t, a, "complete", mine[0]["id"].(string))

	r := apitest.DayPlan(t, b)
	if r.Body["date"] != "2026-03-03" {
		t.Fatalf("date = %v, want the local 2026-03-03", r.Body["date"])
	}
	if done := othersDone(t, r, apitest.ResidentID(t, a)); len(done) != 1 || done[0]["choreName"] != "Dishes" {
		t.Fatalf("others.done = %v, want Dishes on the local day", done)
	}
}
