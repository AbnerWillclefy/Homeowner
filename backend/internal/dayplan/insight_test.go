package dayplan_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/insight"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// The weekly insight step of the Allocation job (ADR 0041, #1175), through the
// API seam with a fake model. The week read is Monday 23 February to Sunday 1
// March 2026; the tick under test is Monday 2 March.

const goodInsight = `{"summary_en_US":"You did the dishes.","summary_pt_BR":"Você lavou a louça.","recommendation_en_US":"Try the floors early.","recommendation_pt_BR":"Tente o chão cedo."}`

// insightHome is Ana, Bruno and Carla (named, with distinct Energy) who planned
// Tuesday 24 February, each of Ana and Bruno finishing a Task. The model fake is
// plugged in and answers goodInsight; the clock is left on that Tuesday.
type insightHome struct {
	app     *apitest.App
	a, b, c *apitest.Client
	fake    *llmalloc.FakeClient
}

func atTuesday(hour int) time.Time { return apitest.MondayAt(hour).AddDate(0, 0, -6) }

func atMonday(hour, min int) time.Time {
	return apitest.MondayAt(hour).Add(time.Duration(min) * time.Minute)
}

func setName(t *testing.T, c *apitest.Client, name string) {
	t.Helper()
	apitest.ExpectStatus(t, c.Put("/me/name", map[string]any{"name": name}), 200)
}

func newInsightHome(t *testing.T, opts ...apitest.Option) insightHome {
	t.Helper()
	app := apitest.Start(t, opts...)
	app.Clock.Set(atTuesday(6))
	a := apitest.HomeWithResident(t, app, "ana@example.com")
	b := apitest.ExtraResident(t, app, a, "bruno.secret@example.com")
	c := apitest.ExtraResident(t, app, a, "carla.secret@example.com")
	for c, v := range map[*apitest.Client][2]any{a: {"Ana", 4}, b: {"Bruno", 17}, c: {"Carla", 13}} {
		setName(t, c, v[0].(string))
		apitest.SetBaseline(t, c, map[string]any{"tuesday": v[1], "monday": v[1]})
	}
	for _, n := range []string{"One", "Two", "Three", "Four", "Five", "Six"} {
		apitest.CreateChore(t, a, apitest.Chore(n, 7, 2, "normal", []string{}))
	}
	app.Clock.Set(atTuesday(7))
	app.RunAllocation(t)
	done := 0
	for _, who := range []*apitest.Client{a, b, c} {
		if mine := apitest.MineOf(t, who); len(mine) > 0 {
			apitest.MustAct(t, who, "complete", mine[0]["id"].(string))
			done++
		}
	}
	if done == 0 {
		t.Fatal("setup: nothing planned")
	}
	h := insightHome{app: app, a: a, b: b, c: c, fake: llmalloc.NewFakeClient()}
	h.fake.Answer(goodInsight)
	app.UseInsighter(h.fake, 0)
	return h
}

func insightRows(t *testing.T, app *apitest.App) int {
	t.Helper()
	return apitest.Count(t, app, `SELECT count(*) FROM weekly_insights`)
}

func storedInsights(t *testing.T, app *apitest.App) int {
	t.Helper()
	return apitest.Count(t, app, `SELECT count(*) FROM weekly_insights WHERE summary_en IS NOT NULL`)
}

func insightEvents(t *testing.T, app *apitest.App, outcome string) int {
	t.Helper()
	return apitest.Count(t, app, `SELECT count(*) FROM llm_call_events WHERE service = 'insight' AND outcome = $1`, outcome)
}

func TestInsightsAreDueOnAMondayAtTheAllocationTimeOnly(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name  string
		at    time.Time
		calls int
	}{
		{"Sunday at the time", atMonday(7, 0).AddDate(0, 0, -1), 0},
		{"Tuesday at the time", atMonday(7, 0).AddDate(0, 0, 1), 0},
		{"Monday a minute before", atMonday(6, 59), 0},
		{"Monday at the time", atMonday(7, 0), 3},
		{"Monday late in the day", atMonday(22, 0), 3},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			h := newInsightHome(t)
			h.app.Clock.Set(tc.at)
			h.app.RunAllocation(t)
			if got := h.fake.Calls(); got != tc.calls {
				t.Errorf("model calls = %d, want %d", got, tc.calls)
			}
			if got := insightRows(t, h.app); got != tc.calls {
				t.Errorf("insight rows = %d, want %d", got, tc.calls)
			}
		})
	}
}

