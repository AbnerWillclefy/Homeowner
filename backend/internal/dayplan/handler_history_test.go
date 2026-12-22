package dayplan_test

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// A Resident's Energy comes from what they did in the last 4 weeks, not from a
// Check-in (#1186). Tuesday is 3 March 2026; the four Tuesdays before are 24
// and 17 February, 10 and 3 February.

func day(month time.Month, d, hour int) time.Time {
	return time.Date(2026, month, d, hour, 0, 0, 0, time.UTC)
}

var lastFourTuesdays = []string{"2026-02-03", "2026-02-10", "2026-02-17", "2026-02-24"}

// historyHome is a Home made on 1 February, so every Tuesday of the window
// falls after its Residents joined. The clock is left on Tuesday 3 March, 06:00.
func historyHome(t *testing.T, emails ...string) (*apitest.App, []*apitest.Client) {
	t.Helper()
	app := apitest.Start(t)
	app.Clock.Set(day(time.February, 1, 9))
	first := apitest.HomeWithResident(t, app, emails[0])
	clients := []*apitest.Client{first}
	for _, e := range emails[1:] {
		clients = append(clients, apitest.ExtraResident(t, app, first, e))
	}
	for _, c := range clients {
		apitest.SetBaseline(t, c, map[string]any{"tuesday": 5})
	}
	app.Clock.Set(day(time.March, 3, 6))
	return app, clients
}

// recordOn records a Completion of a new Chore of the given Effort and number
// of people on the date.
func recordOn(t *testing.T, c *apitest.Client, name string, effort int, on string, who ...string) {
	t.Helper()
	body := apitest.Chore(name, 7, effort, "normal", []string{})
	body["people"] = len(who)
	r := record(c, apitest.CreateChore(t, c, body), on, who...)
	if r.Status != http.StatusCreated {
		t.Fatalf("record %s on %s = %d %s", name, on, r.Status, r.Raw)
	}
}

func energyAfterPlan(t *testing.T, app *apitest.App, c *apitest.Client) float64 {
	t.Helper()
	app.Clock.Set(day(time.March, 3, 7))
	app.RunAllocation(t)
	return apitest.DayPlan(t, c).Body["energy"].(float64)
}

func TestEnergyIsTheMeanOfTheLastFourSameWeekdaysCappedAtTheBaseline(t *testing.T) {
	t.Parallel()
	app, cs := historyHome(t, "a@example.com")
	a := cs[0]
	me := apitest.ResidentID(t, a)
	for i, effort := range []int{2, 3, 3, 3} {
		recordOn(t, a, fmt.Sprintf("Chore %d", i), effort, lastFourTuesdays[i], me)
	}
	// Today's own Completion is not history.
	recordOn(t, a, "Today", 5, "2026-03-03", me)
	if got := energyAfterPlan(t, app, a); got != 3 { // 2.75 rounded up
		t.Fatalf("energy = %v, want 3", got)
	}
}

func TestAResidentWithNoHistoryPlansFromTheBaseline(t *testing.T) {
	t.Parallel()
	app, cs := historyHome(t, "a@example.com", "b@example.com")
	a, b := cs[0], cs[1]
	recordOn(t, a, "Dishes", 2, "2026-02-24", apitest.ResidentID(t, a))
	if got := energyAfterPlan(t, app, b); got != 5 {
		t.Fatalf("B (nothing done) energy = %v, want the Baseline 5", got)
	}
}

func TestATwoPersonCompletionCountsItsFullEffortForBothPartners(t *testing.T) {
	t.Parallel()
	app, cs := historyHome(t, "a@example.com", "b@example.com")
	a, b := cs[0], cs[1]
	ids := []string{apitest.ResidentID(t, a), apitest.ResidentID(t, b)}
	for i, on := range lastFourTuesdays {
		recordOn(t, a, fmt.Sprintf("Carry %d", i), 4, on, ids...)
	}
	if got := energyAfterPlan(t, app, b); got != 4 {
		t.Fatalf("B energy = %v, want 4", got)
	}
	if got := apitest.DayPlan(t, a).Body["energy"]; got != float64(4) {
		t.Fatalf("A energy = %v, want 4", got)
	}
}

func TestTheHomesMostCompletedCategoryIsPlannedFirst(t *testing.T) {
	t.Parallel()
	app, cs := historyHome(t, "a@example.com")
	a := cs[0]
	apitest.SetBaseline(t, a, map[string]any{"tuesday": 1})
	me := apitest.ResidentID(t, a)
	// The Home did the bathroom twice and the kitchen once, on days that are not
	// Tuesday, so the Resident's Tuesday Energy stays at the 1 the Floor gives.
	for i, c := range []struct{ name, category, on string }{
		{"Past tub", "bathroom", "2026-02-25"}, {"Past mop", "bathroom", "2026-02-26"}, {"Past pan", "kitchen", "2026-02-27"},
	} {
		body := apitest.WithField(apitest.Chore(fmt.Sprintf("%s %d", c.name, i), 30, 1, "normal", []string{}), "category", c.category)
		if r := record(a, apitest.CreateChore(t, a, body), c.on, me); r.Status != http.StatusCreated {
			t.Fatalf("record %s = %d %s", c.name, r.Status, r.Raw)
		}
	}
	// The Category outranks Importance, so only its history puts the less
	// important tub before the sink.
	apitest.CreateChore(t, a, apitest.WithField(apitest.Chore("Sink", 1, 1, "normal", []string{}), "category", "kitchen"))
	apitest.CreateChore(t, a, apitest.WithField(apitest.Chore("Tub", 1, 1, "nice_to_have", []string{}), "category", "bathroom"))
	energyAfterPlan(t, app, a)
	if got := names(apitest.MineOf(t, a)); len(got) != 1 || got[0] != "Tub" {
		t.Fatalf("mine = %v, want only Tub", got)
	}
}

