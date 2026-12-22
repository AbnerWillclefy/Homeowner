package dayplan

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/checkin"
)

// CheckIn stores a Resident's Check-in for the Home's local date at now and,
// when today's plan already exists, plans that one Resident again. It returns
// the local date the Check-in belongs to. Only old PWA builds call it until
// #1189 deletes it, and the Check-in no longer changes Energy or Restrictions.
//
// Everything happens in one transaction that locks the Home row as PlanHome
// does, so a Check-in and a job tick serialise:
//   - No run for the date yet: the Check-in is only saved. Nothing reads it.
//   - The run was rejected: the Check-in is saved and nothing else changes. The
//     day is taken and nothing is assigned (see Rejected).
//   - The run was planned: the Resident's Proposed Tasks are planned again (see
//     replanRun). Only those assignments and the run's reasons change; other
//     Residents' assignments, the run row and its allocator stay. A proposal
//     that errors or breaks a rule rolls back everything, the Check-in
//     included, and returns an error: an unchecked plan is never stored (ADR
//     0004).
func (p *Planner) CheckIn(ctx context.Context, homeID, residentID string, in checkin.CheckIn, now time.Time) (allocation.Date, error) {
	var (
		date      allocation.Date
		replanned *replanned
	)
	err := p.refreshedHomeTx(ctx, homeID, now, "check in", func(tx pgx.Tx, d allocation.Date) error {
		date = d
		if err := checkin.Save(ctx, tx, residentID, date, in, now); err != nil {
			return err
		}
		var err error
		replanned, err = p.replan(ctx, tx, homeID, residentID, date)
		return err
	})
	if err != nil {
		return 0, err
	}
	if replanned != nil {
		p.log.Info("resident planned again after a check-in", "home", homeID, "date", date.Time().Format(time.DateOnly),
			"assigned", replanned.assigned, "pooled", replanned.pooled)
	}
	return date, nil
}