func TestAnInsightIsStoredInBothLocalesWithItsEvent(t *testing.T) {
	t.Parallel()
	h := newInsightHome(t)
	h.app.Clock.Set(atMonday(7, 0))
	h.app.RunAllocation(t)

	var se, sp, re, rp string
	var week time.Time
	err := h.app.DB.QueryRow(context.Background(), `
		SELECT w.summary_en, w.summary_pt, w.recommendation_en, w.recommendation_pt, w.week_start
		FROM weekly_insights w JOIN residents r ON r.id = w.resident_id JOIN users u ON u.id = r.user_id
		WHERE u.email = 'ana@example.com' AND w.dismissed_at IS NULL`).Scan(&se, &sp, &re, &rp, &week)
	if err != nil {
		t.Fatal(err)
	}
	if se != "You did the dishes." || sp != "Você lavou a louça." || re != "Try the floors early." || rp != "Tente o chão cedo." ||
		week.Format("2006-01-02") != "2026-02-23" {
		t.Errorf("stored %q %q %q %q for the week of %v", se, sp, re, rp, week)
	}
	if n := insightEvents(t, h.app, "accepted"); n != 3 {
		t.Fatalf("accepted events = %d, want 3", n)
	}
	var in, out, cost, sent, kept int
	var date time.Time
	var run *string
	err = h.app.DB.QueryRow(context.Background(), `
		SELECT input_tokens, output_tokens, est_cost_micros, items_sent, items_accepted, local_date, run_id::text
		FROM llm_call_events WHERE service = 'insight' LIMIT 1`).Scan(&in, &out, &cost, &sent, &kept, &date, &run)
	if err != nil {
		t.Fatal(err)
	}
	if in != 1000 || out != 200 || cost <= 0 || sent != 1 || kept != 1 || date.Format("2006-01-02") != "2026-03-02" || run != nil {
		t.Errorf("event = tokens %d/%d cost %d sent %d kept %d date %v run %v", in, out, cost, sent, kept, date, run)
	}
	// The event is numbers and fixed words: the stored text is nowhere in it.
	var leaked int
	if err := h.app.DB.QueryRow(context.Background(),
		`SELECT count(*) FROM llm_call_events e WHERE row_to_json(e)::text ILIKE '%dishes%'`).Scan(&leaked); err != nil || leaked != 0 {
		t.Errorf("event rows holding the text = %d (%v)", leaked, err)
	}
}

func TestAHomePlannedEarlyOrRejectedStillGetsInsights(t *testing.T) {
	t.Parallel()
	t.Run("planned right away", func(t *testing.T) {
		t.Parallel()
		h := newInsightHome(t)
		h.app.Clock.Set(atMonday(6, 30))
		if r := planMe(t, h.a); r.Status != 200 {
			t.Fatalf("POST /home/day-plan/me = %d %s", r.Status, r.Raw)
		}
		h.app.Clock.Set(atMonday(7, 0))
		if sum := h.app.RunAllocation(t); sum.Due != 0 {
			t.Fatalf("the Home was due: %+v", sum)
		}
		if got := h.fake.Calls(); got != 3 {
			t.Errorf("model calls = %d, want 3", got)
		}
	})
	t.Run("rejected run", func(t *testing.T) {
		t.Parallel()
		h := newInsightHome(t)
		for _, c := range []*apitest.Client{h.a, h.b, h.c} {
			apitest.SetBaseline(t, c, map[string]any{"monday": 0}) // no Energy: overEnergy breaks a rule
		}
		h.app.UseAllocator(overEnergy{})
		h.app.Clock.Set(atMonday(7, 0))
		if sum := h.app.RunAllocation(t); sum.Rejected != 1 {
			t.Fatalf("setup: %+v", sum)
		}
		if got := h.fake.Calls(); got != 3 {
			t.Errorf("model calls = %d, want 3", got)
		}
	})
}

