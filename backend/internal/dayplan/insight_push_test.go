package dayplan_test

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/insight"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/nudge"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// The weekly_insight push (#1177), through the API seam: the Allocation tick,
// the fake model and the fake push sender.

const weekly = "weekly_insight"

func insightPushHome(t *testing.T) insightHome {
	t.Helper()
	h := newInsightHome(t, apitest.WithPush("k"))
	subscribe(t, h.a, "a")
	subscribe(t, h.b, "b") // Carla has no device
	return h
}

func weeklyPushes(app *apitest.App) []string {
	var out []string
	for _, p := range pushes(app) {
		if strings.HasPrefix(p, weekly+":") {
			out = append(out, p)
		}
	}
	return out
}

func weeklyRows(t *testing.T, app *apitest.App) int {
	t.Helper()
	return apitest.Count(t, app, `SELECT count(*) FROM nudges WHERE kind = 'weekly_insight'`)
}

func TestAMondayTickPushesTheWeeklyInsightOncePerResidentWithADevice(t *testing.T) {
	t.Parallel()
	h := insightPushHome(t)
	h.app.Clock.Set(atMonday(7, 0))
	h.app.RunAllocation(t)
	if got, want := weeklyPushes(h.app), []string{weekly + ":a", weekly + ":b"}; !slices.Equal(got, want) {
		t.Fatalf("weekly pushes = %v, want %v", got, want)
	}
	if got := pushes(h.app); !slices.Contains(got, ready+":a") {
		t.Errorf("pushes = %v, want the Day Plan push unchanged", got)
	}
	for _, s := range h.app.Push.Sent() {
		if s.Payload.Kind != weekly {
			continue
		}
		for _, f := range []string{s.Payload.Title, s.Payload.Body, s.Payload.URL} {
			if strings.Contains(f, "dishes") || strings.Contains(f, "louça") || strings.Contains(f, "floors") {
				t.Errorf("payload %q carries insight text", f)
			}
		}
	}
	if got := weeklyRows(t, h.app); got != 2 {
		t.Errorf("ledger rows = %d, want 2 (Carla has no device, so no claim)", got)
	}
	// The admin overview counts a push on its local_date, so that is the tick's Monday.
	if got := apitest.Count(t, h.app, `SELECT count(*) FROM nudges WHERE kind = 'weekly_insight' AND local_date = $1::date`, atMonday(7, 0).Format("2006-01-02")); got != 2 {
		t.Errorf("ledger rows dated the tick's Monday = %d, want 2", got)
	}
}

func TestASecondTickOrANewDeviceSendsNoSecondWeeklyInsightPush(t *testing.T) {
	t.Parallel()
	h := insightPushHome(t)
	h.app.Clock.Set(atMonday(7, 0))
	h.app.RunAllocation(t)
	subscribe(t, h.a, "a2")
	h.app.Clock.Set(atMonday(7, 15))
	h.app.RunAllocation(t)
	// The 07:15 tick stores nothing, so ask the nudger again for the stored insights.
	rows, err := h.app.DB.Query(context.Background(), `
		SELECT w.resident_id, r.home_id, w.week_start FROM weekly_insights w JOIN residents r ON r.id = w.resident_id`)
	if err != nil {
		t.Fatal(err)
	}
	var stored []insight.Stored
	for rows.Next() {
		var s insight.Stored
		var d time.Time
		if err := rows.Scan(&s.ResidentID, &s.HomeID, &d); err != nil {
			t.Fatal(err)
		}
		s.WeekStart = allocation.NewDate(d.Year(), d.Month(), d.Day())
		stored = append(stored, s)
	}
	rows.Close()
	if len(stored) == 0 {
		t.Fatal("no stored insights to repeat")
	}
	nudge.New(h.app.DB, h.app.Push, slog.New(slog.NewJSONHandler(io.Discard, nil))).WeeklyInsightReady(context.Background(), stored, atMonday(7, 15))
	if got := len(weeklyPushes(h.app)); got != 2 {
		t.Errorf("weekly pushes = %d, want 2", got)
	}
}

func TestNoWeeklyInsightPushWhenNoInsightIsStored(t *testing.T) {
	t.Parallel()
	for name, arrange := range map[string]func(h insightHome){
		"the model answers invalid": func(h insightHome) { h.fake.Answer(`{"summary_en_US":""}`) },
		"the model fails":           func(h insightHome) { h.fake.Fail(errors.New("503 overloaded")) },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			h := insightPushHome(t)
			arrange(h)
			h.app.Clock.Set(atMonday(7, 0))
			h.app.RunAllocation(t)
			if got := weeklyPushes(h.app); len(got) != 0 {
				t.Errorf("weekly pushes = %v, want none", got)
			}
			if got := weeklyRows(t, h.app); got != 0 {
				t.Errorf("ledger rows = %d, want 0", got)
			}
		})
	}
}

// countingNudger records how often the weekly insight push is asked for.
type countingNudger struct {
	stubNudger
	weekly int
}

func (c *countingNudger) WeeklyInsightReady(context.Context, []insight.Stored, time.Time) { c.weekly++ }

func TestReplanHomeNeverAsksForAWeeklyInsightPush(t *testing.T) {
	app := apitest.Start(t, apitest.WithPush("k"))
	pair(t, app)
	n := &countingNudger{}
	planner := dayplan.New(app.DB, allocation.Baseline{}, slog.New(slog.NewJSONHandler(io.Discard, nil)),
		dayplan.WithNudger(n))
	var id string
	if err := app.DB.QueryRow(context.Background(), `SELECT id FROM homes LIMIT 1`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if _, err := planner.ReplanHome(context.Background(), id, app.Clock.Now()); err != nil {
		t.Fatal(err)
	}
	if n.weekly != 0 {
		t.Errorf("WeeklyInsightReady calls = %d, want 0", n.weekly)
	}
}
