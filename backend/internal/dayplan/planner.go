// Package dayplan runs Allocation for Homes and keeps the Day Plan it makes
// (see GLOSSARY.md and docs/adr/0004). The Planner is the one orchestrator the
// scheduled job calls, and that later features (a new Home that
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
	// settler settles the days past the correction window into the rank ledger;
	// nil means the step is off.
	settler Settler
	// nudgeTimeout is the one deadline for all the nudging of a tick.
	nudgeTimeout time.Duration
}

// defaultNudgeTimeout bounds both nudge calls of a tick together, well inside
// the Allocation Lambda's 90 second timeout. Whatever is not sent when it runs
// out is lost, by design.
const defaultNudgeTimeout = 30 * time.Second

// Nudger sends the pushes that hang off the Allocation tick. It is an
// interface so this package knows nothing of push or subscriptions. It logs
// its own failures and never returns one: push is best effort and must not
// touch Allocation.
type Nudger interface {
	// DayPlanReady tells the Residents of the Homes their Day Plan is ready.
	DayPlanReady(ctx context.Context, homeIDs []string, now time.Time)
	// WeeklyInsightReady tells the Residents whose weekly insight the tick just
	// stored that it is ready. The tick only: a replan never calls it.
	WeeklyInsightReady(ctx context.Context, written []insight.Stored, now time.Time)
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

// defaultInsightBudget bounds the insight calls of a whole tick. With the 15
// second explanation budget, this one, the 10 second settle budget and the 30
// second nudge deadline, the worst tick is 70 seconds, inside the Allocation Lambda's 90 second timeout.
const defaultInsightBudget = 15 * time.Second

// Settler settles the rank ledger (#1165). It is an interface so this package
// does not import ranks, which imports it.
type Settler interface {
	// Settle writes the days older than the correction window of every User
	// with a Home, idempotently, and returns what failed.
	Settle(ctx context.Context, now time.Time) error
}

// settleBudget bounds the settling of a tick. With the 15 second explanation
// and insight budgets and the 30 second nudge deadline the worst tick is 70
// seconds, inside the Allocation Lambda's 90 second timeout.
const settleBudget = 10 * time.Second

// WithSettler makes RunDue settle the rank ledger through s, after explaining
// and before the insights. Without it the step is off.
func WithSettler(s Settler) Option {
	return func(p *Planner) { p.settler = s }
}

// WithInsights makes RunDue write the weekly insights through i after it has
// explained the Day Plans and before the pushes, on a budget of its own for all
// the calls of a tick (zero means the default). Without it the step is off.
func WithInsights(i Insights, budget time.Duration) Option {
	if budget == 0 {
		budget = defaultInsightBudget
	}
	return func(p *Planner) { p.insights, p.insightBudget = i, budget }
}

// LLMConfig is the optional LLM explainer of the daily Allocation. Planning
// never uses the model: the baseline is the only allocator.
type LLMConfig struct {
	// DailyCap is how many calls one Home may make per local day.
	DailyCap int
	// CallTimeout bounds one call.
	CallTimeout time.Duration
	// Model is the configured model id, recorded on an llm_call_events row when
	// the call reported no usage (skipped, or failed before an answer).
	Model string
	// Explainer writes the plain-language explanations of the Day Plans a
	// tick made, one call per Home; nil means the template is the only
	// explanation.
	Explainer Explainer
	// ExplainBudget bounds all the explanation calls of one RunDue; zero
	// means the default.
	ExplainBudget time.Duration
}

// WithLLM makes RunDue have c.Explainer explain each planned Home's Day Plan,
// after planning. The plan itself never waits for the model.
func WithLLM(c LLMConfig) Option {
	if c.ExplainBudget == 0 {
		c.ExplainBudget = defaultExplainBudget
	}
	return func(p *Planner) { p.llm = c }
}

// defaultExplainBudget bounds the explanation calls of a whole tick. With the
// 15 second insight budget, the 10 second settle budget and the 30 second nudge deadline the worst tick is 70
// seconds, inside the Allocation Lambda's 90 second timeout.
const defaultExplainBudget = 15 * time.Second

// New returns a Planner that asks alloc for every proposal.
func New(db *pgxpool.Pool, alloc allocation.Allocator, log *slog.Logger, opts ...Option) *Planner {
	p := &Planner{db: db, tasks: tasks.NewStore(db), alloc: alloc, log: log, nudgeTimeout: defaultNudgeTimeout}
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
// run for its local date, has the LLM explain the plans, settles the rank
// ledger, writes the weekly insights that are due (every Home, planned or not) and then sends the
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
	for _, h := range due {
		outcome, err := p.PlanHome(ctx, h.ID, now)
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
	p.settle(ctx, now)
	written := p.writeInsights(ctx, now)
	p.sendNudges(ctx, homeIDs(planned), written, now)
	p.log.Info("allocation tick done", "due", sum.Due, "planned", sum.Planned,
		"already_planned", sum.AlreadyPlanned, "rejected", sum.Rejected, "failed", sum.Failed)
	return sum, nil
}

// finishPlanned is what follows planning, for the Homes just planned: the
// explanations, then the pushes. RunDue and ReplanHome both call it, so the two
// paths cannot drift.
//
// Explanations come after every Home is planned, and before the pushes, on a
// budget of their own: the plan never waits for them and a slow model cannot
// eat the nudge deadline. Every Home is planned before any push is attempted,
// so a slow or failing push service can never delay or fail an Allocation.
//
// Known limit: a crash after a plan commits loses that Home's explanations and
// push for the day. The next tick sees the run and does not come back for them.
//
// Weekly insights are not part of it: only the tick writes them, a replan must not.
func (p *Planner) finishPlanned(ctx context.Context, planned []HomeDay, now time.Time) {
	p.explainHomes(ctx, planned, now)
	p.sendNudges(ctx, homeIDs(planned), nil, now)
}

func homeIDs(planned []HomeDay) []string {
	ids := make([]string, len(planned))
	for i, h := range planned {
		ids[i] = h.ID
	}
	return ids
}

// ReplanHome discards the Home's Day Plan for its local date and plans it again
// through the normal path, explains it
// and sends "Day Plan ready" as a tick would. It is for staging, where the
// maintainer wants a fresh plan without waiting for tomorrow (REPLAN_ENABLED).
//
// Step 1 deletes the run under the Home lock, in a transaction of its own that
// commits, so step 2 sees no run. The assignments and explanations go with the run (ON DELETE CASCADE). The Home's
// "Day Plan ready" ledger rows for the date go too, or the nudge would be
// claimed already and a second replan of the day would send nothing.
//
// llm_calls is not touched: the daily cap still applies.
//
// A tick landing between step 1 and step 2 may plan the Home first. Then
// PlanHome answers AlreadyPlanned, nothing is explained or nudged twice (the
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
	outcome, err := p.PlanHome(ctx, homeID, now)
	if err != nil {
		return "", err
	}
	if outcome == Planned {
		p.finishPlanned(ctx, []HomeDay{{ID: homeID, Date: date}}, now)
	}
	p.log.Info("home replanned", "home", homeID, "outcome", string(outcome))
	return outcome, nil
}

// sendNudges sends "Day Plan ready" for the Homes this tick planned (not for
// ones already planned or rejected), then "weekly insight ready" for the
// insights written (none on a replan), under one deadline. A panic is logged and swallowed: nothing here may change the answer.
func (p *Planner) sendNudges(ctx context.Context, planned []string, written []insight.Stored, now time.Time) {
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
	if len(written) > 0 {
		p.nudge.WeeklyInsightReady(ctx, written, now)
	}
}

// DueHomes returns the ids of the Homes whose local time at now is at or past
// their Allocation time and that have no run for their local date. "At or
// past", not "equal", so a late or skipped tick, or a daylight-saving gap that
// skips the exact time, still plans the Home once. A Home with an unknown
// timezone is logged and skipped.
//
// Known limits: a timezone changed after the day's run can change the local
// date, so a Home may be planned twice in 24 hours; an Allocation time changed
// after the run counts from tomorrow.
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
// since local midnight. It is the one scan behind DueHomes: the zone conversion, the skip of an unknown zone (logged)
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
// Steps, all in one transaction (refreshedHomeTx): lock the Home, bring the
// Tasks up to date for the date the lock returned, look for the day's run,
// build the State, have the Allocator plan and Check referee it, and store the
// run with its assignments. The lock makes overlapping invocations plan once,
// and the unique key on the run is the last guard. A crash leaves nothing
// half-written.
func (p *Planner) PlanHome(ctx context.Context, homeID string, now time.Time) (Outcome, error) {
	var (
		run     runRecord
		date    allocation.Date
		outcome = Planned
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
		st, err := loadState(ctx, tx, homeID, date)
		if err != nil {
			return err
		}
		run = p.propose(st)
		// A savepoint, so a unique violation does not abort the transaction.
		sp, err := tx.Begin(ctx)
		if err != nil {
			return fmt.Errorf("plan home: %w", err)
		}
		defer sp.Rollback(ctx) //nolint:errcheck // a no-op after Commit
		if _, err := store(ctx, sp, homeID, date, now, run); err != nil {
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
		return nil
	})
	if err != nil {
		return "", err
	}
	if outcome == AlreadyPlanned {
		return AlreadyPlanned, nil
	}

	if run.outcome == Rejected {
		p.log.Error("allocator proposal rejected by the checker", "home", homeID, "date", date.Time().Format(time.DateOnly),
			"allocator", run.allocator, "violations", len(run.reasons.Violations), "reason", run.reasons.Error)
		return Rejected, nil
	}
	p.log.Info("day planned", "home", homeID, "date", date.Time().Format(time.DateOnly), "allocator", run.allocator,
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
}

// propose has the Allocator plan st, the State under the Home lock, and
// referees the plan with Check: a plan is stored only when it passes (ADR
// 0004). A proposal that errors or breaks a rule is a rejected run with
// nothing assigned.
func (p *Planner) propose(st loaded) runRecord {
	rec := runRecord{allocator: p.alloc.Name(), outcome: Planned,
		reasons: reasons{Energy: st.energy, Pool: []pooled{}}}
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

func violationsOf(vs []allocation.Violation) []violation {
	out := make([]violation, 0, len(vs))
	for _, v := range vs {
		out = append(out, violation{Kind: string(v.Kind), TaskID: v.TaskID, ResidentID: v.ResidentID, Level: string(v.Level), Detail: v.Detail})
	}
	return out
}