func TestAnInsightIsAskedOncePerResidentAndWeek(t *testing.T) {
	t.Parallel()
	h := newInsightHome(t)
	h.app.Clock.Set(atMonday(7, 0))
	h.app.RunAllocation(t)
	h.app.Clock.Set(atMonday(7, 15))
	h.app.RunAllocation(t)
	if got := h.fake.Calls(); got != 3 {
		t.Errorf("model calls over two ticks = %d, want 3", got)
	}
}

func TestAFailedAttemptIsNotRetriedTheSameWeek(t *testing.T) {
	t.Parallel()
	h := newInsightHome(t)
	h.fake.Fail(errors.New("503 overloaded"))
	h.app.Clock.Set(atMonday(7, 0))
	h.app.RunAllocation(t)
	h.fake.Answer(goodInsight)
	h.app.Clock.Set(atMonday(7, 15))
	h.app.RunAllocation(t)
	if got := h.fake.Calls(); got != 3 {
		t.Errorf("model calls = %d, want 3 (no retry)", got)
	}
	if insightRows(t, h.app) != 3 || storedInsights(t, h.app) != 0 {
		t.Errorf("rows = %d with text %d, want 3 rows of null text", insightRows(t, h.app), storedInsights(t, h.app))
	}
}

func TestAResidentWithNothingInTheWeekIsNotClaimed(t *testing.T) {
	t.Parallel()
	h := newInsightHome(t)
	h.app.Clock.Set(atMonday(6, 0))
	apitest.ExtraResident(t, h.app, h.a, "dora@example.com") // joined after the week
	h.app.Clock.Set(atMonday(7, 0))
	h.app.RunAllocation(t)
	if got := h.fake.Calls(); got != 3 {
		t.Errorf("model calls = %d, want 3 (not the new Resident)", got)
	}
	if got := insightRows(t, h.app); got != 3 {
		t.Errorf("insight rows = %d, want 3", got)
	}
}

func TestASpentBudgetLeavesTheRestForTheNextTick(t *testing.T) {
	t.Parallel()
	t.Run("nothing claimed when the budget is spent at once", func(t *testing.T) {
		t.Parallel()
		h := newInsightHome(t)
		h.app.UseInsighter(h.fake, time.Nanosecond)
		h.app.Clock.Set(atMonday(7, 0))
		h.app.RunAllocation(t)
		if h.fake.Calls() != 0 || insightRows(t, h.app) != 0 {
			t.Errorf("calls = %d, rows = %d, want none", h.fake.Calls(), insightRows(t, h.app))
		}
		if n := insightEvents(t, h.app, "skipped_budget"); n != 1 {
			t.Errorf("skipped_budget events = %d, want 1", n)
		}
		h.app.UseInsighter(h.fake, 0)
		h.app.Clock.Set(atMonday(7, 15))
		h.app.RunAllocation(t)
		if storedInsights(t, h.app) != 3 {
			t.Errorf("stored = %d, want 3 the next tick", storedInsights(t, h.app))
		}
	})
	t.Run("an idle Resident listed first stops the loop before any Resident who worked", func(t *testing.T) {
		t.Parallel()
		h := newInsightHome(t)
		h.app.Clock.Set(atMonday(6, 0))
		apitest.ExtraResident(t, h.app, h.a, "dora@example.com") // joined after the week
		if _, err := h.app.DB.Exec(context.Background(), `UPDATE residents SET created_at = created_at - interval '30 days' WHERE id = (SELECT id FROM residents ORDER BY created_at DESC, id DESC LIMIT 1)`); err != nil {
			t.Fatal(err)
		}
		h.app.UseInsighter(h.fake, time.Nanosecond)
		h.app.Clock.Set(atMonday(7, 0))
		h.app.RunAllocation(t)
		if h.fake.Calls() != 0 || insightRows(t, h.app) != 0 {
			t.Errorf("calls = %d, rows = %d, want none", h.fake.Calls(), insightRows(t, h.app))
		}
		if n := insightEvents(t, h.app, "skipped_budget"); n != 0 {
			t.Errorf("skipped_budget events = %d, want 0 (the loop stopped at the idle Resident)", n)
		}
	})
	t.Run("a call that eats the budget leaves the others unclaimed", func(t *testing.T) {
		t.Parallel()
		h := newInsightHome(t)
		h.fake.Block()
		h.app.UseInsighter(h.fake, 100*time.Millisecond)
		h.app.Clock.Set(atMonday(7, 0))
		h.app.RunAllocation(t)
		if got := insightRows(t, h.app); got != 1 {
			t.Fatalf("rows after the first tick = %d, want 1 (the one that was asked)", got)
		}
		if insightEvents(t, h.app, "timeout") != 1 || insightEvents(t, h.app, "skipped_budget") != 1 {
			t.Errorf("events: timeout %d, skipped_budget %d, want 1 and 1", insightEvents(t, h.app, "timeout"), insightEvents(t, h.app, "skipped_budget"))
		}

		h.fake.Answer(goodInsight)
		h.app.UseInsighter(h.fake, 0)
		h.app.Clock.Set(atMonday(7, 15))
		h.app.RunAllocation(t)
		if got := h.fake.Calls(); got != 3 {
			t.Errorf("model calls over both ticks = %d, want 3 (nobody asked twice)", got)
		}
		if insightRows(t, h.app) != 3 || storedInsights(t, h.app) != 2 {
			t.Errorf("rows = %d, stored = %d, want 3 and 2 (the timed-out one stays empty)", insightRows(t, h.app), storedInsights(t, h.app))
		}
	})
}

