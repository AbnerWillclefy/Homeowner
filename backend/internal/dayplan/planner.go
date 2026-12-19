// Package dayplan runs Allocation for Homes and keeps the Day Plan it makes
// (see GLOSSARY.md and docs/adr/0004). The Planner is the one orchestrator the
// scheduled job calls, and that later features (a Check-in, a new Home that
// wants its first Day Plan) can call too: it builds the allocation.State from
// the database, asks an Allocator for a proposal, has allocation.Check referee
// it, and stores the run and the assignments in one transaction. The Store
// reads the stored plan back for the API.
//
// The pure rules live in the allocation package; this one does the I/O.
package dayplan

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/insight"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/tasks"
)

// Outcome says what PlanHome did.
type Outcome string

const (
	// Planned: a Day Plan was stored for the Home's local date.
	Planned Outcome = "planned"
	// AlreadyPlanned: the Home already has a run for its local date.
	AlreadyPlanned Outcome = "already_planned"
	// Rejected: the checker refused the allocator's proposal. The run is
	// recorded as rejected, nothing is assigned and it is not retried today.
	Rejected Outcome = "rejected"
)

const uniqueViolation = "23505"

// Planner plans Homes.
type Planner struct {
	db    *pgxpool.Pool
	tasks *tasks.Store
	alloc allocation.Allocator
	log   *slog.Logger
	nudge Nudger
	llm   LLMConfig
	// insights writes the weekly insights; nil means the step is off.
	insights      Insights
	insightBudget time.Duration
	// nudgeTimeout is the one deadline for all the nudging of a tick.
	nudgeTimeout time.Duration
	// tickBudgetCtx makes the LLM budget context of RunDue; a test seam, always context.WithTimeout in production.
	tickBudgetCtx func(context.Context, time.Duration) (context.Context, context.CancelFunc)
}

// defaultNudgeTimeout bounds both nudge calls of a tick together, well inside
// the Allocation Lambda's 90 second timeout. Whatever is not sent when it runs
// out is lost, by design.
const defaultNudgeTimeout = 30 * time.Second

// Nudger sends the pushes that hang off the Allocation tick. It is an
// interface so this package knows nothing of push or subscriptions. Both
// methods log their own failures and never return one: push is best effort and
// must not touch Allocation.
type Nudger interface {
	// DayPlanReady tells the Residents of the Homes their Day Plan is ready.
	DayPlanReady(ctx context.Context, homeIDs []string, now time.Time)
	// CheckinReminders reminds Residents who have not checked in, for Homes an
	// hour from their Allocation time.
	CheckinReminders(ctx context.Context, now time.Time)
}

// Option adjusts a Planner built by New.
type Option func(*Planner)

// WithNudger makes RunDue send push nudges through n after it has planned.
// Without it (nil, or the option left out) push is off and a tick only plans.
func WithNudger(n Nudger) Option {
	return func(p *Planner) { p.nudge = n }
}

// WithNudgeTimeout sets the one deadline for all the nudging of a tick
// (default 30 seconds). It exists for tests.
func WithNudgeTimeout(d time.Duration) Option {
	return func(p *Planner) { p.nudgeTimeout = d }
}

// Insights is the weekly insight writer as the Planner sees it, so this package
// knows nothing of how the model is asked (ADR 0041).
type Insights interface {
	// WriteDue writes the insight of each Resident of the Homes who is due one,
	// asking no more once deadline has passed, and returns the insights it
	// stored. It logs and swallows its own failures.
	WriteDue(ctx context.Context, homes []insight.Home, now, deadline time.Time) []insight.Stored
}

// defaultInsightBudget bounds the insight calls of a whole tick. With the 20
// second allocator budget, the 15 second explanation budget, this one and the
// 30 second nudge deadline, the worst tick is 80 seconds, inside the Allocation
// Lambda's 90 second timeout.
const defaultInsightBudget = 15 * time.Second

// WithInsights makes RunDue write the weekly insights through i after it has
// explained the Day Plans and before the pushes, on a budget of its own for all
// the calls of a tick (zero means the default). Without it the step is off.
func WithInsights(i Insights, budget time.Duration) Option {
	if budget == 0 {
		budget = defaultInsightBudget
	}
	return func(p *Planner) { p.insights, p.insightBudget = i, budget }
}

