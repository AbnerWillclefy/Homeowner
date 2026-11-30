package finance_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// seedEdgeCard leaves the card with typed days 5 and 12, a bank bill closed on 3 November, due on 12 November,
// paid by a debit off the checking account, and the given charges (day, cents, bill provider id or "").
func seedEdgeCard(t *testing.T, app *apitest.App, totalCents int64, charges ...[3]any) {
	t.Helper()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := app.DB.Exec(context.Background(), q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`DELETE FROM finance_card_bills;
		DELETE FROM finance_transactions t USING finance_sources s WHERE s.id = t.source_id AND s.kind = 'credit_card';
		UPDATE finance_sources SET bill_close_day = 5, bill_due_day = 12 WHERE kind = 'credit_card'`)
	exec(`INSERT INTO finance_card_bills (user_id, source_id, provider_id, closes_on, due_on, total_cents)
		SELECT user_id, id, 'nov', '2026-11-03', '2026-11-12', $1 FROM finance_sources WHERE kind = 'credit_card'`, totalCents)
	exec(fmt.Sprintf(`INSERT INTO finance_transactions (user_id, source_id, provider_id, posted_on, amount_cents, currency, description,
		merchant_key, type, type_set_by, created_at, updated_at)
		SELECT user_id, id, gen_random_uuid()::text, '2026-11-07', %d, 'BRL', 'pagamento', 'PAGAMENTO', 'transfer', 'auto', now(), now()
		FROM finance_sources WHERE kind = 'checking' LIMIT 1`, -totalCents))
	for _, c := range charges {
		var bill *string
		if s := c[2].(string); s != "" {
			bill = &s
		}
		exec(`INSERT INTO finance_transactions (user_id, source_id, provider_id, posted_on, amount_cents, currency, description,
			merchant_key, type, type_set_by, spending_category, category_set_by, bill_provider_id, created_at, updated_at)
			SELECT user_id, id, gen_random_uuid()::text, $1::date, $2, 'BRL', 'seed', 'SEED', 'expense', 'auto', 'groceries', 'user', $3, now(), now()
			FROM finance_sources WHERE kind = 'credit_card'`, c[0], -c[1].(int64), bill)
	}
}

func novemberCard(t *testing.T, ana *apitest.Client) outlookCard {
	t.Helper()
	res := ana.Get("/me/finance/commitments?from=2026-11")
	apitest.ExpectStatus(t, res, http.StatusOK)
	var b outlookBody
	if err := json.Unmarshal(res.Raw, &b); err != nil || len(b.Months[0].Cards) != 1 {
		t.Fatalf("commitments = %s, %v", res.Raw, err)
	}
	return b.Months[0].Cards[0]
}

// The bank's paid bill of 400.00 holds the charges up to and including its closing day: the open bill is what
// came after. The 300.00 is dated 3 October, which counts on a bill due before the month asked, so the sums only
// match when the rows read reach back that far.
func TestCommitmentsOpenBillLeavesOutTheClosingDayChargesTheBankBilled(t *testing.T) {
	t.Parallel()
	app, users := startSync(t, []string{"ana@example.com"})
	app.RunFinanceSync(t)
	seedEdgeCard(t, app, 40000, [3]any{"2026-10-03", int64(30000), ""}, [3]any{"2026-11-03", int64(10000), ""}, [3]any{"2026-11-06", int64(5000), ""})
	if c := novemberCard(t, users["ana@example.com"]); c.AmountCents != 5000 || c.HeldFrom == nil || *c.HeldFrom != "2026-11-04" {
		t.Errorf("open bill = %+v, want 5000 holding from 2026-11-04", c)
	}
}

// A charge that names the bank's bill is in it, whatever the total says and whatever its date.
func TestCommitmentsAChargeNamingTheClosedBillIsNotInTheOpenOne(t *testing.T) {
	t.Parallel()
	app, users := startSync(t, []string{"ana@example.com"})
	app.RunFinanceSync(t)
	seedEdgeCard(t, app, 12345, [3]any{"2026-11-03", int64(10000), "nov"}, [3]any{"2026-11-06", int64(3000), "nov"}, [3]any{"2026-11-06", int64(5000), ""})
	ana := users["ana@example.com"]
	if c := novemberCard(t, ana); c.AmountCents != 5000 {
		t.Errorf("open bill = %+v, want 5000, only the charge that names no bill", c)
	}
	// both named charges count on the closed bill's due day, 12 November, not on typed days
	res := ana.Get("/me/finance/transactions?month=2026-11")
	apitest.ExpectStatus(t, res, http.StatusOK)
	var body struct {
		Transactions []struct{ PostedOn, CountsOn string }
	}
	if err := json.Unmarshal(res.Raw, &body); err != nil {
		t.Fatal(err)
	}
	named := 0
	for _, tx := range body.Transactions {
		if tx.PostedOn == "2026-11-06" && tx.CountsOn == "2026-11-12" || tx.PostedOn == "2026-11-03" && tx.CountsOn == "2026-11-12" {
			named++
		}
	}
	if named != 2 {
		t.Errorf("transactions counting on 2026-11-12 = %d, want the two naming the bill: %s", named, res.Raw)
	}
}