func TestInvalidInsightsStoreNothingAndAreNotRetried(t *testing.T) {
	t.Parallel()
	with := func(key, value string) string {
		var m map[string]any
		_ = json.Unmarshal([]byte(goodInsight), &m)
		m[key] = value
		b, _ := json.Marshal(m)
		return string(b)
	}
	without := func(key string) string {
		var m map[string]any
		_ = json.Unmarshal([]byte(goodInsight), &m)
		delete(m, key)
		b, _ := json.Marshal(m)
		return string(b)
	}
	for name, answer := range map[string]string{
		"a 281 character summary":        with("summary_en_US", strings.Repeat("a", 281)),
		"a 201 character recommendation": with("recommendation_pt_BR", strings.Repeat("a", 201)),
		"a missing locale":               without("summary_pt_BR"),
		"an empty locale":                with("recommendation_en_US", ""),
		"markup":                         with("summary_en_US", "Do <b>this</b>"),
		"a link":                         with("recommendation_en_US", "See https://example.com"),
		"a newline":                      with("summary_pt_BR", "um\ndois"),
		"an extra field":                 strings.Replace(goodInsight, "}", `,"extra":"x"}`, 1),
		"two answers":                    goodInsight + goodInsight,
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			h := newInsightHome(t)
			h.fake.Answer(answer)
			h.app.Clock.Set(atMonday(7, 0))
			h.app.RunAllocation(t)
			h.app.Clock.Set(atMonday(7, 15))
			h.app.RunAllocation(t)
			if storedInsights(t, h.app) != 0 || insightRows(t, h.app) != 3 {
				t.Errorf("rows = %d, with text = %d, want 3 and 0", insightRows(t, h.app), storedInsights(t, h.app))
			}
			if n := insightEvents(t, h.app, "invalid_response"); n != 3 || h.fake.Calls() != 3 {
				t.Errorf("invalid_response events = %d, calls = %d, want 3 and 3", n, h.fake.Calls())
			}
		})
	}
}

// panicInsights is an Insights that panics.
type panicInsights struct{}

func (panicInsights) WriteDue(context.Context, []insight.Home, time.Time, time.Time) []insight.Stored {
	panic("boom")
}