func TestACheckInNoLongerChangesEnergyOrBlocksATask(t *testing.T) {
	t.Parallel()
	app := startApp(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")
	apitest.SetBaseline(t, me, map[string]any{"monday": 6})
	app.Clock.Set(apitest.MondayAt(6))
	apitest.CreateChore(t, me, apitest.Chore("Lift", 1, 2, "essential", []string{"heavy_lifting"}))
	apitest.CreateChore(t, me, apitest.Chore("Dust", 1, 2, "normal", []string{}))
	apitest.CheckIn(t, me, "drained", "heavy_lifting")
	app.Clock.Set(apitest.MondayAt(7))
	app.RunAllocation(t)
	r := apitest.DayPlan(t, me)
	if got := names(apitest.TaskList(t, r.Body["mine"])); len(got) != 2 || r.Body["energy"] != float64(6) {
		t.Fatalf("mine = %v energy = %v, want both Tasks on the Baseline 6", got, r.Body["energy"])
	}
}

// A Task overdue by 11 days waits in the pool until the Resident's highest
// Energy day of the next 7, then is proposed alone (#1157).
func TestAnOverdueTaskIsProposedAloneOnTheHighestEnergyDay(t *testing.T) {
	t.Parallel()
	app := startApp(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")
	apitest.SetBaseline(t, me, map[string]any{"sunday": 2, "monday": 2, "tuesday": 2, "wednesday": 2, "thursday": 6, "friday": 2, "saturday": 2})
	app.Clock.Set(apitest.MondayAt(6))
	apitest.CreateChore(t, me, apitest.Chore("Old", 30, 4, "normal", []string{}))
	apitest.CreateChore(t, me, apitest.Chore("Small", 30, 1, "normal", []string{}))
	overdue(t, app, me, "Old") // 11 days past its window on Monday

	for _, d := range []int{0, 1, 2} { // Monday to Wednesday
		app.Clock.Set(apitest.MondayAt(7).AddDate(0, 0, d))
		app.RunAllocation(t)
		r := apitest.DayPlan(t, me)
		if reasonOf(apitest.TaskList(t, r.Body["pool"]), "Old") != "awaiting_rescue" {
			t.Fatalf("day %d: %s", d, r.Raw)
		}
	}
	app.Clock.Set(apitest.MondayAt(7).AddDate(0, 0, 3)) // Thursday
	app.RunAllocation(t)
	r := apitest.DayPlan(t, me)
	mine := apitest.TaskList(t, r.Body["mine"])
	if r.Body["rejected"] != false || len(mine) != 1 || mine[0]["choreName"] != "Old" || reasonOf(mine, "Old") != "rescue_day" {
		t.Fatalf("Thursday: %s", r.Raw)
	}
}

// A done Task keeps the Effort it had when it was done (the Refresh rewrites
// only open Tasks), so history can read tasks.current_effort.
func TestACompletedTasksEffortIsNotRewrittenByALaterRefresh(t *testing.T) {
	t.Parallel()
	app := startApp(t)
	me := apitest.HomeWithResident(t, app, "a@example.com")
	apitest.SetBaseline(t, me, map[string]any{"monday": 5, "tuesday": 5})
	app.Clock.Set(apitest.MondayAt(6))
	id := apitest.CreateChore(t, me, apitest.Recurring("Bath", 1, 1, true))
	apitest.Pool(t, me) // opens the Task at its base Effort
	app.Clock.Set(apitest.MondayAt(7))
	app.RunAllocation(t)
	apitest.MustAct(t, me, "complete", apitest.IDOf(t, apitest.MineOf(t, me), "Bath"))
	effort := func() int {
		return apitest.Count(t, app, `SELECT t.current_effort FROM tasks t WHERE t.chore_id = $1 AND t.status = 'done'`, id)
	}
	before := effort()

	app.Clock.Set(apitest.MondayAt(7).AddDate(0, 0, 1))
	apitest.Pool(t, me) // the Refresh of the next day
	if got := effort(); got != before {
		t.Fatalf("done Task's Effort = %d, was %d", got, before)
	}
}

func TestAResidentWhoJoinedMidWindowIsNotAveragedAsZeroBeforeJoining(t *testing.T) {
	t.Parallel()
	app, cs := historyHome(t, "a@example.com")
	app.Clock.Set(day(time.February, 18, 9))
	b := apitest.ExtraResident(t, app, cs[0], "b@example.com")
	apitest.SetBaseline(t, b, map[string]any{"tuesday": 5})
	app.Clock.Set(day(time.March, 3, 6))
	recordOn(t, b, "Dishes", 4, "2026-02-24", apitest.ResidentID(t, b))
	if got := energyAfterPlan(t, app, b); got != 4 {
		t.Fatalf("energy = %v, want 4 (the 3 Tuesdays before joining are skipped, not 0)", got)
	}
}
