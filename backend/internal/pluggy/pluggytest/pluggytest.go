// Package pluggytest is a fake Pluggy: an httptest server that replays the
// sandbox capture in testdata/sandbox, so the real adapter runs in tests and
// CI never calls Pluggy. It is a separate package so the embedded fixtures
// never reach the production binary; only tests import it. The card
// transactions' amounts are negated from the capture: the sandbox signs a card
// purchase negative, real cards and Pluggy's docs sign it positive.
package pluggytest

import (
	"embed"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
)

//go:embed testdata/sandbox/*.json
var fixtures embed.FS

// What the fake accepts and serves; all but the credentials come from the capture.
const (
	ClientID      = "test-client-id"
	ClientSecret  = "test-client-secret"
	APIKey        = "test-api-key"
	ConnectToken  = "test-connect-token"
	ItemID        = "72ff2ef2-60b0-42d5-9514-7b9a55eb4267"
	UnknownItemID = "00000000-0000-4000-8000-0000000000ff"
	// EmptyItemID is an Item with no checking, savings or card accounts.
	EmptyItemID       = "00000000-0000-4000-8000-0000000000ee"
	CheckingAccountID = "7e5bc95d-85bb-4b3a-9b97-58d456872529"
	CardAccountID     = "8e09cce6-cf99-433f-9d73-f9bd99b9ca3f"
	// FailBody is the body a forced failure answers, so a test can check it
	// never reaches an error or a log.
	FailBody = "FIXTURE-BODY-must-not-leak"

	// secondPageCursor is the query the fake gives as "next" on the checking
	// account's first page; the capture fits in one page, so page 2 is synthetic.
	secondPageCursor = "?accountId=" + CheckingAccountID + "&after=synthetic-page-2"
)

// Server is the fake Pluggy.
type Server struct {
	*httptest.Server
	mu    sync.Mutex
	fails map[string]int
	usd   bool
	// nullBalances serves accounts.json with every balance null.
	nullBalances bool
	// item overrides the fixture Item's status and executionStatus when set.
	item *[2]string
	// nullLimits serves accounts.json with every credit limit null.
	nullLimits bool
	// onTransactions runs once, on the first transactions request.
	onTransactions func()
	calls          []string
	tokenBodies    []string
}

// Calls lists every request the fake received, as "METHOD /path", oldest first.
func (s *Server) Calls() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.calls...)
}

// ConnectTokenBodies lists the bodies POSTed to /connect_token, oldest first.
func (s *Server) ConnectTokenBodies() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.tokenBodies...)
}

// OnFirstTransactions runs f on the first transactions request, to change the
// app's state while a sync is running.
func (s *Server) OnFirstTransactions(f func()) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.onTransactions = f
}

// NewServer starts the fake and stops it when the test ends.
func NewServer(t testing.TB) *Server {
	s := &Server{fails: map[string]int{}}
	s.Server = httptest.NewServer(http.HandlerFunc(s.serve))
	t.Cleanup(s.Close)
	return s
}

// NullBalances makes the accounts answer with a null balance, as a bank that cannot read one does.
func (s *Server) NullBalances() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.nullBalances = true
}

// SetItemStatus makes the fixture Item answer with this status and executionStatus.
func (s *Server) SetItemStatus(status, executionStatus string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.item = &[2]string{status, executionStatus}
}

// NullCreditLimits makes the accounts answer with a null credit limit, as a connector that gives none.
func (s *Server) NullCreditLimits() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.nullLimits = true
}

// Fail makes every request to path (without its query) answer status with FailBody.
func (s *Server) Fail(path string, status int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.fails[path] = status
}

// AddUSDInvestment makes the fixture Item hold one more Investment, in USD.
func (s *Server) AddUSDInvestment() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.usd = true
}