// Proposer is the LLM allocator as the Planner sees it: like an Allocator, but
// it takes a context, because it calls out and must stop at a deadline.
type Proposer interface {
	// Name goes in the run record when its plan is used.
	Name() string
	// Propose also returns what the call consumed and whether the model was
	// asked at all; see llmalloc.Proposal.
	Propose(ctx context.Context, st allocation.State) (llmalloc.Proposal, error)
}

// LLMConfig is the optional LLM allocator of the daily Allocation.
type LLMConfig struct {
	Proposer Proposer
	// DailyCap is how many calls one Home may make per local day.
	DailyCap int
	// CallTimeout bounds one call.
	CallTimeout time.Duration
	// Model is the configured model id, recorded on an llm_call_events row when
	// the call reported no usage (skipped, or failed before an answer). Proposer.Name
	// cannot stand in: it is "llm", the allocator name stored on runs.
	Model string
	// TickBudget bounds all the calls of one RunDue; zero means the default.
	TickBudget time.Duration
	// Explainer writes the plain-language explanations of the Day Plans a
	// tick made, one call per Home. It shares DailyCap and CallTimeout with
	// the Proposer; nil means the template is the only explanation.
	Explainer Explainer
	// ExplainBudget bounds all the explanation calls of one RunDue; zero
	// means the default.
	ExplainBudget time.Duration
}

// WithLLM makes PlanHome ask c.Proposer first. Its plan is used only when it
// passes Check; otherwise the Planner's Allocator plans and the run records why
// (ADR 0004). Check-in and "right away" re-plans never use it. After
// planning, RunDue has c.Explainer explain each planned Home's Day Plan.
func WithLLM(c LLMConfig) Option {
	if c.TickBudget == 0 {
		c.TickBudget = defaultLLMBudget
	}
	if c.ExplainBudget == 0 {
		c.ExplainBudget = defaultExplainBudget
	}
	return func(p *Planner) { p.llm = c }
}

// defaultLLMBudget bounds the LLM calls of a whole tick. With the 15 second
// explanation budget, the 15 second insight budget and the 30 second nudge
// deadline after planning, it keeps the tick inside the Allocation Lambda's 90
// second timeout.
const defaultLLMBudget = 20 * time.Second

// defaultExplainBudget bounds the explanation calls of a whole tick. With the
// allocator's 20 seconds, the 15 second insight budget and the 30 second nudge
// deadline the worst tick is 80 seconds, inside the Allocation Lambda's 90
// second timeout.
const defaultExplainBudget = 15 * time.Second

// New returns a Planner that asks alloc for every proposal.
func New(db *pgxpool.Pool, alloc allocation.Allocator, log *slog.Logger, opts ...Option) *Planner {
	p := &Planner{db: db, tasks: tasks.NewStore(db), alloc: alloc, log: log, nudgeTimeout: defaultNudgeTimeout, tickBudgetCtx: context.WithTimeout}
	for _, opt := range opts {
		opt(p)
	}
	return p
}

// Summary is what one run of the job did.
type Summary struct {
	Due, Planned, AlreadyPlanned, Rejected, Failed int
}

// RunDue plans every Home whose Allocation time has arrived and that has no
// run for its local date, has the LLM explain the plans, writes the weekly
// insights that are due (every Home, planned or not) and then sends the
// pushes, each step after the one before. A failure for one Home is logged and does not stop
// the others; the next tick tries it again. The error is only for not being
// able to find the Homes at all.
func (p *Planner) RunDue(ctx context.Context, now time.Time) (Summary, error) {
	due, err := p.dueHomes(ctx, now)
	if err != nil {
		return Summary{}, err
	}
	sum := Summary{Due: len(due)}
	var planned []HomeDay
	// One LLM budget for the whole tick: once it is spent, the remaining Homes
	// fall back to the baseline without asking.
	llmCtx, cancel := p.tickBudgetCtx(ctx, p.llm.TickBudget)
	defer cancel()
	for _, h := range due {
		outcome, err := p.planHome(ctx, llmCtx, h.ID, now)
		switch {
		case err != nil:
			sum.Failed++
			p.log.Error("allocate home failed", "home", h.ID, "error", err.Error())
		case outcome == Planned:
			sum.Planned++
			planned = append(planned, h)
		case outcome == Rejected:
			sum.Rejected++
		default:
			sum.AlreadyPlanned++
		}
	}
	p.explainHomes(ctx, planned, now)
	// The insights stored are for the push that announces them (#1177).
	_ = p.writeInsights(ctx, now)
	p.nudgePlanned(ctx, planned, now, plannedAndReminders)
	p.log.Info("allocation tick done", "due", sum.Due, "planned", sum.Planned,
		"already_planned", sum.AlreadyPlanned, "rejected", sum.Rejected, "failed", sum.Failed)
	return sum, nil
}

