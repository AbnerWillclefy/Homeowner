package ranks_test

import (
	"context"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// Ranks are read on a fake clock. March 2026: the 2nd is a Monday. The harness
// Home is in UTC and its Allocation time is 07:00.

// at is day n of March 2026 at hour o'clock UTC.
func at(n, hour int) time.Time { return time.Date(2026, time.March, n, hour, 0, 0, 0, time.UTC) }

// allocateOn runs the Allocation at 07:00 on day n, then leaves the clock at 09:00.
func allocateOn(app *apitest.App, t *testing.T, n int) {
	t.Helper()
	app.Clock.Set(at(n, 7))
	app.RunAllocation(t)
	app.Clock.Set(at(n, 9))
}

// dailyHome is one Resident with Energy 4 every day and one Chore "Dishes" of
// Effort 4 due every day, created before the first Allocation.
func dailyHome(t *testing.T) (*apitest.App, *apitest.Client) {
	t.Helper()
	app := apitest.Start(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")
	all := map[string]any{}
	for _, d := range []string{"monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"} {
		all[d] = 4
	}
	apitest.SetBaseline(t, me, all)
	app.Clock.Set(at(2, 6))
	apitest.CreateChore(t, me, apitest.Chore("Dishes", 1, 4, "normal", []string{}))
	return app, me
}

func rankOf(t *testing.T, c *apitest.Client) apitest.Response {
	t.Helper()
	r := c.Get("/me/rank")
	if r.Status != http.StatusOK {
		t.Fatalf("GET /me/rank = %d %s", r.Status, r.Raw)
	}
	return r
}

func wantPoints(t *testing.T, c *apitest.Client, points float64) {
	t.Helper()
	if got := rankOf(t, c).Body["points"]; got != points {
		t.Fatalf("points = %v, want %v: %s", got, points, rankOf(t, c).Raw)
	}
}

func TestAFollowedTaskEarnsEffortTimesTen(t *testing.T) {
	t.Parallel()
	app, me := dailyHome(t)
	allocateOn(app, t, 2)
	wantPoints(t, me, 0)
	apitest.MustAct(t, me, "complete", apitest.MineOf(t, me)[0]["id"].(string))
	r := rankOf(t, me)
	want := map[string]any{"date": "2026-03-02", "points": 40.0, "tier": "bronze", "nextTier": "silver", "toNextTier": 260.0, "protectedUntil": nil, "seenTier": "bronze"}
	if !reflect.DeepEqual(r.Body, want) {
		t.Fatalf("body = %s, want %v", r.Raw, want)
	}
}

func TestOnlyTheEffortTheChoreHasEarns(t *testing.T) {
	t.Parallel()
	app, me := dailyHome(t)
	allocateOn(app, t, 2)
	// Build-up raised the Task's Effort above the Chore's: lapsing must not pay.
	if _, err := app.DB.Exec(context.Background(), `UPDATE tasks SET current_effort = 5`); err != nil {
		t.Fatal(err)
	}
	apitest.MustAct(t, me, "complete", apitest.MineOf(t, me)[0]["id"].(string))
	wantPoints(t, me, 40)
}

func TestACompletedPoolTaskEarnsNothing(t *testing.T) {
	t.Parallel()
	_, a, _ := apitest.TwoResidents(t)
	pooled := apitest.TaskList(t, apitest.DayPlan(t, a).Body["pool"])[0]["id"].(string)
	apitest.MustAct(t, a, "complete", pooled)
	wantPoints(t, a, 0)
	// A proposed Task still earns for the same Resident the same day.
	apitest.MustAct(t, a, "complete", apitest.MineOf(t, a)[0]["id"].(string))
	wantPoints(t, a, 20)
}

func TestRefusingNeverCostsAndARefusedDayIsNotJudged(t *testing.T) {
	t.Parallel()
	app, me := dailyHome(t)
	allocateOn(app, t, 2)
	apitest.MustAct(t, me, "complete", apitest.MineOf(t, me)[0]["id"].(string))
	for n := 3; n <= 6; n++ {
		allocateOn(app, t, n)
		apitest.MustAct(t, me, "refuse", apitest.MineOf(t, me)[0]["id"].(string))
	}
	app.Clock.Set(at(7, 9))
	wantPoints(t, me, 40)
}

func TestIgnoringLosesFromTheThirdDayAndAnAwayDayCostsNothing(t *testing.T) {
	t.Parallel()
	app, me := dailyHome(t)
	allocateOn(app, t, 2)
	apitest.MustAct(t, me, "complete", apitest.MineOf(t, me)[0]["id"].(string))
	for n := 3; n <= 6; n++ {
		allocateOn(app, t, n)
	}
	app.Clock.Set(at(7, 9))
	wantPoints(t, me, 20) // the 3rd and 4th cost nothing, the 5th and 6th 10 each

	if _, err := app.DB.Exec(context.Background(),
		`INSERT INTO user_away_periods (user_id, starts_on, ends_on) SELECT id, '2026-03-05', '2026-03-06' FROM users`); err != nil {
		t.Fatal(err)
	}
	wantPoints(t, me, 40)
}

func TestARecordedCompletionEarnsOnceItIsDatedOnItsPlanDay(t *testing.T) {
	t.Parallel()
	app, me := dailyHome(t)
	allocateOn(app, t, 2)
	app.Clock.Set(at(4, 9)) // nothing is planned on the 4th
	chore := me.Get("/home/chores").Body["chores"].([]any)[0].(map[string]any)["id"].(string)
	rec := me.Post("/home/chores/"+chore+"/completions", map[string]any{"on": "2026-03-04", "residentIds": []string{apitest.ResidentID(t, me)}})
	apitest.ExpectStatus(t, rec, http.StatusCreated)
	wantPoints(t, me, 0)

	moved := me.Do(http.MethodPatch, "/home/completions/"+rec.Body["completionId"].(string),
		map[string]any{"completedAt": at(2, 12).Format(time.RFC3339)}, nil)
	apitest.ExpectStatus(t, moved, http.StatusOK)
	wantPoints(t, me, 40)
}

func TestBothPartnersOfATwoPersonTaskEarn(t *testing.T) {
	t.Parallel()
	_, a, b := apitest.DuoHome(t, 4, 4)
	apitest.MustAct(t, a, "complete", apitest.MineOf(t, a)[0]["id"].(string))
	wantPoints(t, a, 20)
	wantPoints(t, b, 20)
}

func TestACompletionNamingOnePartnerPaysOnlyThatOne(t *testing.T) {
	t.Parallel()
	app, a, b := apitest.DuoHome(t, 4, 4)
	c := apitest.ExtraResident(t, app, a, "c@example.com")
	task := apitest.MineOf(t, a)[0]["id"].(string)
	apitest.MustAct(t, a, "complete", task)

	var completion string
	if err := app.DB.QueryRow(context.Background(), `SELECT id FROM completions WHERE task_id = $1`, task).Scan(&completion); err != nil {
		t.Fatal(err)
	}
	named := []string{apitest.ResidentID(t, a), apitest.ResidentID(t, c)} // B is not on the Completion
	moved := a.Do(http.MethodPatch, "/home/completions/"+completion, map[string]any{"residentIds": named}, nil)
	apitest.ExpectStatus(t, moved, http.StatusOK)
	wantPoints(t, a, 20)
	wantPoints(t, b, 0)
	wantPoints(t, c, 0) // helped, but nothing was proposed to them
}

func TestAPromotionIsProtectedForSevenDays(t *testing.T) {
	t.Parallel()
	app, me := dailyHome(t)
	ctx := context.Background()
	// Six followed Tasks of Effort 5 on the 2nd, past what Energy lets the
	// routes plan: seeded as a Day Plan and its Completions.
	if _, err := app.DB.Exec(ctx, `INSERT INTO allocation_runs (home_id, plan_date, allocator, outcome, created_at)
		SELECT home_id, '2026-03-02', 'test', 'planned', now() FROM residents`); err != nil {
		t.Fatal(err)
	}
	for i := range 6 {
		id := apitest.CreateChore(t, me, apitest.Chore("Big"+string(rune('A'+i)), 7, 5, "normal", []string{}))
		if _, err := app.DB.Exec(ctx, `
			WITH t AS (INSERT INTO tasks (chore_id, status, window_start, window_end, current_effort, created_at)
				VALUES ($1, 'open', '2026-03-02', '2026-03-02', 5, now()) RETURNING id),
			a AS (INSERT INTO day_plan_assignments (run_id, task_id, resident_id, reason)
				SELECT (SELECT id FROM allocation_runs), t.id, (SELECT id FROM residents), 'importance' FROM t),
			k AS (INSERT INTO completions (task_id, home_id, completed_at, completed_on) SELECT t.id, (SELECT home_id FROM residents), '2026-03-02 10:00+00', '2026-03-02' FROM t RETURNING id)
			INSERT INTO completion_residents SELECT k.id, (SELECT id FROM residents) FROM k`, id); err != nil {
			t.Fatal(err)
		}
	}
	app.Clock.Set(at(3, 9))
	r := rankOf(t, me)
	want := map[string]any{"date": "2026-03-03", "points": 300.0, "tier": "silver", "nextTier": "gold", "toNextTier": 700.0, "protectedUntil": "2026-03-08", "seenTier": "bronze"}
	if !reflect.DeepEqual(r.Body, want) {
		t.Fatalf("body = %s, want %v", r.Raw, want)
	}
	app.Clock.Set(at(9, 9))
	if got := rankOf(t, me).Body["protectedUntil"]; got != nil {
		t.Fatalf("still protected on the 9th: %v", got)
	}
}

func TestTheRankNeedsASessionAndHasItsKeys(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	app.Clock.Set(at(2, 9))
	if r := app.Get("/me/rank"); r.Status != http.StatusUnauthorized {
		t.Fatalf("without a token = %d %s", r.Status, r.Raw)
	}
	lonely := rankOf(t, app.SignInAs("lonely@example.com"))
	keys := make([]string, 0, len(lonely.Body))
	for k := range lonely.Body {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	if want := []string{"date", "nextTier", "points", "protectedUntil", "seenTier", "tier", "toNextTier"}; !slices.Equal(keys, want) {
		t.Fatalf("keys = %v, want %v", keys, want)
	}
	if lonely.Body["date"] != nil || lonely.Body["points"] != 0.0 || lonely.Body["tier"] != "bronze" {
		t.Fatalf("a User with no Home = %s", lonely.Raw)
	}
}
