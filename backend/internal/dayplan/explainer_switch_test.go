package dayplan_test

import (
	"slices"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// The baseline is the only allocator: a tick with the explainer on plans it,
// leaves no fallback reason, and writes only explainer rows.
func TestATickWithTheExplainerOnPlansTheBaselineAndRecordsOnlyExplainerRows(t *testing.T) {
	t.Parallel()
	app, _, fake, st := llmHome(t)
	fake.Answer(say(item(st.Residents[0].ID, "Alpha text."), item(st.Residents[1].ID, "Bravo text.")))

	app.RunAllocation(t)
	r := theRun(t, app)
	if r.allocator != "baseline" || r.fallback != nil || r.outcome != "planned" || len(r.assignments) == 0 {
		t.Fatalf("run = %+v, want a planned baseline run with no fallback reason", r)
	}
	es := events(t, app)
	if len(es) == 0 {
		t.Fatal("no llm_call_events rows: the explainer was not asked")
	}
	for _, e := range es {
		if e.service != "explainer" {
			t.Errorf("event %+v is not an explainer row", e)
		}
	}
}

// baselinePairs is the "task:resident" pairs, sorted, the baseline gives st.
func baselinePairs(t *testing.T, st allocation.State) []string {
	t.Helper()
	res, err := allocation.Baseline{}.Plan(st)
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, a := range res.DayPlan.Assignments {
		out = append(out, a.TaskID+":"+a.ResidentID)
	}
	slices.Sort(out)
	return out
}

// Turning the explainer off does not touch planning: the plan is the baseline's
// either way, and the model is never called.
func TestTurningTheExplainerOffLeavesThePlanAndAsksNoModel(t *testing.T) {
	t.Parallel()
	on, _, fake, onState := llmHome(t)
	fake.Answer(say(item(onState.Residents[0].ID, "Alpha text."), item(onState.Residents[1].ID, "Bravo text.")))
	on.RunAllocation(t)

	off, _, offState := homeWithoutExplainer(t)
	off.RunAllocation(t)

	if fake.Calls() != 1 {
		t.Fatalf("explainer calls = %d, want 1 with the switch on", fake.Calls())
	}
	for name, c := range map[string]struct {
		app *apitest.App
		st  allocation.State
	}{"on": {on, onState}, "off": {off, offState}} {
		want := baselinePairs(t, c.st)
		if got := theRun(t, c.app).assignments; len(want) == 0 || !slices.Equal(got, want) {
			t.Errorf("explainer %s: assignments = %v, want the baseline's %v", name, got, want)
		}
	}
	if es := events(t, off); len(es) != 0 || llmCalls(t, off) != 0 {
		t.Fatalf("with the explainer off: %d events, %d llm_calls, want none", len(es), llmCalls(t, off))
	}
}