// nudgeScope says which pushes follow planning. The Check-in reminders scan
// every Home in the reminder window, not just the Homes planned, so they are a
// scope of their own: the tick wants them, a replan of one Home must not send
// them to other Homes' Residents.
type nudgeScope int

const (
	// plannedOnly sends "Day Plan ready" for the Homes just planned.
	plannedOnly nudgeScope = iota
	// plannedAndReminders also sends the Check-in reminders.
	plannedAndReminders
)

// finishPlanned is what follows planning, for the Homes just planned: the
// explanations, then the pushes. RunDue and ReplanHome both call it, so the two
// paths cannot drift.
//
// Explanations come after every Home is planned, and before the pushes, on a
// budget of their own: the plan never waits for them and a slow model cannot
// eat the nudge deadline. Every Home is planned before any push is attempted,
// so a slow or failing push service can never delay or fail an Allocation.
//
// Weekly insights are not part of it: only the tick writes them, a replan must not.
func (p *Planner) finishPlanned(ctx context.Context, planned []HomeDay, now time.Time, scope nudgeScope) {
	p.explainHomes(ctx, planned, now)
	p.nudgePlanned(ctx, planned, now, scope)
}

// nudgePlanned sends the pushes that follow planning, for the Homes just planned.
func (p *Planner) nudgePlanned(ctx context.Context, planned []HomeDay, now time.Time, scope nudgeScope) {
	ids := make([]string, len(planned))
	for i, h := range planned {
		ids[i] = h.ID
	}
	p.sendNudges(ctx, ids, now, scope)
}

// ReplanHome discards the Home's Day Plan for its local date and plans it again
// through the normal path (the LLM when on, then the Allocator), explains it
// and sends "Day Plan ready" as a tick would. It is for staging, where the
// maintainer wants a fresh plan without waiting for tomorrow (REPLAN_ENABLED).
//
// Step 1 deletes the run under the Home lock, in a transaction of its own that
// commits. It cannot share the planning transaction: the LLM is asked before
// that one, and askLLM answers "already planned" while a run exists. The
// assignments and explanations go with the run (ON DELETE CASCADE). The Home's
// "Day Plan ready" ledger rows for the date go too, or the nudge would be
// claimed already and a second replan of the day would send nothing.
//
// Existing Commitments to Tasks (task_residents) are left in place, so a
// Resident may still hold a Commitment to a Task the new plan gives to someone
// else. llm_calls is not touched: the daily cap still applies.
//
// A tick landing between step 1 and step 2 may plan the Home first. Then
// planHome answers AlreadyPlanned, nothing is explained or nudged twice (the
// tick did both), and the Home still has a fresh run.
func (p *Planner) ReplanHome(ctx context.Context, homeID string, now time.Time) (Outcome, error) {
	var date allocation.Date
	err := p.inHomeTx(ctx, homeID, now, "replan home", func(tx pgx.Tx, clock homeClock) error {
		date = clock.date
		if _, err := tx.Exec(ctx, `DELETE FROM allocation_runs WHERE home_id = $1 AND plan_date = $2`, homeID, date.Time()); err != nil {
			return fmt.Errorf("replan home: delete run: %w", err)
		}
		if _, err := tx.Exec(ctx, `
			DELETE FROM nudges WHERE kind = 'day_plan_ready' AND local_date = $2
			AND resident_id IN (SELECT id FROM residents WHERE home_id = $1)`, homeID, date.Time()); err != nil {
			return fmt.Errorf("replan home: clear nudges: %w", err)
		}
		return nil
	})
	if err != nil {
		return "", err
	}
	llmCtx, cancel := context.WithTimeout(ctx, p.llm.TickBudget)
	defer cancel()
	outcome, err := p.planHome(ctx, llmCtx, homeID, now)
	if err != nil {
		return "", err
	}
	if outcome == Planned {
		p.finishPlanned(ctx, []HomeDay{{ID: homeID, Date: date}}, now, plannedOnly)
	}
	p.log.Info("home replanned", "home", homeID, "outcome", string(outcome))
	return outcome, nil
}

