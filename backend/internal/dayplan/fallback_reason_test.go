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
}

// Runs made while the LLM allocator existed keep their fallback_reason.
func TestTheReadReportsAFallbackReasonAsStored(t *testing.T) {
	t.Parallel()
	app, a, _, _ := llmHome(t)
	app.RunAllocation(t)
	if _, err := app.DB.Exec(context.Background(), `UPDATE allocation_runs SET fallback_reason = 'llm_error'`); err != nil {
		t.Fatal(err)
	}

	if body := apitest.DayPlan(t, a).Body; body["fallbackReason"] != "llm_error" {
		t.Errorf("fallbackReason = %v, want llm_error", body["fallbackReason"])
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

// A client written before fallbackReason existed decodes the same body: the
// key is additive, so every older key keeps its name and type.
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