func TestAnInsightFailureNeverChangesThePlanningOrThePush(t *testing.T) {
	t.Parallel()
	for name, arrange := range map[string]func(h insightHome){
		"the model fails": func(h insightHome) { h.fake.Fail(errors.New("503 overloaded")) },
		"the model blocks": func(h insightHome) {
			h.fake.Block()
			h.app.UseLLM(1, 50*time.Millisecond)
			h.app.UseInsighter(h.fake, 0)
		},
		"the step panics":    func(h insightHome) { h.app.UseInsights(panicInsights{}, 0) },
		"the database fails": func(h insightHome) { mustExec(t, h.app, `ALTER TABLE weekly_insights RENAME TO weekly_insights_gone`) },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			h := newInsightHome(t, apitest.WithPush("k"))
			subscribe(t, h.a, "a")
			arrange(h)
			h.app.Clock.Set(atMonday(7, 0))
			sum := h.app.RunAllocation(t)
			if sum.Due != 1 || sum.Planned != 1 || sum.Failed != 0 {
				t.Errorf("summary = %+v, want the Home planned", sum)
			}
			if apitest.DayPlan(t, h.a).Body["planned"] != true {
				t.Error("no Day Plan stored")
			}
			if got := pushes(h.app); !slices.Contains(got, ready+":a") {
				t.Errorf("pushes = %v, want Day Plan ready", got)
			}
		})
	}
}

func mustExec(t *testing.T, app *apitest.App, sql string) {
	t.Helper()
	if _, err := app.DB.Exec(context.Background(), sql); err != nil {
		t.Fatal(err)
	}
}

func TestInsightFailuresAreLoggedByIdWithoutText(t *testing.T) {
	t.Parallel()
	for reason, arrange := range map[string]func(h insightHome){
		"insight_llm_error":            func(h insightHome) { h.fake.Fail(errors.New("503 overloaded")) },
		"insight_llm_invalid_response": func(h insightHome) { h.fake.Answer(`{"nope":1}`) },
		"insight_llm_timeout": func(h insightHome) {
			h.fake.Block()
			h.app.UseLLM(1, 20*time.Millisecond)
			h.app.UseInsighter(h.fake, 0)
		},
		"insight_budget_spent": func(h insightHome) { h.app.UseInsighter(h.fake, time.Nanosecond) },
		"insight_db_error":     func(h insightHome) { mustExec(t, h.app, `ALTER TABLE weekly_insights RENAME TO weekly_insights_gone`) },
	} {
		t.Run(reason, func(t *testing.T) {
			t.Parallel()
			h := newInsightHome(t)
			arrange(h)
			h.app.Clock.Set(atMonday(7, 0))
			h.app.RunAllocation(t)
			if !h.app.Logs.Contains(reason) {
				t.Errorf("log has no %q: %s", reason, h.app.Logs.String())
			}
			for _, secret := range []string{"Ana", "Bruno", "One", "dishes", "ana@example.com"} {
				if h.app.Logs.Contains(secret) {
					t.Errorf("log holds %q", secret)
				}
			}
		})
	}
}

func TestWithTheLLMOffNoInsightIsWritten(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	app.Clock.Set(atTuesday(6))
	a := apitest.HomeWithResident(t, app, "ana@example.com")
	apitest.SetBaseline(t, a, map[string]any{"tuesday": 4, "monday": 4})
	apitest.CreateChore(t, a, apitest.Chore("One", 7, 2, "normal", []string{}))
	app.Clock.Set(atTuesday(7))
	app.RunAllocation(t)
	app.Clock.Set(atMonday(7, 0))
	app.RunAllocation(t)
	if insightRows(t, app) != 0 || apitest.Count(t, app, `SELECT count(*) FROM llm_call_events`) != 0 {
		t.Error("the step ran with no insight writer")
	}
}

func TestInsightsDoNotUseThePerHomeDailyPlanningCap(t *testing.T) {
	t.Parallel()
	h := newInsightHome(t)
	expl := llmalloc.NewFakeClient()
	expl.Fail(errors.New("503 overloaded"))
	h.app.UseLLM(1, time.Second)
	h.app.UseExplainer(llmalloc.NewExplainer(expl), 0)
	h.app.UseInsighter(h.fake, 0)
	h.app.Clock.Set(atMonday(7, 0))
	h.app.RunAllocation(t)
	if h.fake.Calls() != 3 {
		t.Fatalf("model calls = %d, want 3 with a cap of 1", h.fake.Calls())
	}
	if got := llmCalls(t, h.app); got != 1 {
		t.Errorf("llm_calls = %d, want 1 (the explanation call only)", got)
	}
}