// sendNudges sends "Day Plan ready" for the Homes this tick planned (not for
// ones already planned or rejected), then the Check-in reminders when scope
// is plannedAndReminders. A panic is logged and swallowed: nothing here may change the answer.
// Both calls share one deadline.
func (p *Planner) sendNudges(ctx context.Context, planned []string, now time.Time, scope nudgeScope) {
	if p.nudge == nil {
		return
	}
	defer func() {
		if r := recover(); r != nil {
			p.log.Error("nudges panicked", "panic", fmt.Sprint(r))
		}
	}()
	ctx, cancel := context.WithTimeout(ctx, p.nudgeTimeout)
	defer cancel()
	p.nudge.DayPlanReady(ctx, planned, now)
	if scope == plannedAndReminders {
		p.nudge.CheckinReminders(ctx, now)
	}
}

// DueHomes returns the ids of the Homes whose local time at now is at or past
// their Allocation time and that have no run for their local date. "At or
// past", not "equal", so a late or skipped tick, or a daylight-saving gap that
// skips the exact time, still plans the Home once. A Home with an unknown
// timezone is logged and skipped.
func (p *Planner) DueHomes(ctx context.Context, now time.Time) ([]string, error) {
	homes, err := p.dueHomes(ctx, now)
	if err != nil {
		return nil, err
	}
	due := make([]string, 0, len(homes))
	for _, h := range homes {
		due = append(due, h.ID)
	}
	return due, nil
}

// dueHomes is DueHomes with each Home's local date, which RunDue hands on so
// later steps need not work it out again.
func (p *Planner) dueHomes(ctx context.Context, now time.Time) ([]HomeDay, error) {
	return UnplannedHomes(ctx, p.db, p.log, now, func(local, alloc time.Duration) bool {
		return local >= alloc
	})
}

// HomeDay is a Home with its local date at some instant.
type HomeDay struct {
	ID   string
	Date allocation.Date
}

// UnplannedHomes returns, ordered by id, the Homes that have no run for their
// local date at now and for which inWindow(local, alloc) holds, where local is
// the Home's time of day at now and alloc its Allocation time, both as offsets
// since local midnight. It is the one scan behind DueHomes and the Check-in
// reminder window: the zone conversion, the skip of an unknown zone (logged)
// and the check for a run live here only.
func UnplannedHomes(ctx context.Context, db *pgxpool.Pool, log *slog.Logger, now time.Time, inWindow func(local, alloc time.Duration) bool) ([]HomeDay, error) {
	homes, err := localHomes(ctx, db, log, now)
	if err != nil {
		return nil, err
	}

	// A local date is at most a day away from the UTC one, so two days back
	// covers every zone.
	type key struct {
		home string
		date allocation.Date
	}
	rows, err := db.Query(ctx, `SELECT home_id, plan_date FROM allocation_runs WHERE plan_date >= $1`,
		now.UTC().AddDate(0, 0, -2))
	if err != nil {
		return nil, fmt.Errorf("list runs: %w", err)
	}
	planned, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (k key, err error) {
		var d time.Time
		if err := r.Scan(&k.home, &d); err != nil {
			return k, err
		}
		k.date = allocation.DateOf(d)
		return k, nil
	})
	if err != nil {
		return nil, fmt.Errorf("list runs: %w", err)
	}

	var out []HomeDay
	for _, h := range homes {
		if !inWindow(h.local, h.alloc) || slices.Contains(planned, key{h.id, h.date}) {
			continue
		}
		out = append(out, HomeDay{ID: h.id, Date: h.date})
	}
	return out, nil
}

// localHome is a Home at some instant: its local date, its time of day and its
// Allocation time, both as offsets since local midnight.
type localHome struct {
	id           string
	date         allocation.Date
	local, alloc time.Duration
}

