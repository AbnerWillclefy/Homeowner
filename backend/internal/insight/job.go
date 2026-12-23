package insight

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
)

// Writer asks the model for one Resident's insight. facts is a Facts; the
// parameter is any only because llmalloc cannot import this package.
type Writer interface {
	Write(ctx context.Context, facts any) (llmalloc.InsightAnswer, *llmalloc.Usage, error)
}

// RankReader reads a User's week in ranks. *ranks.Store is one; it is an
// interface because ranks imports dayplan, which imports this package.
type RankReader interface {
	Week(ctx context.Context, userID string, start, end allocation.Date, now time.Time) (earned int, from, to string, ok bool, err error)
}

// Job is the weekly insight step of the Allocation job (dayplan.Insights).
type Job struct {
	store       store
	ranks       RankReader
	writer      Writer
	log         *slog.Logger
	callTimeout time.Duration
	model       string
}

// New returns a Job; ranks may be nil (no ranks in the facts). callTimeout bounds one model call; model is the configured
// model id, recorded on an event whose call reported no usage.
func New(db *pgxpool.Pool, ranks RankReader, w Writer, log *slog.Logger, callTimeout time.Duration, model string) *Job {
	return &Job{store: store{db}, ranks: ranks, writer: w, log: log, callTimeout: callTimeout, model: model}
}

// The outcomes of llm_call_events.outcome this step records.
const (
	outcomeAccepted      = "accepted"
	outcomeInvalid       = "invalid_response"
	outcomeTimeout       = "timeout"
	outcomeError         = "error"
	outcomeSkippedBudget = "skipped_budget"
	serviceInsight       = "insight"
	eventInsertTimeout   = 5 * time.Second
)

// WriteDue writes the insight of each Resident of the Homes who has none for
// the Home's week, in order of Home and joining, and returns the ones it
// stored. Per Resident: read the facts; skip, with no claim, one who has
// nothing in the week; stop once deadline has passed (the rest roll to the next
// tick); claim the row; ask once; keep the text only if ValidAnswer. A failure
// is logged by id and recorded in llm_call_events, never returned: nothing here
// may change the tick. Neither the prompt nor the text is logged or recorded.
//
// One call per Resident, never per Home: each carries that reader's own Energy
// and Restrictions, which a housemate must not see. The claim, not a daily cap,
// bounds the calls.
//
// shortcut: sequential calls within a 15 s budget, move to concurrent calls or ADR 0008's own function when a Monday stops covering every Resident
func (j *Job) WriteDue(ctx context.Context, homes []Home, now, deadline time.Time) []Stored {
	list, err := j.store.dueResidents(ctx, homes)
	if err != nil {
		j.log.Error("insight not written", "fallback_reason", "insight_db_error", "error", err.Error())
		return nil
	}
	var stored []Stored
	for _, d := range list {
		spent := time.Now().After(deadline)
		facts, err := j.store.facts(ctx, d)
		if err != nil {
			j.log.Error("insight not written", "home", d.homeID, "fallback_reason", "insight_db_error", "error", err.Error())
			continue
		}
		if !facts.Worked() {
			if spent {
				return stored // an idle Resident's reads must not outlast the budget either
			}
			continue
		}
		if spent {
			j.record(ctx, d, now, outcomeSkippedBudget, nil, nil, false)
			j.log.Warn("insight not written", "home", d.homeID, "fallback_reason", "insight_budget_spent")
			return stored
		}
		if err := j.addRanks(ctx, d, now, &facts); err != nil {
			j.log.Error("insight not written", "home", d.homeID, "fallback_reason", "insight_db_error", "error", err.Error())
			continue
		}
		claimed, err := j.store.claim(ctx, d, now)
		if err != nil {
			j.log.Error("insight not written", "home", d.homeID, "fallback_reason", "insight_db_error", "error", err.Error())
			continue
		}
		if !claimed {
			continue
		}
		if j.ask(ctx, d, facts, now, deadline) {
			stored = append(stored, Stored{ResidentID: d.residentID, HomeID: d.homeID, WeekStart: d.week})
		}
	}
	return stored
}

