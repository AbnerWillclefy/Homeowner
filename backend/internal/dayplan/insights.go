package dayplan

import (
	"context"
	"fmt"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/insight"
)

// writeInsights has the insight writer write the weekly insights due at now,
// within its own budget so a slow model cannot eat the nudge deadline. A Resident
// is due on a Monday, once their Home's local time is at or past its Allocation
// time; it does not matter whether the Home was planned (early, or with a
// rejected run). Best effort like explainHomes: nothing here may change the
// tick, and a panic is logged and swallowed.
func (p *Planner) writeInsights(ctx context.Context, now time.Time) (stored []insight.Stored) {
	if p.insights == nil {
		return nil
	}
	defer func() {
		if r := recover(); r != nil {
			p.log.Error("insights panicked", "panic", fmt.Sprint(r))
			stored = nil
		}
	}()
	homes, err := localHomes(ctx, p.db, p.log, now)
	if err != nil {
		p.log.Error("insights: list homes failed", "error", err.Error())
		return nil
	}
	var due []insight.Home
	for _, h := range homes {
		if h.date.Weekday() == int(time.Monday) && h.local >= h.alloc {
			due = append(due, insight.Home{ID: h.id, Date: h.date})
		}
	}
	if len(due) == 0 {
		return nil
	}
	return p.insights.WriteDue(ctx, due, now, time.Now().Add(p.insightBudget))
}
