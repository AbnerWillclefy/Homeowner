package finance_test

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/pluggy/pluggytest"
)

const ana, bob = "ana@example.com", "bob@example.com"

func startPluggy(t *testing.T, opts ...apitest.Option) (*apitest.App, *apitest.Client) {
	t.Helper()
	opts = append(opts, apitest.WithFinance(apitest.FinanceTestKey(), ana, bob), apitest.WithPluggy())
	app := apitest.Start(t, opts...)
	return app, app.SignInAs(ana)
}

func saveRealCredentials(t *testing.T, c *apitest.Client) {
	t.Helper()
	res := c.Put("/me/finance/credentials", map[string]any{"clientId": pluggytest.ClientID, "clientSecret": pluggytest.ClientSecret})
	if res.Status != http.StatusNoContent {
		t.Fatalf("save credentials = %d %s", res.Status, res.Raw)
	}
}

func count(t *testing.T, app *apitest.App, table string) (n int) {
	t.Helper()
	if err := app.DB.QueryRow(context.Background(), `SELECT count(*) FROM `+table).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestConnectToken(t *testing.T) {
	t.Parallel()
	app, c := startPluggy(t)

	if res := c.Post("/me/finance/connect-token", nil); res.Status != http.StatusConflict || res.Body["error"] != "no credentials" {
		t.Errorf("without credentials = %d %s, want 409", res.Status, res.Raw)
	}

	c.Put("/me/finance/credentials", map[string]any{"clientId": pluggytest.ClientID, "clientSecret": "wrong-secret"})
	if res := c.Post("/me/finance/connect-token", nil); res.Status != http.StatusUnprocessableEntity || res.Body["error"] != "pluggy_credentials_rejected" {
		t.Errorf("wrong credentials = %d %s, want 422", res.Status, res.Raw)
	}

	saveRealCredentials(t, c)
	res := c.Post("/me/finance/connect-token", nil)
	if res.Status != http.StatusOK || res.Body["connectToken"] != pluggytest.ConnectToken || res.Body["includeSandbox"] != true {
		t.Errorf("connect token = %d %s", res.Status, res.Raw)
	}
	if strings.Contains(string(res.Raw), pluggytest.APIKey) || app.Logs.Contains(pluggytest.APIKey) {
		t.Error("the API key leaked")
	}
}

func TestConnectTokenOmitsSandboxInProduction(t *testing.T) {
	t.Parallel()
	_, c := startPluggy(t, apitest.WithEnvironment("production"))
	saveRealCredentials(t, c)
	if res := c.Post("/me/finance/connect-token", nil); res.Body["includeSandbox"] != false {
		t.Errorf("production = %s, want includeSandbox false", res.Raw)
	}
}

func TestPluggyFailureIsCalmAndLeaksNothing(t *testing.T) {
	t.Parallel()
	app, c := startPluggy(t)
	saveRealCredentials(t, c)
	app.Pluggy.Fail("/connect_token", http.StatusInternalServerError)
	app.Pluggy.Fail("/items/"+pluggytest.ItemID, http.StatusBadGateway)

	responses := []apitest.Response{
		c.Post("/me/finance/connect-token", nil),
		c.Post("/me/finance/items", map[string]any{"itemId": pluggytest.ItemID}),
	}
	for _, res := range responses {
		if res.Status != http.StatusBadGateway || res.Body["error"] != "pluggy unavailable" {
			t.Errorf("failure = %d %s, want 502 pluggy unavailable", res.Status, res.Raw)
		}
		for _, secret := range []string{pluggytest.ClientID, pluggytest.ClientSecret, pluggytest.APIKey, pluggytest.FailBody} {
			if strings.Contains(string(res.Raw), secret) || app.Logs.Contains(secret) {
				t.Errorf("%q leaked into a response or the logs", secret)
			}
		}
	}
}

func TestConnectItemCreatesSourcesOnce(t *testing.T) {
	t.Parallel()
	app, c := startPluggy(t)
	saveRealCredentials(t, c)
	body := map[string]any{"itemId": pluggytest.ItemID}

	res := c.Post("/me/finance/items", body)
	if res.Status != http.StatusOK {
		t.Fatalf("connect = %d %s", res.Status, res.Raw)
	}
	sources, _ := res.Body["sources"].([]any)
	kinds := map[string]string{}
	for _, s := range sources {
		m := s.(map[string]any)
		kinds[m["name"].(string)] = m["kind"].(string) + "/" + m["currency"].(string)
	}
	if len(sources) != 2 || kinds["Conta Corrente"] != "checking/BRL" || len(kinds) != 2 {
		t.Errorf("sources = %s", res.Raw)
	}
	if !strings.Contains(string(res.Raw), `"kind":"credit_card"`) {
		t.Errorf("no credit_card source in %s", res.Raw)
	}
	if res := c.Post("/me/finance/items", body); res.Status != http.StatusOK {
		t.Fatalf("repeat = %d %s", res.Status, res.Raw)
	}
	if items, sources := count(t, app, "finance_items"), count(t, app, "finance_sources"); items != 1 || sources != 2 {
		t.Errorf("after repeat: %d items, %d sources, want 1 and 2", items, sources)
	}
	var complete bool
	if err := app.DB.QueryRow(context.Background(), `SELECT import_complete FROM finance_items`).Scan(&complete); err != nil || complete {
		t.Errorf("import_complete = %v, %v, want false", complete, err)
	}

	st := c.Get("/me/finance")
	if st.Body["importing"] != true || st.Body["lastSyncedAt"] != nil || len(st.Body["sources"].([]any)) != 2 || st.Body["configured"] != true {
		t.Errorf("status = %s", st.Raw)
	}
	other := app.SignInAs(bob).Get("/me/finance")
	if len(other.Body["sources"].([]any)) != 0 || other.Body["importing"] != false {
		t.Errorf("another User sees %s", other.Raw)
	}
}

func TestConnectItemRefusals(t *testing.T) {
	t.Parallel()
	app, c := startPluggy(t)
	saveRealCredentials(t, c)

	if res := c.Post("/me/finance/items", map[string]any{"itemId": "not-a-uuid"}); res.Status != http.StatusBadRequest {
		t.Errorf("bad id = %d %s, want 400", res.Status, res.Raw)
	}
	if res := c.Post("/me/finance/items", map[string]any{"itemId": pluggytest.UnknownItemID}); res.Status != http.StatusNotFound || res.Body["error"] != "item not found" {
		t.Errorf("unknown item = %d %s, want 404", res.Status, res.Raw)
	}
	if res := c.Post("/me/finance/items", map[string]any{"itemId": pluggytest.EmptyItemID}); res.Status != http.StatusUnprocessableEntity || res.Body["error"] != "no supported accounts" {
		t.Errorf("item without accounts = %d %s, want 422", res.Status, res.Raw)
	}
	if n := count(t, app, "finance_items"); n != 0 {
		t.Errorf("%d items stored after refusals", n)
	}
	noCreds := app.SignInAs(bob)
	if res := noCreds.Post("/me/finance/items", map[string]any{"itemId": pluggytest.ItemID}); res.Status != http.StatusConflict {
		t.Errorf("without credentials = %d %s, want 409", res.Status, res.Raw)
	}
}

func TestFinanceRowsGoWithTheUser(t *testing.T) {
	t.Parallel()
	app, c := startPluggy(t)
	saveRealCredentials(t, c)
	c.Post("/me/finance/items", map[string]any{"itemId": pluggytest.ItemID})
	if _, err := app.DB.Exec(context.Background(), `DELETE FROM users`); err != nil {
		t.Fatal(err)
	}
	if n := count(t, app, "finance_items") + count(t, app, "finance_sources"); n != 0 {
		t.Errorf("%d finance rows survived the User", n)
	}
}

// Connecting an Item again refreshes its Sources but keeps a card's days when
// the User already has some.
func TestReconnectKeepsTheCardBillDaysAlreadyStored(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name, set     string
		closeDay, due int
	}{
		{"both empty are filled from Pluggy", `bill_close_day = NULL, bill_due_day = NULL`, 7, 12},
		{"both typed are kept", `bill_close_day = 3, bill_due_day = 10`, 3, 10},
		{"one typed is kept", `bill_close_day = 3, bill_due_day = NULL`, 3, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			app, users := startSync(t, []string{"ana@example.com"})
			if _, err := app.DB.Exec(context.Background(), `UPDATE finance_sources SET `+tc.set+` WHERE kind = 'credit_card'`); err != nil {
				t.Fatal(err)
			}
			if res := users["ana@example.com"].Post("/me/finance/items", map[string]any{"itemId": pluggytest.ItemID}); res.Status != http.StatusOK {
				t.Fatalf("reconnect = %d %s", res.Status, res.Raw)
			}
			if n := scalar(t, app, `SELECT count(*) FROM finance_sources WHERE kind = 'credit_card' AND COALESCE(bill_close_day, 0) = $1 AND COALESCE(bill_due_day, 0) = $2`, tc.closeDay, tc.due); n != 1 {
				t.Errorf("card days after reconnecting are not %d and %d", tc.closeDay, tc.due)
			}
		})
	}
}

