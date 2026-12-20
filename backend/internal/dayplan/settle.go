package dayplan

import (
	"context"
	"fmt"
	"time"
)

// settle has the settler write the rank ledger, within its own budget. Best
// effort like writeInsights: a failure is logged, a panic is logged and
// swallowed, and nothing here changes the tick's Summary or exit code.
func (p *Planner) settle(ctx context.Context, now time.Time) {
	if p.settler == nil {
		return
	}
	defer func() {
		if r := recover(); r != nil {
			p.log.Error("settle panicked", "panic", fmt.Sprint(r))
		}
	}()
	ctx, cancel := context.WithTimeout(ctx, settleBudget)
	defer cancel()
	if err := p.settler.Settle(ctx, now); err != nil {
		p.log.Error("settle failed", "error", err.Error())
	}
}