// localHomes lists the Homes ordered by id with their local clock at now. It is
// the zone conversion behind UnplannedHomes and the weekly insights; a Home
// with an unknown zone is logged and skipped.
func localHomes(ctx context.Context, db *pgxpool.Pool, log *slog.Logger, now time.Time) ([]localHome, error) {
	type home struct {
		id, zone string
		minutes  int
	}
	rows, err := db.Query(ctx, `
		SELECT id, timezone, extract(hour FROM allocation_time)::int * 60 + extract(minute FROM allocation_time)::int
		FROM homes ORDER BY id`)
	if err != nil {
		return nil, fmt.Errorf("list homes: %w", err)
	}
	homes, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (h home, err error) {
		return h, r.Scan(&h.id, &h.zone, &h.minutes)
	})
	if err != nil {
		return nil, fmt.Errorf("list homes: %w", err)
	}
	var out []localHome
	for _, h := range homes {
		loc, err := time.LoadLocation(h.zone)
		if err != nil {
			log.Warn("home skipped: unknown timezone", "home", h.id, "timezone", h.zone)
			continue
		}
		local := now.In(loc)
		out = append(out, localHome{
			id: h.id, date: allocation.DateOf(local), alloc: time.Duration(h.minutes) * time.Minute,
			local: time.Duration(local.Hour()*60+local.Minute()) * time.Minute,
		})
	}
	return out, nil
}

// PlanHome makes the Day Plan of the Home for its local date at now, unless the
// Home already has a run for that date. It does not look at the Allocation
// time: choosing when to plan is the caller's business (see DueHomes).
//
// Steps, all in one transaction (inHomeTx): lock the Home, bring the Tasks up
// to date for the date the lock returned, look for the day's run, build the
// State, have Check referee the LLM's proposal, ask the Allocator when it is
// not used, and store the run with its assignments. The lock makes overlapping
// invocations plan once, and the unique key on the run is the last guard. A
// crash leaves nothing half-written.
//
// When the LLM is on it is asked before that transaction, because the call is
// slow and must not hold the Home lock. That first look is a short
// inHomeTx of its own that refreshes the Tasks and reads the State, so the
// model sees the same Tasks the plan will use.
func (p *Planner) PlanHome(ctx context.Context, homeID string, now time.Time) (Outcome, error) {
	return p.planHome(ctx, ctx, homeID, now)
}

// planHome is PlanHome with llmCtx bounding the LLM call, so RunDue can share
// one LLM budget across its Homes.
func (p *Planner) planHome(ctx, llmCtx context.Context, homeID string, now time.Time) (Outcome, error) {
	// The LLM is asked before the transaction: the call is slow, and it must
	// not hold the Home lock (a Check-in would wait) or a connection.
	var (
		ans llmAnswer
		day allocation.Date
	)
	if p.llm.Proposer != nil {
		var planned bool
		var err error
		day, planned, ans, err = p.askLLM(ctx, llmCtx, homeID, now)
		if err != nil || planned {
			return AlreadyPlanned, err
		}
	}

	var (
		run   runRecord
		runID string
		date  allocation.Date

		zoneChanged bool
		outcome     = Planned
		asked       = ans // kept: the zone reset below drops ans
	)
	err := p.refreshedHomeTx(ctx, homeID, now, "plan home", func(tx pgx.Tx, d allocation.Date) error {
		date = d
		exists, err := runExists(ctx, tx, homeID, date)
		if err != nil {
			return fmt.Errorf("plan home: %w", err)
		}
		if exists {
			outcome = AlreadyPlanned
			return nil
		}
		if p.llm.Proposer != nil && date != day {
			ans = llmAnswer{} // the Home's zone changed during the call: that plan was for another day
			zoneChanged = true
		}

		st, err := loadState(ctx, tx, homeID, date)
		if err != nil {
			return err
		}
		run = p.propose(st, ans)
		// A savepoint, so a unique violation does not abort the transaction.
		sp, err := tx.Begin(ctx)
		if err != nil {
			return fmt.Errorf("plan home: %w", err)
		}
		defer sp.Rollback(ctx) //nolint:errcheck // a no-op after Commit
		id, err := store(ctx, sp, homeID, date, now, run)
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == uniqueViolation {
				outcome = AlreadyPlanned
				return nil
			}
			return err
		}
		if err := sp.Commit(ctx); err != nil {
			return fmt.Errorf("plan home: %w", err)
		}
		runID = id
		return nil
	})
	// The event is written after the planning transaction, outside it: its FK on
	// the run needs the commit, and a failure must not touch the plan. Without a
	// run of ours it has no run and the outcome of the call itself. A zone change
	// during the call also leaves it without one: the stored run never saw the proposal.
	if asked.asked {
		if err != nil || outcome == AlreadyPlanned || zoneChanged {
			p.recordLLMEvent(ctx, eventOf(homeID, day, now, asked.attempt, asked.fallback, "", nil))
		} else {
			p.recordLLMEvent(ctx, eventOf(homeID, date, now, asked.attempt, asked.fallback, runID, &run))
		}
	}
	if err != nil {
		return "", err
	}
	if outcome == AlreadyPlanned {
		return AlreadyPlanned, nil
	}

	if run.fallback != "" {
		p.log.Warn("llm proposal not used", "home", homeID, "fallback_reason", run.fallback, "violations", len(run.reasons.LLMViolations))
	}
	if run.outcome == Rejected {
		p.log.Error("allocator proposal rejected by the checker", "home", homeID, "date", date.Time().Format(time.DateOnly),
			"allocator", run.allocator, "fallback_reason", run.fallback, "violations", len(run.reasons.Violations), "reason", run.reasons.Error)
		return Rejected, nil
	}
	p.log.Info("day planned", "home", homeID, "date", date.Time().Format(time.DateOnly), "allocator", run.allocator, "fallback_reason", run.fallback,
		"assigned", len(run.result.DayPlan.Assignments), "pooled", len(run.result.Pool))
	return Planned, nil
}

