package dayplan_test

import (
	"bytes"
	"context"
	"encoding/json"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// reason is the fallbackReason key of a Day Plan read: its value and whether
// the key is there at all.
func reason(body map[string]any) (any, bool) {
	v, ok := body["fallbackReason"]
	return v, ok
}

func TestTheReadNamesTheBaselineAndNoFallbackReason(t *testing.T) {
	t.Parallel()
	app, a, _, _ := llmHome(t)
	app.RunAllocation(t)

	body := apitest.DayPlan(t, a).Body
	if v, ok := reason(body); body["allocator"] != "baseline" || ok {
		t.Errorf("allocator = %v, fallbackReason = %v (present %v)", body["allocator"], v, ok)
	}
	if got := apitest.Count(t, app, `SELECT count(*) FROM allocation_runs WHERE allocator = 'baseline' AND fallback_reason IS NULL`); got != 1 {
		t.Errorf("%d baseline runs with a null fallback_reason, want 1", got)
	}
}

// Runs made while the LLM allocator existed keep their fallback_reason in the
// table, but the read no longer returns it.
func TestTheReadIgnoresAStoredFallbackReason(t *testing.T) {
	t.Parallel()
	app, a, _, _ := llmHome(t)
	app.RunAllocation(t)
	if _, err := app.DB.Exec(context.Background(), `UPDATE allocation_runs SET fallback_reason = 'llm_error'`); err != nil {
		t.Fatal(err)
	}

	if v, ok := reason(apitest.DayPlan(t, a).Body); ok {
		t.Errorf("fallbackReason = %v, want no such key", v)
	}
}

func TestTheReadWithoutARunHasNeitherAllocatorNorFallbackReason(t *testing.T) {
	t.Parallel()
	_, a, _, _ := llmHome(t) // the job has not run
	body := apitest.DayPlan(t, a).Body
	if v, ok := reason(body); body["planned"] != false || body["allocator"] != "" || ok {
		t.Errorf("planned = %v, allocator = %v, fallbackReason = %v (present %v)", body["planned"], body["allocator"], v, ok)
	}
}

// A client written before fallbackReason was removed decodes the same body:
// every other key keeps its name and type.
func TestAnOlderClientStillReadsTheDayPlan(t *testing.T) {
	t.Parallel()
	app, a, _, _ := llmHome(t)
	app.RunAllocation(t)

	var old struct {
		Date      string            `json:"date"`
		Planned   bool              `json:"planned"`
		Rejected  bool              `json:"rejected"`
		Allocator string            `json:"allocator"`
		Energy    *int              `json:"energy"`
		Mine      []json.RawMessage `json:"mine"`
		Others    []json.RawMessage `json:"others"`
		Pool      []json.RawMessage `json:"pool"`
	}
	if err := json.NewDecoder(bytes.NewReader(apitest.DayPlan(t, a).Raw)).Decode(&old); err != nil {
		t.Fatal(err)
	}
	if !old.Planned || old.Rejected || old.Allocator != "baseline" || old.Energy == nil || old.Date == "" || len(old.Mine)+len(old.Pool) == 0 {
		t.Errorf("old shape = %+v", old)
	}
}
