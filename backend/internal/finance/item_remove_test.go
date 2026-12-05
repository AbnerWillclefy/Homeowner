package finance_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/pluggy/pluggytest"
)

// itemIDOf is the id of the User's first Item, from GET /me/finance.
func itemIDOf(t *testing.T, c *apitest.Client) string {
	t.Helper()
	list := items(t, c)
	if len(list) != 1 {
		t.Fatalf("items = %v, want one", list)
	}
	return list[0]["id"].(string)
}

func TestSourcesCarryTheirItemID(t *testing.T) {
	t.Parallel()
	_, users := startSync(t, []string{ana})
	c := users[ana]
	id := itemIDOf(t, c)
	sources := c.Get("/me/finance").Body["sources"].([]any)
	if len(sources) != 2 {
		t.Fatalf("sources = %v, want 2", sources)
	}
	for _, s := range sources {
		if got := s.(map[string]any)["itemId"]; got != id {
			t.Errorf("source itemId = %v, want %s", got, id)
		}
	}
}

func TestDeleteItemCascadesAndNeverCallsPluggy(t *testing.T) {
	t.Parallel()
	app, users := startSync(t, []string{ana, bob})
	app.RunFinanceSync(t)
	c, other := users[ana], users[bob]
	id, otherID := itemIDOf(t, c), itemIDOf(t, other)
	anaID := userID(t, app, ana)
	newInvestment(t, c, "Hand CDB", 100000, "reserve")

	// A bank-paid Bill payment pointing at one of the Item's Transactions.
	bill := c.Post("/me/finance/bills", map[string]any{"name": "Rent", "expectedCents": 150000, "dueDay": 5})
	apitest.ExpectStatus(t, bill, http.StatusCreated)
	if _, err := app.DB.Exec(t.Context(), `INSERT INTO finance_bill_payments (bill_id, user_id, month, paid_by, transaction_id, paid_at)
		SELECT $1, $2, '2026-11-01', 'bank', (SELECT id FROM finance_transactions WHERE user_id = $2 LIMIT 1), now()`, bill.Body["id"], anaID); err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{
		`SELECT count(*) FROM finance_sources WHERE user_id = $1`,
		`SELECT count(*) FROM finance_transactions WHERE user_id = $1`,
		`SELECT count(*) FROM finance_card_bills WHERE user_id = $1`,
		`SELECT count(*) FROM finance_source_balances b JOIN finance_sources s ON s.id = b.source_id WHERE s.user_id = $1`,
		`SELECT count(*) FROM finance_investments WHERE user_id = $1 AND item_id IS NOT NULL`,
		`SELECT count(*) FROM finance_investment_values v JOIN finance_investments i ON i.id = v.investment_id WHERE i.user_id = $1 AND i.item_id IS NOT NULL`,
	} {
		if scalar(t, app, q, anaID) == 0 {
			t.Fatalf("setup: no rows for %s", q)
		}
	}
	handValues := scalar(t, app, `SELECT count(*) FROM finance_investment_values v JOIN finance_investments i ON i.id = v.investment_id WHERE i.user_id = $1 AND i.item_id IS NULL`, anaID)
	otherBefore := rowsOf(t, app, userID(t, app, bob))
	calls := len(app.Pluggy.Calls())

	apitest.ExpectStatus(t, c.Delete("/me/finance/items/"+id), http.StatusNoContent)

	for _, q := range []string{
		`SELECT count(*) FROM finance_items WHERE user_id = $1`,
		`SELECT count(*) FROM finance_sources WHERE user_id = $1`,
		`SELECT count(*) FROM finance_transactions WHERE user_id = $1`,
		`SELECT count(*) FROM finance_card_bills WHERE user_id = $1`,
		`SELECT count(*) FROM finance_source_balances b WHERE b.user_id = $1`,
		`SELECT count(*) FROM finance_investments WHERE user_id = $1 AND item_id IS NOT NULL`,
	} {
		if n := scalar(t, app, q, anaID); n != 0 {
			t.Errorf("%d rows left for %s", n, q)
		}
	}
	if n := scalar(t, app, `SELECT count(*) FROM finance_investment_values WHERE user_id = $1`, anaID); n != handValues {
		t.Errorf("Investment values = %d, want only the hand Investment's %d", n, handValues)
	}
	if n := scalar(t, app, `SELECT count(*) FROM finance_investments WHERE user_id = $1 AND item_id IS NULL`, anaID); n != 1 {
		t.Errorf("hand Investments = %d, want 1", n)
	}
	if n := scalar(t, app, `SELECT count(*) FROM finance_bill_payments WHERE user_id = $1 AND paid_by = 'bank' AND transaction_id IS NULL`, anaID); n != 1 {
		t.Errorf("bank-paid Bill payments without a Transaction = %d, want 1", n)
	}
	if got := app.Pluggy.Calls(); len(got) != calls {
		t.Errorf("Pluggy was called: %v", got[calls:])
	}
	if got := rowsOf(t, app, userID(t, app, bob)); !slices.Equal(got, otherBefore) {
		t.Errorf("another User's rows changed: %v, want %v", got, otherBefore)
	}
	if got := items(t, other); len(got) != 1 || got[0]["id"] != otherID {
		t.Errorf("another User's Items = %v", got)
	}
	if res := c.Get("/me/finance"); len(res.Body["sources"].([]any)) != 0 || len(res.Body["items"].([]any)) != 0 {
		t.Errorf("status after delete = %s", res.Raw)
	}
	// A second DELETE finds nothing.
	apitest.ExpectStatus(t, c.Delete("/me/finance/items/"+id), http.StatusNotFound)
}