func (s *Server) serve(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	s.calls = append(s.calls, r.Method+" "+r.URL.Path)
	status, failed := s.fails[r.URL.Path]
	usd, item := s.usd, s.item
	s.mu.Unlock()
	if failed {
		http.Error(w, FailBody, status)
		return
	}
	q := r.URL.Query()
	switch r.Method + " " + r.URL.Path {
	case "POST /auth":
		var body struct{ ClientID, ClientSecret string }
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&body)
		if body.ClientID != ClientID || body.ClientSecret != ClientSecret {
			serveFixture(w, 401, "auth_401.json")
			return
		}
		serveFixture(w, 200, "auth.json")
	case "POST /connect_token":
		if authorized(w, r) {
			body, _ := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<10))
			s.mu.Lock()
			s.tokenBodies = append(s.tokenBodies, string(body))
			s.mu.Unlock()
			serveFixture(w, 200, "connect_token.json")
		}
	case "GET /items/" + EmptyItemID, "GET /items/" + ItemID:
		if !authorized(w, r) {
			return
		}
		if item == nil {
			serveFixture(w, 200, "item.json")
			return
		}
		var body map[string]any
		_ = json.Unmarshal(fixture("item.json"), &body)
		body["status"], body["executionStatus"] = item[0], item[1]
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(body)
	case "GET /accounts":
		if !authorized(w, r) {
			return
		}
		if q.Get("itemId") == EmptyItemID {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"results":[]}`))
			return
		}
		if q.Get("itemId") != ItemID {
			serveFixture(w, 404, "item_404.json")
			return
		}
		s.mu.Lock()
		null, nullLimit := s.nullBalances, s.nullLimits
		s.mu.Unlock()
		if null || nullLimit {
			var out struct {
				Results []map[string]any `json:"results"`
			}
			_ = json.Unmarshal(fixture("accounts.json"), &out)
			for _, a := range out.Results {
				if null {
					a["balance"] = nil
				}
				if c, ok := a["creditData"].(map[string]any); ok && nullLimit {
					c["creditLimit"] = nil
				}
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(out)
			return
		}
		serveFixture(w, 200, "accounts.json")
	case "GET /bills":
		if !authorized(w, r) {
			return
		}
		if q.Get("accountId") == CardAccountID {
			serveFixture(w, 200, "bills.json")
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"results":[]}`))
	case "GET /investments":
		if !authorized(w, r) {
			return
		}
		if q.Get("itemId") == ItemID && usd {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"results":[{"id":"usd-1","name":"Treasury USD","currencyCode":"USD","balance":100,"value":100}]}`))
			return
		}
		if q.Get("itemId") == ItemID {
			serveFixture(w, 200, "investments.json")
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"results":[]}`))
	case "GET /v2/transactions":
		if authorized(w, r) {
			s.mu.Lock()
			hook := s.onTransactions
			s.onTransactions = nil
			s.mu.Unlock()
			if hook != nil {
				hook()
			}
			s.transactions(&dateFilter{ResponseWriter: w, from: q.Get("dateFrom"), to: q.Get("dateTo")}, q.Get("accountId"), q.Get("after"), q.Get("dateFrom") != "" && q.Get("dateTo") != "" || q.Get("after") != "")
		}
	default:
		// Includes GET /items/<other> and the removed v1 GET /transactions.
		serveFixture(w, 404, "item_404.json")
	}
}

func (s *Server) transactions(w http.ResponseWriter, account, after string, haveDates bool) {
	switch {
	case !haveDates:
		http.Error(w, "dateFrom and dateTo are required", http.StatusBadRequest)
	case account == CardAccountID && after == "":
		serveFixture(w, 200, "transactions_card_page1.json")
	case account == CheckingAccountID && after == "":
		// The capture fits in one page; point its "next" at the synthetic one.
		var page map[string]json.RawMessage
		_ = json.Unmarshal(fixture("transactions_checking_page1.json"), &page)
		page["next"], _ = json.Marshal(secondPageCursor)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(page)
	case account == CheckingAccountID && after == "synthetic-page-2":
		serveFixture(w, 200, "transactions_checking_page2_synthetic.json")
	default:
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"results":[],"next":null}`))
	}
}

// authorized answers 401 itself unless the request carries the fake's API key.
func authorized(w http.ResponseWriter, r *http.Request) bool {
	if r.Header.Get("X-API-KEY") == APIKey {
		return true
	}
	serveFixture(w, 401, "auth_401.json")
	return false
}

func fixture(name string) []byte {
	b, err := fixtures.ReadFile("testdata/sandbox/" + name)
	if err != nil {
		panic(err)
	}
	return b
}

func serveFixture(w http.ResponseWriter, status int, name string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(fixture(name))
}

// dateFilter drops the rows of a 200 transactions page dated outside
// [from, to] (YYYY-MM-DD, compared on the date's day), as Pluggy does; a page
// read by cursor carries no dates and passes whole.
type dateFilter struct {
	http.ResponseWriter
	from, to string
	status   int
}

func (f *dateFilter) WriteHeader(status int) {
	f.status = status
	f.ResponseWriter.WriteHeader(status)
}

func (f *dateFilter) Write(b []byte) (int, error) {
	if f.from == "" || f.status != 0 && f.status != http.StatusOK {
		return f.ResponseWriter.Write(b)
	}
	var page map[string]json.RawMessage
	var rows []map[string]json.RawMessage
	if json.Unmarshal(b, &page) != nil || json.Unmarshal(page["results"], &rows) != nil {
		return f.ResponseWriter.Write(b)
	}
	kept := []map[string]json.RawMessage{}
	for _, r := range rows {
		var date string
		if json.Unmarshal(r["date"], &date) == nil && len(date) >= 10 && date[:10] >= f.from && date[:10] <= f.to {
			kept = append(kept, r)
		}
	}
	page["results"], _ = json.Marshal(kept)
	out, _ := json.Marshal(page)
	if _, err := f.ResponseWriter.Write(out); err != nil {
		return 0, err
	}
	return len(b), nil
}