var uuidPattern = regexp.MustCompile(`[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`)

// The "never sent" list of ADR 0041: walk every request the model received.
func TestTheModelIsSentNothingOnTheNeverSentList(t *testing.T) {
	t.Parallel()
	h := newInsightHome(t)
	app := h.app
	// Restrictions: Ana's own, and Bruno's, which must stay out of Ana's prompt.
	anaChore := apitest.CreateChore(t, h.a, apitest.Chore("AnaNoWay", 7, 2, "normal", []string{}))
	brunoChore := apitest.CreateChore(t, h.a, apitest.Chore("BrunoNoWay", 7, 2, "normal", []string{}))
	apitest.ExpectStatus(t, h.a.Put("/me/restrictions/heights", nil), 204)
	apitest.ExpectStatus(t, h.a.Put("/home/chores/"+anaChore+"/restriction", nil), 204)
	apitest.ExpectStatus(t, h.b.Put("/me/restrictions/heavy_lifting", nil), 204)
	apitest.ExpectStatus(t, h.b.Put("/home/chores/"+brunoChore+"/restriction", nil), 204)
	// A second Home, planned the same Tuesday.
	zed := apitest.HomeWithResident(t, app, "zed@example.com")
	setName(t, zed, "Zed")
	apitest.SetBaseline(t, zed, map[string]any{"tuesday": 9, "monday": 9})
	apitest.CreateChore(t, zed, apitest.Chore("OtherHomeChore", 7, 2, "normal", []string{}))
	app.Clock.Set(atTuesday(7))
	app.RunAllocation(t)

	app.Clock.Set(atMonday(7, 0))
	app.RunAllocation(t)

	reqs := h.fake.Requests()
	if len(reqs) != 4 {
		t.Fatalf("requests = %d, want 4 (three Residents and Zed)", len(reqs))
	}
	energy := map[string]int{"Ana": 4, "Bruno": 17, "Carla": 13, "Zed": 9}
	home := map[string]string{"Ana": "1", "Bruno": "1", "Carla": "1", "Zed": "2"}
	// What belongs to one Home alone.
	only := map[string][]string{
		"1": {"One", "Two", "AnaNoWay", "BrunoNoWay", "Ana", "Bruno", "Carla"},
		"2": {"OtherHomeChore", "Zed"},
	}
	seen := map[string]bool{}
	for _, req := range reqs {
		text := req.System + req.User
		var facts struct {
			Reader struct {
				Name         string `json:"name"`
				Restrictions struct{ Demands, Chores []string }
				Energy       []struct{ Energy *int }
			}
			Housemates []map[string]any
		}
		if err := json.Unmarshal([]byte(req.User), &facts); err != nil {
			t.Fatalf("request is not Facts JSON: %v: %s", err, req.User)
		}
		who := facts.Reader.Name
		seen[who] = true
		if strings.Contains(text, "@") {
			t.Errorf("%s: an email in the request", who)
		}
		if uuidPattern.MatchString(text) {
			t.Errorf("%s: an id in the request: %s", who, uuidPattern.FindString(text))
		}
		for other, h := range home {
			if h == home[who] {
				continue
			}
			for _, w := range only[h] {
				if strings.Contains(req.User, w) {
					t.Errorf("%s: holds %q from another Home", who, w)
				}
			}
			_ = other
		}
		// Energy: the reader's own on Tuesday, and no housemate's.
		own := false
		for _, e := range facts.Reader.Energy {
			own = own || (e.Energy != nil && *e.Energy == energy[who])
		}
		if !own {
			t.Errorf("%s: own Energy %d is not in the request", who, energy[who])
		}
		for name, v := range energy {
			if name != who && strings.Contains(req.User, fmt.Sprintf(`"energy":%d`, v)) {
				t.Errorf("%s: holds %s's Energy", who, name)
			}
		}
		for _, hm := range facts.Housemates {
			keys := make([]string, 0, 3)
			for k := range hm {
				keys = append(keys, k)
			}
			slices.Sort(keys)
			if !slices.Equal(keys, []string{"done", "effortDone", "name"}) {
				t.Errorf("%s: a housemate carries %v, want a name, a count and Effort only", who, keys)
			}
		}
		// Restrictions: the reader's own, and only theirs.
		switch who {
		case "Ana":
			if !slices.Equal(facts.Reader.Restrictions.Demands, []string{"heights"}) || !slices.Equal(facts.Reader.Restrictions.Chores, []string{"AnaNoWay"}) {
				t.Errorf("Ana's own Restrictions = %+v", facts.Reader.Restrictions)
			}
			if strings.Contains(req.User, "heavy_lifting") {
				t.Errorf("Ana's request holds Bruno's Restriction")
			}
		case "Bruno":
			if !slices.Equal(facts.Reader.Restrictions.Demands, []string{"heavy_lifting"}) || !slices.Equal(facts.Reader.Restrictions.Chores, []string{"BrunoNoWay"}) {
				t.Errorf("Bruno's own Restrictions = %+v", facts.Reader.Restrictions)
			}
			if strings.Contains(req.User, "heights") {
				t.Errorf("Bruno's request holds Ana's Restriction")
			}
		}
	}
	for _, n := range []string{"Ana", "Bruno", "Carla", "Zed"} {
		if !seen[n] {
			t.Errorf("no request was written for %s", n)
		}
	}
}

