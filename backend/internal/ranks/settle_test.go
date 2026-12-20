package ranks_test

import (
	"context"
	"log/slog"
	"net/http"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/ranks"
)

// Days older than 30 are settled into rank_days by the Allocation tick (#1165).
// Day 34 of March is 3 April: its tick settles up to 4 March.

// earnedOnTheSecond is a Home where the Resident followed a Task on 2 March,
// and the clock is at 09:00 on 3 April, before that day's tick.
func earnedOnTheSecond(t *testing.T) (*apitest.App, *apitest.Client) {
	t.Helper()
	app, me := dailyHome(t)
	allocateOn(app, t, 2)
	apitest.MustAct(t, me, "complete", apitest.MineOf(t, me)[0]["id"].(string))
	app.Clock.Set(at(34, 9))
	return app, me
}

func settledDays(t *testing.T, app *apitest.App) int {
	t.Helper()
	return apitest.Count(t, app, `SELECT count(*) FROM rank_days`)
}

func TestSettlingADayDoesNotChangeTheTotal(t *testing.T) {
	t.Parallel()
	app, me := earnedOnTheSecond(t)
	wantPoints(t, me, 40)
	if n := settledDays(t, app); n != 0 {
		t.Fatalf("rows before the tick = %d", n)
	}
	app.RunAllocation(t)
	if n := settledDays(t, app); n != 3 { // 2, 3 and 4 March, facts or not
		t.Fatalf("rows after the tick = %d, want 3", n)
	}
	wantPoints(t, me, 40)
}

func TestDeletingAChoreAfterSettlingKeepsThePoints(t *testing.T) {
	t.Parallel()
	app, me := earnedOnTheSecond(t)
	app.RunAllocation(t)
	chore := me.Get("/home/chores").Body["chores"].([]any)[0].(map[string]any)["id"].(string)
	if r := me.Do(http.MethodDelete, "/home/chores/"+chore, nil, nil); r.Status >= 300 {
		t.Fatalf("delete chore = %d %s", r.Status, r.Raw)
	}
	wantPoints(t, me, 40)
}

func TestLeavingAHomeAfterSettlingKeepsThePoints(t *testing.T) {
	t.Parallel()
	app, me := earnedOnTheSecond(t)
	app.RunAllocation(t)
	apitest.ExpectStatus(t, apitest.LeaveHome(me), http.StatusNoContent)
	r := rankOf(t, me)
	if r.Body["points"] != 40.0 || r.Body["date"] != nil {
		t.Fatalf("after leaving = %s, want the settled 40 points and no date", r.Raw)
	}
}

func TestSettlingTwiceWritesOneRowPerUserAndDay(t *testing.T) {
	t.Parallel()
	app, _ := earnedOnTheSecond(t)
	app.RunAllocation(t)
	app.RunAllocation(t)
	if n := settledDays(t, app); n != 3 {
		t.Fatalf("rows after two ticks = %d, want 3", n)
	}
	// A later tick adds only the new days.
	app.Clock.Set(at(35, 9))
	app.RunAllocation(t)
	if n := settledDays(t, app); n != 4 {
		t.Fatalf("rows a day later = %d, want 4", n)
	}
}

// Not parallel: it changes a package variable, and Go holds the parallel tests
// back until every sequential one has finished.
func TestRetuningChangesOnlyUnsettledDays(t *testing.T) {
	app, me := dailyHome(t)
	allocateOn(app, t, 2)
	apitest.MustAct(t, me, "complete", apitest.MineOf(t, me)[0]["id"].(string))
	allocateOn(app, t, 33) // 2 April: settles 2 and 3 March
	apitest.MustAct(t, me, "complete", apitest.MineOf(t, me)[0]["id"].(string))
	allocateOn(app, t, 34)
	// 2 March paid 40; 2 April paid 40 plus the 20 rescue bonus.
	wantPoints(t, me, 100)

	was := ranks.PointsPerEffort
	ranks.PointsPerEffort = 20
	t.Cleanup(func() { ranks.PointsPerEffort = was })
	wantPoints(t, me, 140) // 2 March stays 40, 2 April now pays 80 plus 20
}

type panickingSettler struct{}

func (panickingSettler) Settle(context.Context, time.Time) error { panic("settle") }

type failingSettler struct{}

func (failingSettler) Settle(context.Context, time.Time) error { return context.DeadlineExceeded }

func TestASettleThatFailsOrPanicsLeavesTheTickAlone(t *testing.T) {
	t.Parallel()
	for name, s := range map[string]dayplan.Settler{"panic": panickingSettler{}, "error": failingSettler{}} {
		app, _ := dailyHome(t)
		app.Clock.Set(at(2, 7))
		p := dayplan.New(app.DB, allocation.Baseline{}, slog.New(slog.NewJSONHandler(app.Logs, nil)), dayplan.WithSettler(s))
		sum, err := p.RunDue(context.Background(), app.Clock.Now())
		if err != nil || sum != (dayplan.Summary{Due: 1, Planned: 1}) {
			t.Errorf("%s: summary %+v, err %v; want one Home planned", name, sum, err)
		}
	}
}

func TestMarkingATierSeenStoresTheHigherAndNeverMoreThanTheCurrent(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	app.Clock.Set(at(2, 9))
	me := apitest.HomeWithResident(t, app, "a@example.com")
	seen := func() any { return rankOf(t, me).Body["seenTier"] }
	post := func(tier string) apitest.Response { return me.Post("/me/rank/seen", map[string]any{"tier": tier}) }
	if seen() != "bronze" {
		t.Fatalf("a User who saw nothing reads %v", seen())
	}
	if r := post("silver"); r.Status != http.StatusConflict || r.Body["code"] != "tier_not_reached" {
		t.Fatalf("above the current tier = %d %s", r.Status, r.Raw)
	}
	if _, err := app.DB.Exec(context.Background(), `
		INSERT INTO rank_days (user_id, day, amount, points, tier, protected_until, empty_run)
		SELECT id, '2026-03-01', 0, 1200, 2, NULL, 0 FROM users`); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		tier string
		want int
		seen string
	}{
		{"silver", http.StatusNoContent, "silver"},
		{"gold", http.StatusNoContent, "gold"},
		{"silver", http.StatusNoContent, "gold"}, // never lowers
		{"diamond", http.StatusConflict, "gold"},
		{"mythic", http.StatusBadRequest, "gold"},
		{"", http.StatusBadRequest, "gold"},
	} {
		if r := post(c.tier); r.Status != c.want {
			t.Fatalf("POST %q = %d %s, want %d", c.tier, r.Status, r.Raw, c.want)
		}
		if got := seen(); got != c.seen {
			t.Fatalf("after %q seenTier = %v, want %v", c.tier, got, c.seen)
		}
	}
	apitest.ExpectStatus(t, me.Post("/me/rank/seen", map[string]any{"tier": "gold", "x": 1}), http.StatusBadRequest)
}