// querier is the QueryRow half of *pgxpool.Pool and pgx.Tx.
type querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// LocalDate is the date at now in the IANA zone.
func LocalDate(zone string, now time.Time) (allocation.Date, error) {
	c, err := clockIn(zone, now)
	return c.date, err
}

// homeClock is a Home's local date at a moment, with the zone it was worked
// out in.
type homeClock struct {
	date allocation.Date
	loc  *time.Location
}

// clockIn is the one place a zone name becomes a local date.
func clockIn(zone string, now time.Time) (homeClock, error) {
	loc, err := time.LoadLocation(zone)
	if err != nil {
		return homeClock{}, fmt.Errorf("timezone %q: %w", zone, err)
	}
	return homeClock{date: allocation.DateOf(now.In(loc)), loc: loc}, nil
}

// runExists reports whether the Home has a run for the date.
func runExists(ctx context.Context, q querier, homeID string, date allocation.Date) (bool, error) {
	var exists bool
	err := q.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM allocation_runs WHERE home_id = $1 AND plan_date = $2)`,
		homeID, date.Time()).Scan(&exists)
	if err != nil {
		return false, fmt.Errorf("look for run: %w", err)
	}
	return exists, nil
}

// runRecord is a finished proposal, ready to store.
type runRecord struct {
	allocator string
	outcome   Outcome
	result    allocation.Result
	reasons   reasons
	// fallback says why the LLM's plan was not used, when it was asked.
	fallback fallbackReason
	// refereed is true when an LLM proposal went through Check for this run.
	refereed bool
}

// fallbackReason is why the LLM's plan was not used, stored in
// allocation_runs.fallback_reason. The zero value means there was no
// fallback: the LLM was not asked or its plan was used.
type fallbackReason string

const (
	fallbackError      fallbackReason = "llm_error"
	fallbackTimeout    fallbackReason = "llm_timeout"
	fallbackInvalid    fallbackReason = "llm_invalid_response"
	fallbackRejected   fallbackReason = "llm_rejected_by_checker"
	fallbackCapReached fallbackReason = "llm_daily_cap_reached"
)

// llmAnswer is what asking the LLM gave: a proposal, not yet refereed, or why
// there is none. Both zero means the LLM was not asked.
type llmAnswer struct {
	proposal *allocation.Result
	fallback fallbackReason
	// asked is true when the model was worth asking, so llm_call_events gets a
	// row; attempt says how the ask went.
	asked   bool
	attempt attempt
}

// propose referees the LLM's proposal against st, the State under the Home
// lock, and uses it when it passes Check. Otherwise the Allocator proposes and
// the run records why the LLM's plan was not used. Every proposal is refereed:
// a plan is stored only when it passes Check (ADR 0004). A baseline proposal
// that errors or breaks a rule is a rejected run with nothing assigned.
func (p *Planner) propose(st loaded, ans llmAnswer) runRecord {
	rec := runRecord{allocator: p.alloc.Name(), outcome: Planned,
		reasons: reasons{Energy: st.energy, Pool: []pooled{}}}
	if worthAsking(st.state) {
		if ans.proposal != nil {
			rec.refereed = true
			vs := allocation.Check(ans.proposal.DayPlan, st.state)
			if len(vs) == 0 {
				rec.allocator, rec.result = p.llm.Proposer.Name(), *ans.proposal
				rec.reasons.add(*ans.proposal)
				return rec
			}
			rec.reasons.LLMViolations = violationsOf(vs)
			ans.fallback = fallbackRejected
		}
		rec.fallback = ans.fallback
	}
	res, err := p.alloc.Plan(st.state)
	if err != nil {
		rec.outcome, rec.reasons.Error = Rejected, "allocator_failed"
		return rec
	}
	if vs := allocation.Check(res.DayPlan, st.state); len(vs) > 0 {
		rec.outcome, rec.reasons.Error, rec.reasons.Violations = Rejected, "referee_rejected", violationsOf(vs)
		return rec
	}
	rec.result = res
	rec.reasons.add(res)
	return rec
}

// askLLM asks the LLM for a proposal for the Home's date, when there is
// something to plan. llmCtx is the LLM's budget (the tick's, in RunDue): once
// spent, the call is skipped without reserving. It first looks at the Home in
// a short inHomeTx of its own (which refreshes the Tasks, so the model sees the
// ones the plan will), and reports planned when the Home already has a run for
// its date. Then it reserves one of the Home's daily calls (on the pool, so a
// later rollback cannot give back a call that was paid) and asks under the
// call timeout. It holds no lock and no connection while the model answers.
func (p *Planner) askLLM(ctx, llmCtx context.Context, homeID string, now time.Time) (date allocation.Date, planned bool, ans llmAnswer, err error) {
	var st allocation.State
	err = p.refreshedHomeTx(ctx, homeID, now, "plan home", func(tx pgx.Tx, d allocation.Date) error {
		date = d
		exists, err := runExists(ctx, tx, homeID, date)
		if err != nil {
			return fmt.Errorf("plan home: %w", err)
		}
		if exists {
			planned = true
			return nil
		}
		l, err := loadState(ctx, tx, homeID, date)
		st = l.state
		return err
	})
	if err != nil || planned {
		return date, planned, llmAnswer{}, err
	}
	return date, false, p.ask(llmCtx, homeID, date, st), nil
}

// ask is the LLM call of askLLM, for a State already read.
func (p *Planner) ask(ctx context.Context, homeID string, date allocation.Date, st allocation.State) llmAnswer {
	failed := func(err error) llmAnswer {
		reason := llmFailure(ctx, err)
		if reason == fallbackError {
			p.log.Error("llm allocator failed", "home", homeID, "error", err.Error())
		}
		return llmAnswer{fallback: reason}
	}
	worth := worthAsking(st)
	// skippedBy is a failure before any call. The event says why the model was
	// not called; a spent budget is skipped_budget there only, while the run
	// still falls back as llm_timeout.
	skippedBy := func(err error, o eventOutcome) llmAnswer {
		ans := failed(err)
		ans.asked, ans.attempt.skipped = worth, o
		return ans
	}
	if err := ctx.Err(); err != nil {
		return skippedBy(err, eventSkippedBudget)
	}
	if !worth {
		return llmAnswer{}
	}
	ok, err := reserveLLMCall(ctx, p.db, homeID, date, p.llm.DailyCap)
	if err != nil {
		return skippedBy(err, eventError)
	}
	if !ok {
		return llmAnswer{fallback: fallbackCapReached, asked: true, attempt: attempt{skipped: eventSkippedCap}}
	}
	callCtx, cancel := context.WithTimeout(ctx, p.llm.CallTimeout)
	defer cancel()
	start := time.Now()
	prop, err := p.llm.Proposer.Propose(callCtx, st)
	a := attempt{usage: prop.Usage}
	if prop.Called {
		d := time.Since(start)
		a.latency = &d
	}
	if err != nil {
		ans := failed(err)
		ans.asked, ans.attempt = true, a
		return ans
	}
	return llmAnswer{proposal: &prop.Result, asked: true, attempt: a}
}

// worthAsking reports whether there is anything for the LLM to plan: an open
// Task and a Resident with Energy. Otherwise the baseline plans for free.
func worthAsking(st allocation.State) bool {
	return len(st.Tasks) > 0 && slices.ContainsFunc(st.Residents, func(r allocation.Resident) bool { return r.Energy > 0 })
}

func violationsOf(vs []allocation.Violation) []violation {
	out := make([]violation, 0, len(vs))
	for _, v := range vs {
		out = append(out, violation{Kind: string(v.Kind), TaskID: v.TaskID, ResidentID: v.ResidentID, Level: string(v.Level), Detail: v.Detail})
	}
	return out
}
