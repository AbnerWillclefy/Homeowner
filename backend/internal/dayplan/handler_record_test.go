package dayplan_test

import (
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// POST /home/chores/{id}/completions records what really happened (#1094).

func record(c *apitest.Client, choreID, on string, ids ...string) apitest.Response {
	if ids == nil {
		ids = []string{}
	}
	return c.Post("/home/chores/"+choreID+"/completions", map[string]any{"on": on, "residentIds": ids})
}

func wantRecordError(t *testing.T, r apitest.Response, status int, code string) {
	t.Helper()
	if r.Status != status || r.Body["error"] != code {
		t.Fatalf("record = %d %s, want %d %s", r.Status, r.Raw, status, code)
	}
}

// recordHome is a Home of A and B on 4 March 2026 (UTC), with no Day Plan.
func recordHome(t *testing.T) (app *apitest.App, a, b *apitest.Client, aID, bID string) {
	t.Helper()
	app = apitest.Start(t)
	a = apitest.HomeWithResident(t, app, "a@example.com")
	b = apitest.ExtraResident(t, app, a, "b@example.com")
	return app, a, b, apitest.ResidentID(t, a), apitest.ResidentID(t, b)
}

func TestRecordBoundsTheDayByTheHomesToday(t *testing.T) {
	t.Parallel()
	_, a, _, aID, _ := recordHome(t)
	for _, tc := range []struct {
		on     string
		status int
		code   string
	}{
		{"2026-03-04", http.StatusCreated, ""},
		{"2026-02-03", http.StatusCreated, ""},
		{"2026-03-05", http.StatusBadRequest, "in_future"},
		{"2026-02-02", http.StatusBadRequest, "too_old"},
		{"yesterday", http.StatusBadRequest, "invalid_on"},
		{"", http.StatusBadRequest, "invalid_on"},
	} {
		id := apitest.CreateChore(t, a, apitest.Chore("Dishes "+tc.on, 7, 2, "normal", []string{}))
		r := record(a, id, tc.on, aID)
		if tc.status == http.StatusCreated {
			if r.Status != tc.status || r.Body["completionId"] == nil {
				t.Errorf("%s = %d %s, want 201 with completionId", tc.on, r.Status, r.Raw)
			}
			continue
		}
		wantRecordError(t, r, tc.status, tc.code)
	}
}

func TestRecordReadsTodayInTheHomesZone(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	a := app.SignInAs("a@example.com")
	apitest.ExpectStatus(t, a.Post("/home", apitest.HomeBody("America/Sao_Paulo", "07:00")), http.StatusCreated)
	app.Clock.Set(time.Date(2026, time.March, 10, 1, 0, 0, 0, time.UTC)) // 22:00 on the 9th in Sao Paulo
	aID := apitest.ResidentID(t, a)
	id := apitest.CreateChore(t, a, apitest.Chore("Dishes", 7, 2, "normal", []string{}))
	wantRecordError(t, record(a, id, "2026-03-10", aID), http.StatusBadRequest, "in_future")
	apitest.ExpectStatus(t, record(a, id, "2026-03-09", aID), http.StatusCreated)
}

func TestRecordRefusesWhatIsNotAValidSetOfResidents(t *testing.T) {
	t.Parallel()
	app, a, _, aID, bID := recordHome(t)
	outsider := apitest.HomeWithResident(t, app, "other@example.com")
	two := apitest.TwoPersonChore("Carry", 2)
	twoID := apitest.CreateChore(t, a, two)
	oneID := apitest.CreateChore(t, a, apitest.Chore("Dishes", 7, 2, "normal", []string{}))

	for name, tc := range map[string]struct {
		chore string
		ids   []string
		code  string
	}{
		"none":              {oneID, nil, "wrong_resident_count"},
		"short for two":     {twoID, []string{aID}, "wrong_resident_count"},
		"repeated":          {twoID, []string{aID, aID}, "wrong_resident_count"},
		"other home":        {oneID, []string{apitest.ResidentID(t, outsider)}, "not_a_resident"},
		"unknown":           {oneID, []string{"11111111-1111-4111-8111-111111111111"}, "not_a_resident"},
		"malformed":         {oneID, []string{"not-a-uuid"}, "not_a_resident"},
		"one good, one bad": {twoID, []string{aID, "not-a-uuid"}, "not_a_resident"},
	} {
		r := record(a, tc.chore, "2026-03-04", tc.ids...)
		if r.Status != http.StatusBadRequest || r.Body["error"] != tc.code {
			t.Errorf("%s = %d %s, want 400 %s", name, r.Status, r.Raw, tc.code)
		}
	}
	if got := apitest.Count(t, app, `SELECT count(*) FROM completions`); got != 0 {
		t.Fatalf("%d completions written by refused records", got)
	}
	// More names than the Chore takes is fine: others helped.
	apitest.ExpectStatus(t, record(a, oneID, "2026-03-04", aID, bID), http.StatusCreated)
	if got := apitest.Count(t, app, `SELECT count(*) FROM completion_residents`); got != 2 {
		t.Fatalf("%d residents named, want 2", got)
	}
}

func TestRecordAnswers404ForAMalformedUnknownOrForeignChore(t *testing.T) {
	t.Parallel()
	app, a, _, aID, _ := recordHome(t)
	other := apitest.HomeWithResident(t, app, "other@example.com")
	foreign := apitest.CreateChore(t, other, apitest.Chore("Theirs", 7, 2, "normal", []string{}))
	for _, id := range []string{"not-a-uuid", "11111111-1111-4111-8111-111111111111", foreign} {
		wantRecordError(t, record(a, id, "2026-03-04", aID), http.StatusNotFound, "chore not found")
	}
	if got := apitest.Count(t, app, `SELECT count(*) FROM completions`); got != 0 {
		t.Fatalf("%d completions", got)
	}
}

func TestRecordRefusesADayAlreadyRecordedAndOneBeforeTheLast(t *testing.T) {
	t.Parallel()
	app, a, b, aID, bID := recordHome(t)
	id := apitest.CreateChore(t, a, apitest.Chore("Dishes", 1, 2, "normal", []string{}))
	apitest.ExpectStatus(t, record(a, id, "2026-03-02", aID), http.StatusCreated)
	wantRecordError(t, record(b, id, "2026-03-02", bID), http.StatusConflict, "already_recorded")
	wantRecordError(t, record(b, id, "2026-03-01", bID), http.StatusConflict, "before_last_completion")
	apitest.ExpectStatus(t, record(b, id, "2026-03-03", bID), http.StatusCreated)
	if got := apitest.Count(t, app, `SELECT count(*) FROM completions`); got != 2 {
		t.Fatalf("%d completions, want 2", got)
	}
}

func TestRecordRefusesASecondCompletionOfAOneOff(t *testing.T) {
	t.Parallel()
	app, a, _, aID, _ := recordHome(t)
	oneOff := apitest.Chore("Fix door", 7, 2, "normal", []string{})
	oneOff["intervalDays"] = nil
	id := apitest.CreateChore(t, a, oneOff)
	apitest.ExpectStatus(t, record(a, id, "2026-03-03", aID), http.StatusCreated)
	wantRecordError(t, record(a, id, "2026-03-04", aID), http.StatusConflict, "already_done")
	// A day later it is still done: no Task opens for it.
	apitest.Pool(t, a)
	if got := apitest.Count(t, app, `SELECT count(*) FROM tasks WHERE status = 'open'`); got != 0 {
		t.Fatalf("%d open Tasks for a done one-off", got)
	}
}

func TestRecordWorksWithNoOpenTaskAndNoDayPlanAndDoesNotReopenIt(t *testing.T) {
	t.Parallel()
	app, a, _, aID, _ := recordHome(t)
	id := apitest.CreateChore(t, a, apitest.Chore("Dishes", 7, 2, "normal", []string{}))
	// No Task and no run exist yet.
	if got := apitest.Count(t, app, `SELECT count(*) FROM tasks`); got != 0 {
		t.Fatalf("setup: %d tasks", got)
	}
	r := record(a, id, "2026-03-04", aID)
	apitest.ExpectStatus(t, r, http.StatusCreated)
	var status, closed, start, end string
	if err := app.DB.QueryRow(t.Context(), `
		SELECT t.status, t.closed_on::text, t.window_start::text, t.window_end::text
		FROM tasks t JOIN completions k ON k.task_id = t.id WHERE k.id = $1`, r.Body["completionId"]).Scan(&status, &closed, &start, &end); err != nil {
		t.Fatal(err)
	}
	if status != "done" || closed != "2026-03-04" || start != "2026-03-04" || end != "2026-03-04" {
		t.Fatalf("task %s closed %s window %s..%s", status, closed, start, end)
	}
	if got := apitest.Pool(t, a); len(got) != 0 {
		t.Fatalf("GET /home/tasks reopened it today: %v", got)
	}
}

func TestRecordClosesTheOpenTaskAndPullsItsWindowBack(t *testing.T) {
	t.Parallel()
	app, a, _, aID, _ := recordHome(t)
	apitest.AtDay(app, 1)
	id := apitest.CreateChore(t, a, apitest.Chore("Dishes", 7, 2, "normal", []string{}))
	apitest.AtDay(app, 8)
	task := apitest.Pool(t, a)
	if len(task) != 1 {
		t.Fatalf("setup: %v", task)
	}
	r := record(a, id, "2026-03-04", aID)
	apitest.ExpectStatus(t, r, http.StatusCreated)
	var status, closed string
	var one bool
	if err := app.DB.QueryRow(t.Context(), `
		SELECT status, closed_on::text, window_start <= closed_on FROM tasks WHERE id = $1`, task[0]["id"]).Scan(&status, &closed, &one); err != nil {
		t.Fatal(err)
	}
	if status != "done" || closed != "2026-03-04" || !one {
		t.Fatalf("task %s closed %s", status, closed)
	}
	if got := apitest.Count(t, app, `SELECT count(*) FROM tasks`); got != 1 {
		t.Fatalf("%d tasks, want the open one closed, not a second", got)
	}
}

func TestRecordOfABuildUpChoreRestartsItsSchedule(t *testing.T) {
	t.Parallel()
	app, a, _, aID, _ := recordHome(t)
	apitest.AtDay(app, 1)
	id := apitest.CreateChore(t, a, apitest.Recurring("Bathroom", 3, 2, true))
	apitest.Pool(t, a)
	apitest.AtDay(app, 7) // the open Task has grown for 6 days
	grown := apitest.Pool(t, a)
	if len(grown) != 1 {
		t.Fatalf("setup: %v", grown)
	}
	var effort int
	if err := app.DB.QueryRow(t.Context(), `SELECT current_effort FROM tasks WHERE chore_id = $1`, id).Scan(&effort); err != nil || effort <= 2 {
		t.Fatalf("setup: effort %d (%v)", effort, err)
	}

	apitest.ExpectStatus(t, record(a, id, "2026-03-05", aID), http.StatusCreated) // two days ago
	if got := apitest.Pool(t, a); len(got) != 0 {
		t.Fatalf("a Task is open on the 7th: %v", got)
	}
	var closed, start string
	if err := app.DB.QueryRow(t.Context(), `SELECT closed_on::text, window_start::text FROM tasks WHERE chore_id = $1`, id).Scan(&closed, &start); err != nil {
		t.Fatal(err)
	}
	if closed != "2026-03-05" || start > closed {
		t.Fatalf("closed %s window starts %s", closed, start)
	}
	apitest.AtDay(app, 8) // 5th + interval 3
	back := apitest.Pool(t, a)
	if len(back) != 1 {
		t.Fatalf("no Task on the 8th: %v", back)
	}
	if err := app.DB.QueryRow(t.Context(), `SELECT current_effort FROM tasks WHERE status = 'open' AND chore_id = $1`, id).Scan(&effort); err != nil || effort != 2 {
		t.Fatalf("effort %d, want base 2 (%v)", effort, err)
	}
}

func TestRecordCountsForEveryNamedResidentsStreakAndListsDoneToday(t *testing.T) {
	t.Parallel()
	app, a, b := apitest.TwoResidents(t) // Monday 2 March, 07:00
	app.Clock.Set(apitest.MondayAt(10))
	aID, bID := apitest.ResidentID(t, a), apitest.ResidentID(t, b)
	pool := apitest.TaskList(t, apitest.DayPlan(t, a).Body["pool"])[0]
	apitest.ExpectStatus(t, record(a, pool["choreId"].(string), "2026-03-02", aID, bID), http.StatusCreated)
	for _, c := range []*apitest.Client{a, b} {
		s := c.Get("/home/streak")
		if s.Body["todayGrew"] != true || s.Body["current"] != float64(1) {
			t.Errorf("streak = %s", s.Raw)
		}
		if done := apitest.TaskList(t, apitest.DayPlan(t, c).Body["doneToday"]); len(done) != 1 || done[0]["choreName"] != pool["choreName"] {
			t.Errorf("doneToday = %v", done)
		}
	}
}

func TestRecordBySomeoneElseDoesNotBreakTheHoldersCommitment(t *testing.T) {
	t.Parallel()
	app, a, b := apitest.TwoResidents(t) // Monday 2 March, 07:00
	app.Clock.Set(apitest.MondayAt(10))
	aID, bID := apitest.ResidentID(t, a), apitest.ResidentID(t, b)
	held := apitest.MineOf(t, a)[0]
	spare := apitest.TaskList(t, apitest.DayPlan(t, a).Body["pool"])[0]
	apitest.MustAct(t, a, "accept", held["id"].(string))
	// A did another Chore on Sunday: a day that grows.
	apitest.ExpectStatus(t, record(a, spare["choreId"].(string), "2026-03-01", aID), http.StatusCreated)
	// B did the Chore A promised, on Monday.
	apitest.ExpectStatus(t, record(b, held["choreId"].(string), "2026-03-02", bID), http.StatusCreated)

	app.Clock.Set(apitest.MondayAt(10).AddDate(0, 0, 1)) // Monday is final
	if s := a.Get("/home/streak"); s.Body["current"] != float64(1) {
		t.Fatalf("A's streak = %s, want 1: Sunday grew and Monday only paused", s.Raw)
	}
}

func TestRecordRacingOnTheSameChoreAndDayWritesOne(t *testing.T) {
	t.Parallel()
	app, a, b, aID, bID := recordHome(t)
	id := apitest.CreateChore(t, a, apitest.Chore("Dishes", 7, 2, "normal", []string{}))
	const n = 6
	res := make([]apitest.Response, n)
	var wg sync.WaitGroup
	for i := range n {
		wg.Add(1)
		go func() {
			defer wg.Done()
			c, rid := a, aID
			if i%2 == 1 {
				c, rid = b, bID
			}
			res[i] = record(c, id, "2026-03-04", rid)
		}()
	}
	wg.Wait()
	created, dup := 0, 0
	for _, r := range res {
		switch {
		case r.Status == http.StatusCreated:
			created++
		case r.Status == http.StatusConflict && r.Body["error"] == "already_recorded":
			dup++
		default:
			t.Errorf("record = %d %s", r.Status, r.Raw)
		}
	}
	if created != 1 || dup != n-1 {
		t.Fatalf("%d created and %d already_recorded, want 1 and %d", created, dup, n-1)
	}
	if got := apitest.Count(t, app, `SELECT count(*) FROM tasks WHERE chore_id = $1`, id); got != 1 {
		t.Fatalf("%d tasks, want 1", got)
	}
}

func TestARestrictedResidentMayRecordAChoreTheirRestrictionForbids(t *testing.T) {
	t.Parallel()
	app, me := planned(t, 10, apitest.Chore("Move sofa", 7, 2, "normal", []string{"heavy_lifting"}))
	apitest.ExpectStatus(t, me.Put("/me/restrictions/heavy_lifting", nil), http.StatusNoContent)
	app.Clock.Set(apitest.MondayAt(8))
	id := apitest.ListChores(t, me)[0].(map[string]any)["id"].(string)
	apitest.ExpectStatus(t, record(me, id, "2026-03-02", apitest.ResidentID(t, me)), http.StatusCreated)
}
