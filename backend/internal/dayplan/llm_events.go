package dayplan

import (
	"context"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
)

// eventOutcome is the fixed vocabulary of llm_call_events.outcome.
type eventOutcome string

const (
	eventAccepted        eventOutcome = "accepted"
	eventInvalidResponse eventOutcome = "invalid_response"
	eventTimeout         eventOutcome = "timeout"
	eventError           eventOutcome = "error"
	eventSkippedCap      eventOutcome = "skipped_cap"
	eventSkippedBudget   eventOutcome = "skipped_budget"
)

const (
	eventInsertTimeout    = 5 * time.Second
	explainerEventService = "explainer"
)

// attempt is the facts of asking the explainer model.
type attempt struct {
	// skipped is set when the model was not called: the daily cap, the spent
	// budget, or a failed reservation. Empty means a call was made.
	skipped eventOutcome
	usage   *llmalloc.Usage
	// latency is nil when no call was made.
	latency *time.Duration
}

// eventOutcomeOf maps a failed call to its event outcome.
func eventOutcomeOf(reason callFailure) eventOutcome {
	switch reason {
	case failTimeout:
		return eventTimeout
	case failInvalid:
		return eventInvalidResponse
	}
	return eventError
}

// event is one llm_call_events row, resolved.
type event struct {
	service string // explainerEventService
	home    string
	date    allocation.Date
	now     time.Time
	run     *string // nil when no run came of the attempt
	outcome eventOutcome
	latency *time.Duration
	usage   *llmalloc.Usage
	// itemsSent and itemsAccepted are the Residents an explainer call asked
	// about and the summaries kept. Nil on allocator rows; itemsAccepted is also
	// nil when no call was made.
	itemsSent, itemsAccepted *int
}

// recordLLMEvent writes the event: one best-effort INSERT on the pool, after the
// planning transaction. A failure is logged and changes nothing.
func (p *Planner) recordLLMEvent(ctx context.Context, e event) {
	model := p.llm.Model
	var in, out, cost, latency *int64
	if u := e.usage; u != nil {
		model = u.Model
		in, out = &u.InputTokens, &u.OutputTokens
		if c, ok := llmalloc.Prices.Estimate(u); ok {
			cost = &c
		}
	}
	if e.latency != nil {
		ms := e.latency.Milliseconds()
		latency = &ms
	}

	// The explain budget may be spent already; the event is still worth a try.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), eventInsertTimeout)
	defer cancel()
	_, err := p.db.Exec(ctx, `
		INSERT INTO llm_call_events (created_at, local_date, home_id, run_id, service, model, outcome, violation_kinds,
		                             latency_ms, input_tokens, output_tokens, est_cost_micros, items_sent, items_accepted)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
		e.now, e.date.Time(), e.home, e.run, e.service, model, string(e.outcome), []string{}, latency, in, out, cost,
		e.itemsSent, e.itemsAccepted)
	if err != nil {
		p.log.Warn("llm call event not recorded", "home", e.home, "service", e.service, "outcome", string(e.outcome), "error", err.Error())
	}
}