// Two ticks that overlap both list the same Residents as due; the claim, not
// the list, keeps each to one call.
func TestOverlappingTicksAskOncePerResident(t *testing.T) {
	t.Parallel()
	h := newInsightHome(t)
	h.app.Clock.Set(atMonday(7, 0))
	var wg sync.WaitGroup
	for range 6 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := h.app.Planner.RunDue(context.Background(), h.app.Clock.Now()); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	if got := h.fake.Calls(); got != 3 {
		t.Errorf("model calls = %d, want 3", got)
	}
}

// The counts the model writes from: the setup has Ana and Bruno finishing one Task
// each, so every reader sees two done in all, and a Task closed on the Monday before
// the tick still counts as overdue at the end of the week.
func TestTheModelIsSentTheWeeksCounts(t *testing.T) {
	t.Parallel()
	h := newInsightHome(t)
	h.app.Clock.Set(atMonday(6, 0))
	type facts struct {
		Chores []struct {
			Title                      string
			DoneByReader, DoneByOthers int
			OverdueDays                int
		}
	}
	// The week ends Sunday 1 March: window ended Friday, closed Monday 2 March.
	mustExec(t, h.app, `
		UPDATE tasks SET window_start = '2026-02-27', window_end = '2026-02-27',
		       status = 'done', closed_on = '2026-03-02'
		WHERE id = (SELECT id FROM tasks WHERE status = 'open' ORDER BY id LIMIT 1)`)
	h.app.Clock.Set(atMonday(7, 0))
	h.app.RunAllocation(t)
	reqs := h.fake.Requests()
	if len(reqs) != 3 {
		t.Fatalf("requests = %d, want 3", len(reqs))
	}
	for _, req := range reqs {
		var f facts
		if err := json.Unmarshal([]byte(req.User), &f); err != nil {
			t.Fatal(err)
		}
		mine, others, overdue := 0, 0, 0
		for _, c := range f.Chores {
			mine += c.DoneByReader
			others += c.DoneByOthers
			overdue = max(overdue, c.OverdueDays)
		}
		if mine+others != 2 || mine > 1 {
			t.Errorf("done by the reader = %d, by others = %d, want 2 in all and at most 1 by the reader", mine, others)
		}
		if overdue != 2 {
			t.Errorf("overdueDays = %d, want 2 for a Task closed after the week", overdue)
		}
	}
}

// seedRankDay settles the given points and tier for the User with this email on
// Sunday 22 February, the day before the week read.
func seedRankDay(t *testing.T, app *apitest.App, email string, points, tier int) {
	t.Helper()
	mustExec(t, app, fmt.Sprintf(`
		INSERT INTO rank_days (user_id, day, amount, points, tier, protected_until, empty_run)
		SELECT id, '2026-02-22', 0, %d, %d, NULL, 0 FROM users WHERE email = '%s'`, points, tier, email))
}

