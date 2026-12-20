// Package nudge sends the pushes the Allocation job owns: "Day Plan ready" when
// the Home has just been planned and "weekly insight ready" when the tick has
// stored a Resident's weekly insight. Push is
// a best-effort nudge (ADR 0005): every failure here is logged and swallowed,
// and nothing in this package can fail or delay an Allocation. The caller runs
// it after planning (dayplan.Planner.RunDue).
//
// A ledger table (nudges) is claimed before each send, so a nudge goes out at
// most once per Resident, kind and local date, however many ticks run.
package nudge

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/insight"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/push"
)

const (
	// sendTimeout bounds one push. The deadline for all the nudging of a tick
	// belongs to the caller (dayplan); whatever is claimed and not yet sent when
	// it runs out is lost, by design.
	sendTimeout = 5 * time.Second

	// outcomeTimeout bounds the update that records a send's outcome.
	outcomeTimeout = 2 * time.Second
)

// Nudger sends the nudges. Build it with New; the zero value does nothing useful.
type Nudger struct {
	db     *pgxpool.Pool
	sender push.Sender
	subs   *push.Store
	log    *slog.Logger
}

// New returns a Nudger that sends through sender and prunes gone subscriptions
// from the database.
func New(db *pgxpool.Pool, sender push.Sender, log *slog.Logger) *Nudger {
	return &Nudger{db: db, sender: sender, subs: push.NewStore(db), log: log}
}

var _ dayplan.Nudger = (*Nudger)(nil)

// target is a Resident to nudge about one local date.
type target struct {
	residentID, homeID, userID string
	date                       allocation.Date
}

// DayPlanReady tells every Resident of each of the Homes that today's Day Plan
// is ready. The caller passes only Homes it has just planned.
func (n *Nudger) DayPlanReady(ctx context.Context, homeIDs []string, now time.Time) {
	if len(homeIDs) == 0 {
		return
	}
	all, err := n.residents(ctx, homeIDs, now)
	if err != nil {
		n.log.Error("day plan ready: find residents failed", "error", err.Error())
		return
	}
	n.deliver(ctx, all, push.KindDayPlanReady, push.Payload{
		Title: "Your Day Plan is ready",
		Body:  "See what is on your plate today.",
		URL:   "/",
		Kind:  push.KindDayPlanReady,
	}, now)
}

// WeeklyInsightReady tells each Resident whose weekly insight was just stored
// that it is ready. The ledger date is the Monday the insight is read on, the day
// the push goes out: one per insight, and the day the admin overview counts it. The payload carries no insight text.
func (n *Nudger) WeeklyInsightReady(ctx context.Context, written []insight.Stored, now time.Time) {
	if len(written) == 0 {
		return
	}
	ids := make([]string, len(written))
	weeks := make(map[string]allocation.Date, len(written))
	for i, w := range written {
		ids[i] = w.ResidentID
		weeks[w.ResidentID] = w.WeekStart
	}
	// Residents who left since are not in the result.
	rows, err := n.db.Query(ctx, `SELECT id, home_id, user_id FROM residents WHERE id = ANY($1::uuid[]) ORDER BY created_at, id`, ids)
	if err != nil {
		n.log.Error("weekly insight ready: find residents failed", "error", err.Error())
		return
	}
	defer rows.Close()
	var targets []target
	for rows.Next() {
		var t target
		if err := rows.Scan(&t.residentID, &t.homeID, &t.userID); err != nil {
			n.log.Error("weekly insight ready: find residents failed", "error", err.Error())
			return
		}
		t.date = weeks[t.residentID] + 7
		targets = append(targets, t)
	}
	if err := rows.Err(); err != nil {
		n.log.Error("weekly insight ready: find residents failed", "error", err.Error())
		return
	}
	rows.Close()
	n.deliver(ctx, targets, push.KindWeeklyInsight, push.Payload{
		Title: "Your weekly insight is ready",
		Body:  "See how your week went.",
		URL:   "/",
		Kind:  push.KindWeeklyInsight,
	}, now)
}