func TestReconnectRestartsOnlyThatItemsImport(t *testing.T) {
	t.Parallel()
	app, users := startSync(t, []string{ana, bob})
	app.RunFinanceSync(t)
	if n := importComplete(t, app); n != 2 {
		t.Fatalf("%d Items finished their import, want 2", n)
	}
	if n := scalar(t, app, `SELECT count(*) FROM finance_sources WHERE import_cursor IS NULL`); n != 0 {
		t.Fatalf("%d Sources have no cursor after the sync, want 0", n)
	}
	// Seeded after the sync because the fake Pluggy does not know 'second'.
	if _, err := app.DB.Exec(context.Background(), `
		WITH i AS (INSERT INTO finance_items (user_id, pluggy_item_id, connected_at, connector_name, status, import_complete)
			SELECT id, 'second', now(), 'Other Bank', 'UPDATED', true FROM users WHERE email = $1 RETURNING id, user_id)
		INSERT INTO finance_sources (user_id, item_id, pluggy_account_id, kind, name, currency, import_cursor)
			SELECT user_id, id, 'acc', 'checking', 'Conta', 'BRL', '2026-05-01' FROM i`, ana); err != nil {
		t.Fatal(err)
	}
	if res := users[ana].Post("/me/finance/items", map[string]any{"itemId": pluggytest.ItemID}); res.Status != http.StatusOK {
		t.Fatalf("reconnect = %d %s", res.Status, res.Raw)
	}
	const own = ` FROM finance_items i JOIN users u ON u.id = i.user_id WHERE u.email = $1 AND i.pluggy_item_id = $2`
	const sources = ` FROM finance_sources s JOIN finance_items i ON i.id = s.item_id JOIN users u ON u.id = i.user_id WHERE u.email = $1 AND i.pluggy_item_id = $2`
	for _, tc := range []struct {
		name, email, item     string
		complete, wantSources int64
		wantCursors           int64 // Sources that keep a cursor
	}{
		{"the reconnected Item restarts", ana, pluggytest.ItemID, 0, 2, 0},
		{"Ana's other Item keeps its state", ana, "second", 1, 1, 1},
		{"Bob's Item keeps its state", bob, pluggytest.ItemID, 1, 2, 2},
	} {
		if n := scalar(t, app, `SELECT count(*)`+own+` AND i.import_complete = ($3 = 1)`, tc.email, tc.item, tc.complete); n != 1 {
			t.Errorf("%s: import_complete is not %d", tc.name, tc.complete)
		}
		if n := scalar(t, app, `SELECT count(*)`+sources, tc.email, tc.item); n != tc.wantSources {
			t.Fatalf("%s: %d Sources, want %d", tc.name, n, tc.wantSources)
		}
		if n := scalar(t, app, `SELECT count(*)`+sources+` AND s.import_cursor IS NOT NULL`, tc.email, tc.item); n != tc.wantCursors {
			t.Errorf("%s: %d Sources keep a cursor, want %d", tc.name, n, tc.wantCursors)
		}
	}
	if st := users[ana].Get("/me/finance"); st.Body["importing"] != true {
		t.Errorf("status = %s, want importing", st.Raw)
	}
}
