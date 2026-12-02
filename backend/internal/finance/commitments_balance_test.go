package finance_test

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

type balanceMonth struct {
	Month                                                string
	StartBalanceCents, IncomeCents                       *int64
	IncomeReceived                                       *bool
	EndBalanceCents, PaceEndBalanceCents                 *int64
	CardBillsDueLaterCents                               *int64
	LeftoverCents, PaceLeftoverCents, MonthlyIncomeCents *int64
}

type balanceBody struct {
	Months []balanceMonth
	Limits []struct {
		Category               string
		LimitCents, UsualCents int64
	}
}

func readBalance(t *testing.T, c *apitest.Client, from string) (balanceBody, apitest.Response) {
	t.Helper()
	res := c.Get("/me/finance/commitments?from=" + from)
	apitest.ExpectStatus(t, res, http.StatusOK)
	var b balanceBody
	if err := json.Unmarshal(res.Raw, &b); err != nil {
		t.Fatal(err)
	}
	return b, res
}

// balanceFixture is Ana on 2026-11-08 with a Monthly income of 10000.00 and nothing else counting: two checking
// Sources (latest balances 3000.00 and 700.00, an older day each that must not count) and a savings Source
// with 9000.00, so the start is 3700.00.
func balanceFixture(t *testing.T) (*apitest.App, *apitest.Client) {
	t.Helper()
	app, ana := seedMonth(t)
	exec(t, app, `DELETE FROM finance_transactions`)
	exec(t, app, `DELETE FROM finance_card_bills`)
	exec(t, app, `DELETE FROM finance_source_balances`)
	exec(t, app, `INSERT INTO finance_sources (user_id, item_id, pluggy_account_id, kind, name, currency)
		SELECT DISTINCT ON (user_id) user_id, item_id, 'chk2', 'checking', 'Second', 'BRL' FROM finance_sources WHERE kind = 'checking' AND user_id = (SELECT id FROM users WHERE email = 'ana@example.com')`)
	exec(t, app, `INSERT INTO finance_sources (user_id, item_id, pluggy_account_id, kind, name, currency)
		SELECT DISTINCT ON (user_id) user_id, item_id, 'sav', 'savings', 'Savings', 'BRL' FROM finance_sources WHERE kind = 'checking' AND user_id = (SELECT id FROM users WHERE email = 'ana@example.com')`)
	for _, r := range []struct {
		acct, day string
		cents     int64
	}{{"", "2026-11-01", 100000}, {"", "2026-11-07", 300000}, {"chk2", "2026-11-05", 50000}, {"chk2", "2026-11-08", 70000}, {"sav", "2026-11-08", 900000}} {
		exec(t, app, `INSERT INTO finance_source_balances (user_id, source_id, day, balance_cents)
			SELECT user_id, id, $2::date, $3 FROM finance_sources WHERE id = $1::uuid`, ownSource(t, app, r.acct), r.day, r.cents)
	}
	apitest.ExpectStatus(t, ana.Put("/me/finance/income", map[string]int64{"monthlyIncomeCents": 1000000}), http.StatusNoContent)
	return app, ana
}