type rankFacts struct {
	Reader struct {
		Name  string
		Ranks *struct {
			PointsEarned int
			TierStart    string
			TierEnd      string
		}
	}
}

// The reader's own points and tiers go to the model (#1182), as ADR 0041 allows:
// nobody else's, no nickname, and a Resident with no ranks history is written for as before.
func TestTheModelIsSentOnlyTheReadersOwnRanks(t *testing.T) {
	t.Parallel()
	h := newInsightHome(t)
	// Bruno has 290 settled, so his Tuesday gains promote him to Silver.
	seedRankDay(t, h.app, "bruno.secret@example.com", 290, 0)
	// Ana is Gold with 1234 points; neither may reach Bruno's prompt.
	seedRankDay(t, h.app, "ana@example.com", 1234, 2)
	// Carla has no ranks history: no Task was ever proposed to her or done by her.
	mustExec(t, h.app, `
		DELETE FROM completion_residents WHERE resident_id = (SELECT r.id FROM residents r JOIN users u ON u.id = r.user_id WHERE u.email = 'carla.secret@example.com');
		DELETE FROM day_plan_assignments WHERE resident_id = (SELECT r.id FROM residents r JOIN users u ON u.id = r.user_id WHERE u.email = 'carla.secret@example.com')`)
	apitest.ExpectStatus(t, h.a.Put("/me/nickname", map[string]any{"nickname": "TopDogAna"}), http.StatusOK)

	h.app.Clock.Set(atMonday(6, 0))
	wantPoints := map[string]float64{}
	for name, c := range map[string]*apitest.Client{"Ana": h.a, "Bruno": h.b} {
		wantPoints[name] = c.Get("/me/rank").Body["points"].(float64)
	}
	h.app.Clock.Set(atMonday(7, 0))
	h.app.RunAllocation(t)

	reqs := h.fake.Requests()
	if len(reqs) != 3 {
		t.Fatalf("requests = %d, want 3", len(reqs))
	}
	start := map[string]float64{"Bruno": 290, "Ana": 1234}
	tiers := map[string][2]string{"Bruno": {"bronze", "silver"}, "Ana": {"gold", "gold"}}
	seen := map[string]bool{}
	for _, req := range reqs {
		var f rankFacts
		if err := json.Unmarshal([]byte(req.User), &f); err != nil {
			t.Fatal(err)
		}
		who := f.Reader.Name
		seen[who] = true
		if strings.Contains(req.User+req.System, "TopDogAna") {
			t.Errorf("%s: a nickname in the request", who)
		}
		if who == "Carla" {
			if f.Reader.Ranks != nil || strings.Contains(req.User, "ranks") {
				t.Errorf("Carla has no ranks history, the request holds %s", req.User)
			}
			continue
		}
		r := f.Reader.Ranks
		if r == nil {
			t.Fatalf("%s: no ranks in %s", who, req.User)
		}
		if want := wantPoints[who] - start[who]; float64(r.PointsEarned) != want || (who == "Bruno" && want <= 0) {
			t.Errorf("%s: pointsEarned = %d, want %v (GET /me/rank less the points at the start)", who, r.PointsEarned, want)
		}
		if r.TierStart != tiers[who][0] || r.TierEnd != tiers[who][1] {
			t.Errorf("%s: tiers = %s to %s, want %v", who, r.TierStart, r.TierEnd, tiers[who])
		}
		// Nobody else's points or tier: Ana's Gold and 1234 stay out of Bruno's request.
		if who == "Bruno" && (strings.Contains(req.User, "gold") || strings.Contains(req.User, "1234")) {
			t.Errorf("Bruno's request holds Ana's rank: %s", req.User)
		}
		if who == "Ana" && strings.Contains(req.User, "silver") {
			t.Errorf("Ana's request holds Bruno's tier: %s", req.User)
		}
	}
	for _, n := range []string{"Bruno", "Ana", "Carla"} {
		if !seen[n] {
			t.Errorf("no request for %s", n)
		}
	}
}