// addRanks adds the Resident's own ranks to facts, when there is a reader and
// they have history. Only a Resident about to be claimed needs the read.
func (j *Job) addRanks(ctx context.Context, d due, now time.Time, f *Facts) error {
	if j.ranks == nil {
		return nil
	}
	earned, from, to, ok, err := j.ranks.Week(ctx, d.userID, d.week, d.week+6, now)
	if err != nil {
		return fmt.Errorf("insight: read ranks: %w", err)
	}
	if ok {
		f.Reader.Ranks = &Ranks{PointsEarned: earned, TierStart: from, TierEnd: to}
	}
	return nil
}

// ask makes the one call for a claimed Resident, keeps a valid answer and
// records the outcome. It reports whether text was stored.
func (j *Job) ask(ctx context.Context, d due, facts Facts, now, deadline time.Time) bool {
	budgetCtx, cancelBudget := context.WithDeadline(ctx, deadline)
	defer cancelBudget()
	callCtx, cancel := context.WithTimeout(budgetCtx, j.callTimeout)
	defer cancel()
	start := time.Now()
	raw, usage, err := j.writer.Write(callCtx, facts)
	latency := time.Since(start)
	if err != nil {
		outcome, reason := outcomeError, "insight_llm_error"
		switch {
		case budgetCtx.Err() != nil, errors.Is(err, context.DeadlineExceeded):
			outcome, reason = outcomeTimeout, "insight_llm_timeout"
		case errors.Is(err, llmalloc.ErrInvalidResponse):
			outcome, reason = outcomeInvalid, "insight_llm_invalid_response"
		}
		j.record(ctx, d, now, outcome, usage, &latency, false)
		j.log.Warn("insight not written", "home", d.homeID, "fallback_reason", reason, "error", err.Error())
		return false
	}
	answer := Answer(raw)
	if !ValidAnswer(answer) {
		j.record(ctx, d, now, outcomeInvalid, usage, &latency, false)
		j.log.Warn("insight not written", "home", d.homeID, "fallback_reason", "insight_llm_invalid_response")
		return false
	}
	if err := j.store.write(ctx, d, answer); err != nil {
		j.record(ctx, d, now, outcomeError, usage, &latency, false)
		j.log.Error("insight not written", "home", d.homeID, "fallback_reason", "insight_db_error", "error", err.Error())
		return false
	}
	j.record(ctx, d, now, outcomeAccepted, usage, &latency, true)
	return true
}

// record writes the llm_call_events row of one attempt: ids, numbers and the
// outcome only. latency is nil when no call was made. Best effort: a failure is
// logged and changes nothing.
func (j *Job) record(ctx context.Context, d due, now time.Time, outcome string, usage *llmalloc.Usage, latency *time.Duration, accepted bool) {
	model := j.model
	var in, out, cost, ms *int64
	if usage != nil {
		model = usage.Model
		in, out = &usage.InputTokens, &usage.OutputTokens
		if c, ok := llmalloc.Prices.Estimate(usage); ok {
			cost = &c
		}
	}
	sent, kept := 1, 0
	var keptCol *int
	if latency != nil {
		v := latency.Milliseconds()
		ms = &v
		if accepted {
			kept = 1
		}
		keptCol = &kept
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), eventInsertTimeout)
	defer cancel()
	_, err := j.store.db.Exec(ctx, `
		INSERT INTO llm_call_events (created_at, local_date, home_id, run_id, service, model, outcome, violation_kinds,
		                             latency_ms, input_tokens, output_tokens, est_cost_micros, items_sent, items_accepted)
		VALUES ($1, $2, $3, NULL, $4, $5, $6, '{}', $7, $8, $9, $10, $11, $12)`,
		now, d.week.Time().AddDate(0, 0, 7), d.homeID, serviceInsight, model, outcome, ms, in, out, cost, sent, keptCol)
	if err != nil {
		j.log.Warn("llm call event not recorded", "home", d.homeID, "service", serviceInsight, "outcome", outcome, "error", err.Error())
	}
}