// residents lists the Residents of the Homes, each with the Home's local date
// at now, leaving out those away on that date. A Home with an unknown timezone
// is logged and skipped.
func (n *Nudger) residents(ctx context.Context, homeIDs []string, now time.Time) ([]target, error) {
	rows, err := n.db.Query(ctx, `
		SELECT r.id, r.home_id, r.user_id, h.timezone
		FROM residents r JOIN homes h ON h.id = r.home_id
		WHERE r.home_id = ANY($1::uuid[])
		  AND NOT EXISTS (SELECT 1 FROM user_away_periods a WHERE a.user_id = r.user_id
		                  AND ($2::timestamptz AT TIME ZONE h.timezone)::date BETWEEN a.starts_on AND a.ends_on)
		ORDER BY r.created_at, r.id`, homeIDs, now)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []target
	for rows.Next() {
		var t target
		var zone string
		if err := rows.Scan(&t.residentID, &t.homeID, &t.userID, &zone); err != nil {
			return nil, err
		}
		t.date, err = dayplan.LocalDate(zone, now)
		if err != nil {
			n.log.Warn("home skipped: unknown timezone", "home", t.homeID, "timezone", zone)
			continue
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

// deliver sends payload to every device of each target Resident that has one,
// claiming the ledger row first so a repeat sends nothing. Errors are logged.
func (n *Nudger) deliver(ctx context.Context, targets []target, kind string, payload push.Payload, now time.Time) {
	if len(targets) == 0 {
		return
	}
	userIDs := make([]string, 0, len(targets))
	for _, t := range targets {
		userIDs = append(userIDs, t.userID)
	}
	subs, err := n.subs.ListByUsers(ctx, userIDs, push.AppHomeowner)
	if err != nil {
		n.log.Error("nudge: list subscriptions failed", "kind", kind, "error", err.Error())
		return
	}

	// Only Residents with a device are claimed, so one who subscribes later in
	// the window can still be nudged.
	var withDevice []target
	var ids []string
	var dates []time.Time
	for _, t := range targets {
		if len(subs[t.userID]) > 0 {
			withDevice = append(withDevice, t)
			ids = append(ids, t.residentID)
			dates = append(dates, t.date.Time())
		}
	}
	if len(withDevice) == 0 {
		return
	}
	rows, err := n.db.Query(ctx, `
		INSERT INTO nudges (resident_id, kind, local_date, sent_at)
		SELECT t.resident_id, $3, t.local_date, $4 FROM unnest($1::uuid[], $2::date[]) AS t(resident_id, local_date)
		ON CONFLICT DO NOTHING
		RETURNING resident_id`, ids, dates, kind, now)
	if err != nil {
		n.log.Error("nudge: claim failed", "kind", kind, "error", err.Error())
		return
	}
	claimed, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		n.log.Error("nudge: claim failed", "kind", kind, "error", err.Error())
		return
	}
	isClaimed := map[string]bool{}
	for _, id := range claimed {
		isClaimed[id] = true
	}

	for _, t := range withDevice {
		if !isClaimed[t.residentID] {
			continue
		}
		outcome, attempted := n.sendToDevices(ctx, t, kind, subs[t.userID], payload)
		if attempted {
			n.recordOutcome(ctx, t, kind, outcome)
		}
		if ctx.Err() != nil {
			return
		}
	}
}

// The outcomes a nudge row can hold. They match the CHECK on nudges.outcome.
const (
	OutcomeDelivered = "delivered"
	OutcomeFailed    = "failed"
	OutcomeGone      = "gone"
)

// outcomeRank orders the outcomes of one Resident's devices: the best wins.
var outcomeRank = map[string]int{OutcomeGone: 0, OutcomeFailed: 1, OutcomeDelivered: 2}

// sendToDevices pushes to each of a Resident's devices and combines the
// answers: delivered if any device accepted, else failed if any failed, else
// gone. attempted is false when the deadline ended before the first send.
func (n *Nudger) sendToDevices(ctx context.Context, t target, kind string, devices []push.Subscription, payload push.Payload) (outcome string, attempted bool) {
	for _, sub := range devices {
		if ctx.Err() != nil {
			n.log.Warn("nudge: deadline reached, the rest is dropped", "kind", kind)
			break
		}
		sctx, cancel := context.WithTimeout(ctx, sendTimeout)
		err := n.subs.Deliver(sctx, n.sender, sub, payload)
		cancel()
		got := OutcomeDelivered
		if err != nil {
			n.log.Warn("nudge: send failed", "kind", kind, "home", t.homeID, "resident", t.residentID, "error", err.Error())
			got = OutcomeFailed
			if errors.Is(err, push.ErrGone) {
				got = OutcomeGone
			}
		}
		if !attempted || outcomeRank[got] > outcomeRank[outcome] {
			outcome = got
		}
		attempted = true
	}
	return outcome, attempted
}

// recordOutcome stores the outcome on the claimed ledger row. It runs detached
// from ctx, because the nudge deadline may have ended during the send. A failure
// is logged and swallowed: the push has gone out either way.
func (n *Nudger) recordOutcome(ctx context.Context, t target, kind, outcome string) {
	uctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), outcomeTimeout)
	defer cancel()
	_, err := n.db.Exec(uctx, `
		UPDATE nudges SET outcome = $4
		WHERE resident_id = $1 AND kind = $2 AND local_date = $3`,
		t.residentID, kind, t.date.Time(), outcome)
	if err != nil {
		n.log.Warn("nudge: outcome update failed", "kind", kind, "home", t.homeID, "error", err.Error())
	}
}