func TestDeleteItemRefusals(t *testing.T) {
	t.Parallel()
	app, users := startSync(t, []string{ana, bob})
	c := users[ana]
	bobItem := itemIDOf(t, users[bob])
	for _, tc := range []struct{ name, id string }{
		{"another User's Item", bobItem},
		{"malformed id", "not-a-uuid"},
		{"unknown uuid", "00000000-0000-4000-8000-000000000001"},
	} {
		res := c.Delete("/me/finance/items/" + tc.id)
		if res.Status != http.StatusNotFound || res.Body["error"] != "not found" {
			t.Errorf("%s = %d %s, want 404 not found", tc.name, res.Status, res.Raw)
		}
	}
	if n := scalar(t, app, `SELECT count(*) FROM finance_items`); n != 2 {
		t.Errorf("items = %d, want both kept", n)
	}
	if n := scalar(t, app, `SELECT count(*) FROM finance_sources WHERE user_id = $1`, userID(t, app, bob)); n != 2 {
		t.Errorf("another User's sources = %d, want 2", n)
	}
}

func TestDeleteItemWorksWithoutCredentials(t *testing.T) {
	t.Parallel()
	app, users := startSync(t, []string{ana})
	c := users[ana]
	id := itemIDOf(t, c)
	apitest.ExpectStatus(t, c.Delete("/me/finance/credentials"), http.StatusNoContent)
	apitest.ExpectStatus(t, c.Delete("/me/finance/items/"+id), http.StatusNoContent)
	if n := scalar(t, app, `SELECT count(*) FROM finance_items`); n != 0 {
		t.Errorf("items = %d, want 0", n)
	}
}

func TestItemConnectToken(t *testing.T) {
	t.Parallel()
	app, users := startSync(t, []string{ana, bob})
	c := users[ana]
	id := itemIDOf(t, c)
	path := "/me/finance/items/" + id + "/connect-token"

	res := c.Post(path, nil)
	if res.Status != http.StatusOK || res.Body["connectToken"] != pluggytest.ConnectToken || res.Body["updateItem"] != pluggytest.ItemID || res.Body["includeSandbox"] != true {
		t.Fatalf("item connect token = %d %s", res.Status, res.Raw)
	}
	if got := app.Pluggy.ConnectTokenBodies(); len(got) != 1 || strings.TrimSpace(got[0]) != `{"itemId":"`+pluggytest.ItemID+`"}` {
		t.Errorf("connect_token bodies = %q", got)
	}

	// Another User's Item and a malformed id are 404 before any Pluggy call.
	calls := len(app.Pluggy.Calls())
	for _, p := range []string{"/me/finance/items/" + itemIDOf(t, users[bob]) + "/connect-token", "/me/finance/items/not-a-uuid/connect-token"} {
		if res := c.Post(p, nil); res.Status != http.StatusNotFound || res.Body["error"] != "not found" {
			t.Errorf("%s = %d %s, want 404", p, res.Status, res.Raw)
		}
	}
	if got := app.Pluggy.Calls(); len(got) != calls {
		t.Errorf("Pluggy was called for a refused Item: %v", got[calls:])
	}

	// The plain token still carries no item.
	apitest.ExpectStatus(t, c.Post("/me/finance/connect-token", nil), http.StatusOK)
	if got := app.Pluggy.ConnectTokenBodies(); strings.TrimSpace(got[len(got)-1]) != `{}` {
		t.Errorf("plain connect_token body = %q, want {}", got[len(got)-1])
	}

	apitest.ExpectStatus(t, c.Delete("/me/finance/credentials"), http.StatusNoContent)
	if res := c.Post(path, nil); res.Status != http.StatusConflict {
		t.Errorf("without credentials = %d %s, want 409", res.Status, res.Raw)
	}
}
