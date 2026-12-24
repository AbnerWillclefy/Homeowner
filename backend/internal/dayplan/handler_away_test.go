package dayplan_test

import (
	"net/http"
	"slices"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// The pair's Home is in Sao Paulo (07:00 local = 10:00 UTC), and the clock
// starts on the 4th. A has Energy 5 and B 2 every day and a device each.
func awayPair(t *testing.T) (app *apitest.App, a, b *apitest.Client) {
	t.Helper()
	app = apitest.Start(t, apitest.WithPush("k"))
	a, b = pair(t, app)
	put(t, a, "/me/baseline", allWeekEnergy(5))
	put(t, b, "/me/baseline", allWeekEnergy(2)) // not enough for all four: some stay in the pool
	for _, name := range []string{"One", "Two", "Three", "Four"} {
		newChore(t, a, name, "kitchen", 1)
	}
	return app, a, b
}

func allWeekEnergy(e int) map[string]any {
	out := map[string]any{}
	for _, d := range []string{"monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"} {
		out[d] = e
	}
	return out
}

func mineCount(t *testing.T, c *apitest.Client) int {
	t.Helper()
	return len(apitest.TaskList(t, apitest.DayPlan(t, c).Body["mine"]))
}

func setAway(t *testing.T, c *apitest.Client, from, to string) {
	t.Helper()
	put(t, c, "/me/away", map[string]any{"startsOn": from, "endsOn": to})
}

func TestAnAwayResidentGetsNoDayPlanAndNoPushThenOneTheDayAfter(t *testing.T) {
	t.Parallel()
	app, a, b := awayPair(t)
	setAway(t, a, "2026-03-04", "2026-03-04")

	app.Clock.Set(utc(4, 10, 0))
	if sum := app.RunAllocation(t); sum.Planned != 1 {
		t.Fatalf("summary = %+v", sum)
	}
	if got := mineCount(t, a); got != 0 {
		t.Errorf("away Resident has %d Tasks, want none", got)
	}
	if got := mineCount(t, b); got == 0 {
		t.Errorf("the housemate has no Tasks, want a plan as usual")
	}
	wantPushes(t, app, ready+":b")
	if n := apitest.Count(t, app, `SELECT count(*) FROM day_plan_assignments d JOIN residents r ON r.id = d.resident_id JOIN users u ON u.id = r.user_id WHERE u.email = 'a@example.com'`); n != 0 {
		t.Errorf("%d assignments stored for the away Resident", n)
	}

	app.Clock.Set(utc(5, 10, 0))
	app.RunAllocation(t)
	if got := mineCount(t, a); got == 0 {
		t.Errorf("the Resident has no Tasks the day after the period, want a plan")
	}
	wantPushes(t, app, ready+":a", ready+":b", ready+":b")
}

func TestPlanMeWhileAwayProposesNothingAndTakeFromThePoolStillWorks(t *testing.T) {
	t.Parallel()
	app, a, _ := awayPair(t)
	setAway(t, a, "2026-03-04", "2026-03-06")
	app.Clock.Set(utc(4, 10, 0))
	app.RunAllocation(t)

	if r := planMe(t, a); r.Status != http.StatusOK {
		t.Fatalf("POST /home/day-plan/me = %d %s, want 200", r.Status, r.Raw)
	}
	if got := mineCount(t, a); got != 0 {
		t.Errorf("PlanMe gave an away Resident %d Tasks, want none", got)
	}
	// Whatever b left in the pool can still be taken by a.
	pool := apitest.TaskList(t, apitest.DayPlan(t, a).Body["pool"])
	if len(pool) == 0 {
		t.Fatal("setup: the pool is empty")
	}
	apitest.MustAct(t, a, "take", pool[0]["id"].(string))
	if got := mineCount(t, a); got != 1 {
		t.Errorf("after take the away Resident holds %d Tasks, want 1", got)
	}
}

func TestEveryResidentAwayPlansNothingWithoutAnErrorOrAPush(t *testing.T) {
	t.Parallel()
	app, a, b := awayPair(t)
	setAway(t, a, "2026-03-04", "2026-03-05")
	setAway(t, b, "2026-03-04", "2026-03-05")

	app.Clock.Set(utc(4, 10, 0))
	if sum := app.RunAllocation(t); sum.Failed != 0 || sum.Rejected != 0 {
		t.Fatalf("summary = %+v, want no failure", sum)
	}
	wantPushes(t, app)
	if n := apitest.Count(t, app, `SELECT count(*) FROM day_plan_assignments`); n != 0 {
		t.Errorf("%d assignments, want none", n)
	}
}

func TestAnAwayResidentsResponsibleChoreWaitsInThePool(t *testing.T) {
	t.Parallel()
	app, a, b := awayPair(t)
	ownedChore(t, a, apitest.Chore("Owned", 7, 2, "normal", []string{}), a)
	setAway(t, a, "2026-03-04", "2026-03-04")

	app.Clock.Set(utc(4, 10, 0))
	app.RunAllocation(t)
	if tk := poolEntry(t, b, "Owned"); tk["reason"] != "waiting_for_responsible" {
		t.Errorf("pool entry = %v, want waiting_for_responsible", tk)
	}
	if holds(t, b, "Owned") {
		t.Error("the housemate was given the away Resident's Chore")
	}
}

func TestLoadStateLeavesOutAResidentAwayTodayAndGivesOthersTheirAwayDaysOfTheWeek(t *testing.T) {
	t.Parallel()
	app, a, b := awayPair(t)
	today := allocation.NewDate(2026, 3, 4)
	setAway(t, a, "2026-03-04", "2026-03-05")
	setAway(t, b, "2026-03-06", "2026-03-20") // upcoming: only days 2 to 6 of the week count

	s := loadStateAt(t, app, homeIDOf(t, a), today)
	if len(s.Residents) != 1 {
		t.Fatalf("Residents = %d, want only the one who is not away today", len(s.Residents))
	}
	got := residentOf(t, s, residentID(t, app, "b@example.com")).Away
	want := []allocation.Date{today + 2, today + 3, today + 4, today + 5, today + 6}
	if !slices.Equal(got, want) {
		t.Errorf("Away = %v, want %v", got, want)
	}
}

// The run keeps no Energy for an Away Resident, yet their day is a rest day.
func TestAnAwayResidentReadsARestDay(t *testing.T) {
	t.Parallel()
	app, a, _ := awayPair(t)
	setAway(t, a, "2026-03-04", "2026-03-04")
	app.Clock.Set(utc(4, 10, 0))
	app.RunAllocation(t)

	r := apitest.DayPlan(t, a)
	if r.Body["planned"] != true || r.Body["energy"] != float64(0) || r.Body["explanation"] == nil {
		t.Fatalf("body = %s, want Energy 0 and the rest explanation", r.Raw)
	}
}

func TestMarkingAwayFromTodayReturnsTheProposedTasksToThePool(t *testing.T) {
	t.Parallel()
	app, a, b := awayPair(t)
	// Essential Tasks go first, so each of the two surely holds their own.
	ownedChore(t, a, apitest.Chore("Owned", 7, 2, "essential", []string{}), a)
	ownedChore(t, a, apitest.Chore("Theirs", 7, 1, "essential", []string{}), b)
	app.Clock.Set(utc(4, 10, 0))
	app.RunAllocation(t)
	mine, theirs := apitest.MineOf(t, a), mineCount(t, b)
	if len(mine) < 3 || theirs == 0 || !holds(t, a, "Owned") {
		t.Fatalf("setup: a holds %d Tasks and b %d", len(mine), theirs)
	}
	done := mine[slices.IndexFunc(mine, func(tk map[string]any) bool { return tk["choreName"] != "Owned" })]
	apitest.MustAct(t, a, "complete", done["id"].(string))
	points := a.Get("/me/rank").Body["points"]

	setAway(t, a, "2026-03-04", "2026-03-06")

	r := apitest.DayPlan(t, a)
	if got := mineCount(t, a); got != 0 {
		t.Errorf("a still holds %d open Tasks: %s", got, r.Raw)
	}
	if r.Body["energy"] != float64(0) {
		t.Errorf("energy = %v, want the 0 of a rest day", r.Body["energy"])
	}
	if got := a.Get("/me/rank").Body["points"]; got != points || got == float64(0) {
		t.Errorf("points = %v, want the %v earned before leaving", got, points)
	}
	if got := mineCount(t, b); got != theirs {
		t.Errorf("b holds %d Tasks, want the same %d", got, theirs)
	}
	if tk := poolEntry(t, b, "Owned"); tk["reason"] != "waiting_for_responsible" {
		t.Errorf("pool entry = %v, want waiting_for_responsible", tk)
	}
	for _, tk := range mine {
		// Housemates never learn of the period, so a returned Task gives no reason.
		if tk["id"] != done["id"] && tk["choreName"] != "Owned" {
			if got, given := poolEntry(t, b, tk["choreName"].(string))["reason"]; given && got != "" {
				t.Errorf("%s has the reason %v, want none", tk["choreName"], got)
			}
		}
	}

	// Back the same day, the Tasks can be proposed again: they were not refused.
	apitest.ExpectStatus(t, a.Delete("/me/away"), http.StatusNoContent)
	planMe(t, a)
	if !holds(t, a, "Owned") {
		t.Errorf("back home, a was not proposed their Chore: %s", apitest.DayPlan(t, a).Raw)
	}
}

func TestMarkingAwayFromTodayKeepsATakenTask(t *testing.T) {
	t.Parallel()
	app, a, _ := awayPair(t)
	app.Clock.Set(utc(4, 10, 0))
	app.RunAllocation(t)
	before := apitest.MineOf(t, a)
	if len(before) < 2 {
		t.Fatalf("setup: a holds %d Tasks, want one to take and one left as proposed", len(before))
	}
	taken := before[0]["id"].(string)
	apitest.MustAct(t, a, "refuse", taken)
	apitest.MustAct(t, a, "take", taken)

	setAway(t, a, "2026-03-04", "2026-03-04")
	if mine := apitest.MineOf(t, a); len(mine) != 1 || mine[0]["id"] != taken {
		t.Errorf("a holds %v, want only the Task they took", mine)
	}
}

func TestMarkingAwayFromTomorrowKeepsTodaysTasks(t *testing.T) {
	t.Parallel()
	app, a, _ := awayPair(t)
	app.Clock.Set(utc(4, 10, 0))
	app.RunAllocation(t)
	before := mineCount(t, a)
	if before == 0 {
		t.Fatal("setup: a has no Tasks")
	}
	setAway(t, a, "2026-03-05", "2026-03-06")
	if got := mineCount(t, a); got != before {
		t.Errorf("a holds %d Tasks, want the same %d", got, before)
	}
}

// One partner cannot do a two-person Task alone, so it leaves both, as when it is refused.
func TestMarkingAwayFromTodayFreesTheTwoPersonPartner(t *testing.T) {
	t.Parallel()
	app, a, b := awayPair(t)
	apitest.CreateChore(t, a, apitest.WithField(apitest.Chore("Sofa", 7, 1, "essential", []string{}), "people", 2))
	app.Clock.Set(utc(4, 10, 0))
	app.RunAllocation(t)
	if !holds(t, a, "Sofa") || !holds(t, b, "Sofa") {
		t.Fatal("setup: the pair does not hold the two-person Task")
	}
	setAway(t, a, "2026-03-04", "2026-03-04")
	if holds(t, a, "Sofa") || holds(t, b, "Sofa") {
		t.Error("someone still holds the two-person Task")
	}
	if tk := poolEntry(t, b, "Sofa"); tk["reason"] != "two_person_deferred" {
		t.Errorf("pool entry = %v, want two_person_deferred", tk)
	}
}