// ownSource is the id of Ana's Source with that pluggy account id, or her first checking Source for "".
func ownSource(t *testing.T, app *apitest.App, acct string) string {
	t.Helper()
	var id string
	q := `SELECT id::text FROM finance_sources WHERE user_id = (SELECT id FROM users WHERE email = 'ana@example.com') AND pluggy_account_id = $1`
	if acct == "" {
		q = `SELECT id::text FROM finance_sources WHERE user_id = (SELECT id FROM users WHERE email = 'ana@example.com') AND kind = 'checking' AND pluggy_account_id <> 'chk2' AND $1 = '' ORDER BY id LIMIT 1`
	}
	if err := app.DB.QueryRow(context.Background(), q, acct).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// creditTo inserts a row of Ana's first checking Source: an income, an expense (groceries) or a transfer.
func creditTo(t *testing.T, app *apitest.App, id, typ, day string, cents int64) {
	t.Helper()
	var cat *string
	if typ == "expense" {
		cat = new("groceries")
	}
	exec(t, app, `INSERT INTO finance_transactions (user_id, source_id, provider_id, posted_on, amount_cents, currency, description,
			merchant_key, type, type_set_by, spending_category, category_set_by, created_at, updated_at)
		SELECT user_id, id, $1, $2::date, $3, 'BRL', $1, $1, $4, 'user', $5, CASE WHEN $5::text IS NULL THEN NULL ELSE 'user' END, now(), now()
		FROM finance_sources WHERE id = $6::uuid`, id, day, cents, typ, cat, ownSource(t, app, ""))
}

// expectIdentity: end = Leftover + card bills due later + what the start already holds (nothing is carried in this fixture).
func expectIdentity(t *testing.T, m balanceMonth, start int64) {
	t.Helper()
	if m.EndBalanceCents == nil || m.LeftoverCents == nil || m.CardBillsDueLaterCents == nil || m.PaceEndBalanceCents == nil || m.PaceLeftoverCents == nil {
		t.Fatalf("month = %+v, want every figure", m)
	}
	want := start
	if m.IncomeReceived != nil && *m.IncomeReceived {
		want -= 1000000 // the Leftover counts the Monthly income, the balance already holds it
	}
	if got := *m.EndBalanceCents - *m.LeftoverCents - *m.CardBillsDueLaterCents; got != want {
		t.Errorf("end - leftover - due later = %d, want %d", got, want)
	}
	if got := *m.PaceEndBalanceCents - *m.PaceLeftoverCents - *m.CardBillsDueLaterCents; got != want {
		t.Errorf("pace end - pace leftover - due later = %d, want %d", got, want)
	}
}

func expectMonth(t *testing.T, m balanceMonth, start, income int64, received bool, end int64) {
	t.Helper()
	if m.StartBalanceCents == nil || *m.StartBalanceCents != start || m.IncomeCents == nil || *m.IncomeCents != income ||
		m.IncomeReceived == nil || *m.IncomeReceived != received || m.EndBalanceCents == nil || *m.EndBalanceCents != end {
		t.Errorf("month = start %v income %v received %v end %v, want %d %d %v %d", m.StartBalanceCents, m.IncomeCents, m.IncomeReceived, m.EndBalanceCents, start, income, received, end)
	}
	if m.CardBillsDueLaterCents != nil { // the current month
		expectIdentity(t, m, start)
	}
}

func TestMonthEndStartsFromTheLatestCheckingBalances(t *testing.T) {
	t.Parallel()
	_, ana := balanceFixture(t)
	b, _ := readBalance(t, ana, "2026-11")
	// 3000.00 + 700.00; the savings Source and the older days are left out. The income is still to arrive.
	expectMonth(t, b.Months[0], 370000, 1000000, false, 1370000)
	if b.Months[0].CardBillsDueLaterCents == nil || *b.Months[0].CardBillsDueLaterCents != 0 {
		t.Errorf("due later = %v, want 0 on the current month", b.Months[0].CardBillsDueLaterCents)
	}
	// A later month starts where the previous one ends and brings the Monthly income.
	expectMonth(t, b.Months[1], 1370000, 1000000, false, 2370000)
	if b.Months[1].CardBillsDueLaterCents != nil {
		t.Errorf("december due later = %v, want it absent", b.Months[1].CardBillsDueLaterCents)
	}
}

func TestMonthEndSalaryArrivedIsNotAddedAgain(t *testing.T) {
	t.Parallel()
	app, ana := balanceFixture(t)
	creditTo(t, app, "salary", "income", "2026-11-05", 600000)
	creditTo(t, app, "pix", "income", "2026-11-06", 2000)
	b, _ := readBalance(t, ana, "2026-11")
	expectMonth(t, b.Months[0], 370000, 602000, true, 370000)
	expectMonth(t, b.Months[1], 370000, 1000000, false, 1370000)
}

func TestMonthEndPixBelowHalfTheIncomeIsNotTheSalary(t *testing.T) {
	t.Parallel()
	app, ana := balanceFixture(t)
	creditTo(t, app, "pix", "income", "2026-11-05", 499999)
	creditTo(t, app, "cashback", "income", "2026-11-06", 5000)
	b, _ := readBalance(t, ana, "2026-11")
	expectMonth(t, b.Months[0], 370000, 1000000, false, 1370000)
}

func TestMonthEndCardBillDueEarlyNextMonthCountsOnceInNextMonth(t *testing.T) {
	t.Parallel()
	app, ana := balanceFixture(t)
	exec(t, app, `INSERT INTO finance_card_bills (user_id, source_id, provider_id, closes_on, due_on, total_cents)
		SELECT user_id, id, 'nov', '2026-11-03', '2026-12-05', 80000 FROM finance_sources WHERE kind = 'credit_card'`)
	b, _ := readBalance(t, ana, "2026-11")
	nov := b.Months[0]
	expectMonth(t, nov, 370000, 1000000, false, 1370000)
	if nov.CardBillsDueLaterCents == nil || *nov.CardBillsDueLaterCents != 80000 {
		t.Errorf("due later = %v, want 80000", nov.CardBillsDueLaterCents)
	}
	// December pays it, and January does not.
	expectMonth(t, b.Months[1], 1370000, 1000000, false, 1370000+1000000-80000)
	expectMonth(t, b.Months[2], 1370000+1000000-80000, 1000000, false, 1370000+2000000-80000)
}

func TestMonthEndCardBillDueThisMonthIsStillToPay(t *testing.T) {
	t.Parallel()
	app, ana := balanceFixture(t)
	exec(t, app, `INSERT INTO finance_card_bills (user_id, source_id, provider_id, closes_on, due_on, total_cents)
		SELECT user_id, id, 'nov', '2026-11-03', '2026-11-20', 100000 FROM finance_sources WHERE kind = 'credit_card'`)
	b, _ := readBalance(t, ana, "2026-11")
	expectMonth(t, b.Months[0], 370000, 1000000, false, 1270000)
	if got := b.Months[0].CardBillsDueLaterCents; got == nil || *got != 0 {
		t.Errorf("due later = %v, want 0", got)
	}
}

func TestMonthEndATransferBetweenOwnAccountsChangesNothing(t *testing.T) {
	t.Parallel()
	app, ana := balanceFixture(t)
	_, before := readBalance(t, ana, "2026-11")
	creditTo(t, app, "out", "transfer", "2026-11-06", -20000)
	exec(t, app, `INSERT INTO finance_transactions (user_id, source_id, provider_id, posted_on, amount_cents, currency, description,
			merchant_key, type, type_set_by, created_at, updated_at)
		SELECT user_id, id, 'in', '2026-11-06', 20000, 'BRL', 'in', 'in', 'transfer', 'user', now(), now() FROM finance_sources WHERE pluggy_account_id = 'chk2'`)
	exec(t, app, `UPDATE finance_source_balances SET balance_cents = balance_cents - 20000 WHERE day = '2026-11-07'`)
	exec(t, app, `UPDATE finance_source_balances SET balance_cents = balance_cents + 20000 WHERE day = '2026-11-08' AND balance_cents = 70000`)
	_, after := readBalance(t, ana, "2026-11")
	if string(before.Raw) != string(after.Raw) {
		t.Errorf("after a transfer = %s, want %s", after.Raw, before.Raw)
	}
}

func TestMonthEndFiguresAreAbsentWithoutIncomeOrBeforeTheCurrentMonth(t *testing.T) {
	t.Parallel()
	_, ana := balanceFixture(t)
	keys := []string{"startBalanceCents", "incomeCents", "incomeReceived", "endBalanceCents", "paceEndBalanceCents", "cardBillsDueLaterCents"}
	raw := func(from string) []map[string]any {
		var body struct{ Months []map[string]any }
		if err := json.Unmarshal(ana.Get("/me/finance/commitments?from="+from).Raw, &body); err != nil {
			t.Fatal(err)
		}
		return body.Months
	}
	last := raw("2026-10")
	for _, k := range keys {
		if v, has := last[0][k]; has {
			t.Errorf("last month has %s = %v, want it absent", k, v)
		}
	}
	if _, has := last[1]["endBalanceCents"]; !has {
		t.Errorf("this month has no endBalanceCents: %v", last[1])
	}
	apitest.ExpectStatus(t, ana.Put("/me/finance/income", map[string]*int64{"monthlyIncomeCents": nil}), http.StatusNoContent)
	for i, m := range raw("2026-11") {
		for _, k := range keys {
			if v, has := m[k]; has {
				t.Errorf("month %d has %s = %v with no income, want it absent", i, k, v)
			}
		}
	}
}

func TestCommitmentsListsEachSpendingLimitWithItsUsualSpending(t *testing.T) {
	t.Parallel()
	app, ana := balanceFixture(t)
	if b, _ := readBalance(t, ana, "2026-11"); b.Limits == nil || len(b.Limits) != 0 {
		t.Fatalf("limits = %v, want an empty list", b.Limits)
	}
	for _, day := range []string{"2026-08-10", "2026-09-10", "2026-10-10"} {
		creditTo(t, app, "g"+day, "expense", day, -50000)
	}
	apitest.ExpectStatus(t, putLimit(ana, "groceries", map[string]int64{"limitCents": 100000}), http.StatusNoContent)
	apitest.ExpectStatus(t, putLimit(ana, "health", map[string]int64{"limitCents": 30000}), http.StatusNoContent)
	b, _ := readBalance(t, ana, "2026-11")
	type l = struct {
		Category               string
		LimitCents, UsualCents int64
	}
	if want := []l{{"groceries", 100000, 50000}, {"health", 30000, 0}}; !slices.Equal(b.Limits, want) {
		t.Errorf("limits = %v, want %v", b.Limits, want)
	}
}
