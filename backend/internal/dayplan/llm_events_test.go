package dayplan_test

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// event is one llm_call_events row as the tests read it.
type event struct {
	homeID, runID                        *string
	localDate                            time.Time
	service, model, outcome              string
	violationKinds                       []string
	latencyMs, inputTokens, outputTokens *int32
	estCostMicros                        *int64
	itemsSent, itemsAccepted             *int32
}

func events(t *testing.T, app *apitest.App) []event {
	t.Helper()
	rows, err := app.DB.Query(context.Background(), `
		SELECT home_id, run_id, local_date, service, model, outcome, violation_kinds,
		       latency_ms, input_tokens, output_tokens, est_cost_micros, items_sent, items_accepted
		FROM llm_call_events ORDER BY created_at, id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []event
	for rows.Next() {
		var e event
		if err := rows.Scan(&e.homeID, &e.runID, &e.localDate, &e.service, &e.model, &e.outcome, &e.violationKinds,
			&e.latencyMs, &e.inputTokens, &e.outputTokens, &e.estCostMicros, &e.itemsSent, &e.itemsAccepted); err != nil {
			t.Fatal(err)
		}
		out = append(out, e)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

func theEvent(t *testing.T, app *apitest.App) event {
	t.Helper()
	es := events(t, app)
	if len(es) != 1 {
		t.Fatalf("%d llm_call_events rows, want 1: %+v", len(es), es)
	}
	return es[0]
}

func TestAnUnknownModelHasNoEstimatedCost(t *testing.T) {
	t.Parallel()
	app, _, fake, st := llmHome(t)
	fake.Answer(say(item(st.Residents[0].ID, "Alpha text."), item(st.Residents[1].ID, "Bravo text.")))
	fake.ReportUsage("some-future-model", 10, 20)

	app.RunAllocation(t)
	e := theEvent(t, app)
	if e.model != "some-future-model" || e.estCostMicros != nil || e.inputTokens == nil {
		t.Fatalf("event = %+v", e)
	}
}

func TestEventsHoldOnlyIdsNumbersAndVocabulary(t *testing.T) {
	t.Parallel()
	app, _, fake, st := llmHome(t)
	fake.Answer(say(item(st.Residents[0].ID, "Alpha text."), item(st.Residents[1].ID, "Bravo text.")))
	app.RunAllocation(t)

	rows, err := app.DB.Query(context.Background(), `
		SELECT column_name FROM information_schema.columns WHERE table_name = 'llm_call_events' ORDER BY 1`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var cols []string
	for rows.Next() {
		var c string
		if err := rows.Scan(&c); err != nil {
			t.Fatal(err)
		}
		cols = append(cols, c)
	}
	want := []string{"created_at", "est_cost_micros", "home_id", "id", "input_tokens",
		"items_accepted", "items_sent", "latency_ms", "local_date", "model", "outcome", "output_tokens", "run_id", "service", "violation_kinds"}
	if !slices.Equal(cols, want) {
		t.Fatalf("columns = %v, want %v", cols, want)
	}

	e := theEvent(t, app)
	outcomes := []string{"accepted", "rejected_by_referee", "invalid_response", "timeout", "error", "skipped_cap", "skipped_budget"}
	if !slices.Contains(outcomes, e.outcome) || e.service != "explainer" || e.model != "claude-haiku-5-5" || len(e.violationKinds) != 0 {
		t.Errorf("event = %+v holds a value outside the vocabulary", e)
	}
}
