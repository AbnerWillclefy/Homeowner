package admin

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// Worth is what the store reads for GET /admin/worth.
type Worth struct {
	Current  WorthCounts
	Previous WorthCounts
	// Days holds only the dates of the current window that have data.
	Days map[string]WorthCounts
	// MonthEstCostMicros and MonthUncostedCalls cover the UTC calendar month,
	// read by the same code as GET /admin/ai.
	MonthEstCostMicros int64
	MonthUncostedCalls int
}

// Worth reads the counts for the current window and the one before it, both
// lists of YYYY-MM-DD dates oldest first, and the UTC month of now, in one
// read-only transaction.
//
// Each measure is one query over prev.first..cur.last grouped by day. Every
// count is per day, so the days are then split in Go: those of the current
// window are kept and summed into Current, the rest are summed into Previous.
// The days therefore add up to Current by construction.
func (s *Store) Worth(ctx context.Context, cur, prev []string, now time.Time) (Worth, error) {
	out := Worth{Days: map[string]WorthCounts{}}
	from, to := prev[0], cur[len(cur)-1]
	inCurrent := make(map[string]bool, len(cur))
	for _, d := range cur {
		inCurrent[d] = true
	}
	perDay := map[string]*WorthCounts{}
	day := func(date string) *WorthCounts {
		c := perDay[date]
		if c == nil {
			c = &WorthCounts{}
			perDay[date] = c
		}
		return c
	}

	err := readOnly(ctx, s.db, func(tx pgx.Tx) error {
		err := scanDays(ctx, tx, "outcome", worthOutcomeSQL,
			[]any{from, to, outcomePlanned, reasonTaken, reasonRefused},
			func(rows pgx.Rows) error {
				var date string
				var a ArmOutcome
				if err := rows.Scan(&date, &a.Proposed, &a.Completed, &a.Refused); err != nil {
					return err
				}
				day(date).Outcome = a
				return nil
			})
		if err != nil {
			return err
		}

		err = scanDays(ctx, tx, "explanations", worthExplanationsSQL, []any{from, to, outcomePlanned},
			func(rows pgx.Rows) error {
				var date string
				var llm, pairs int
				if err := rows.Scan(&date, &llm, &pairs); err != nil {
					return err
				}
				// The same rule as readExplanationShare, applied per day.
				day(date).Explanations = WorthExplanations{LLM: llm, Template: max(pairs-llm, 0)}
				return nil
			})
		if err != nil {
			return err
		}

		out.MonthEstCostMicros, out.MonthUncostedCalls, err = readMonth(ctx, tx, now)
		return err
	})
	if err != nil {
		return Worth{}, err
	}
	for date, c := range perDay {
		if inCurrent[date] {
			out.Days[date] = *c
			out.Current = out.Current.add(*c)
		} else {
			out.Previous = out.Previous.add(*c)
		}
	}
	return out, nil
}

// scanDays runs one measure's query and hands each row to row, wrapping any
// error with the measure's name.
func scanDays(ctx context.Context, tx pgx.Tx, name, sql string, args []any, row func(rows pgx.Rows) error) error {
	rows, err := tx.Query(ctx, sql, args...)
	if err != nil {
		return fmt.Errorf("worth %s: %w", name, err)
	}
	defer rows.Close()
	for rows.Next() {
		if err := row(rows); err != nil {
			return fmt.Errorf("worth %s: %w", name, err)
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("worth %s: %w", name, err)
	}
	return nil
}

// add returns the sum of two sets of counts.
func (a WorthCounts) add(b WorthCounts) WorthCounts {
	a.Outcome = a.Outcome.add(b.Outcome)
	a.Explanations.LLM += b.Explanations.LLM
	a.Explanations.Template += b.Explanations.Template
	return a
}

func (a ArmOutcome) add(b ArmOutcome) ArmOutcome {
	return ArmOutcome{Proposed: a.Proposed + b.Proposed, Completed: a.Completed + b.Completed, Refused: a.Refused + b.Refused}
}

// worthOutcomeSQL: per plan date of the planned runs, the Tasks the plan
// proposed and how they ended. $3 is the planned outcome, $4 the taken
// assignment reason and $5 the refused pool reason.
//
// A proposed Task is a distinct (run, Task) assignment not taken from the pool
// (a two-person Task has two rows), or a refused entry of the run's pool. A
// refusal deletes the Task's assignment rows, so the two never overlap. The
// pool is read only when reasons->'pool' is an array. A Task is completed when
// it has a Completion on the plan date; completions.task_id is unique, so the
// join matches at most one row.
const worthOutcomeSQL = `
WITH runs AS (
    SELECT id, plan_date, reasons
      FROM allocation_runs
     WHERE plan_date BETWEEN $1::text::date AND $2::text::date AND outcome = $3
), proposed AS (
    SELECT r.plan_date, a.task_id, false AS refused
      FROM runs r
      JOIN (SELECT DISTINCT run_id, task_id FROM day_plan_assignments WHERE reason <> $4) a ON a.run_id = r.id
    UNION ALL
    SELECT r.plan_date, (e->>'taskId')::uuid, true
      FROM runs r
      CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof(r.reasons->'pool') = 'array' THEN r.reasons->'pool' ELSE '[]'::jsonb END) e
     WHERE e->>'reason' = $5
)
SELECT p.plan_date::text, count(*)::int, count(c.id)::int, count(*) FILTER (WHERE p.refused)::int
  FROM proposed p
  LEFT JOIN completions c ON c.task_id = p.task_id AND c.completed_on = p.plan_date
 GROUP BY 1`

// worthExplanationsSQL: per plan date of the planned runs ($3), the stored LLM
// texts and the distinct (run, Resident) pairs holding an assignment.
const worthExplanationsSQL = `
WITH planned AS (
    SELECT id, plan_date FROM allocation_runs
     WHERE plan_date BETWEEN $1::text::date AND $2::text::date AND outcome = $3
)
SELECT plan_date::text, sum(llm)::int, sum(pairs)::int
  FROM (
    SELECT p.plan_date, count(*) AS llm, 0 AS pairs
      FROM planned p JOIN day_plan_explanations e ON e.run_id = p.id GROUP BY 1
    UNION ALL
    SELECT p.plan_date, 0, count(*)
      FROM planned p
      JOIN (SELECT DISTINCT run_id, resident_id FROM day_plan_assignments) a ON a.run_id = p.id GROUP BY 1
  ) m
 GROUP BY 1`
