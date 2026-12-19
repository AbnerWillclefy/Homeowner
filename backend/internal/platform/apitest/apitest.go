// Package apitest is the harness for black-box API tests (seam 1). It runs the
// real HTTP server against a real, isolated Postgres database, with the
// outside world faked at its boundary.
//
// App.SignInAs(email) returns a client signed in through the fake token
// verifier, never real Cognito. Later tickets add the fake LLM client and wire
// it into server.Deps in Start.
package apitest

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/finance"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/insight"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/nfce"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/nfce/nfcetest"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/nudge"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/photos"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/auth"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/clock"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/config"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/db"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/pluggy"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/pluggy/pluggytest"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/push"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/server"
)

// StartTime is the fixed instant the fake clock starts at (not midnight).
var StartTime = time.Date(2026, 3, 4, 9, 0, 0, 0, time.UTC)

// App is a running API for one test.
type App struct {
	URL   string
	Clock *clock.Fake
	DB    *pgxpool.Pool
	Logs  *LogBuffer
	// Push is the fake Web Push sender; nil unless started WithPush.
	Push *push.Fake
	// Photos is the fake object store; nil unless started WithPhotos.
	Photos *photos.Fake
	// Voice is the fake model behind voice; nil unless started WithVoice.
	Voice *llmalloc.FakeClient
	// Chat is the scripted model behind the finance chat; nil unless started WithChat.
	Chat *llmalloc.ScriptedClient
	// ReceiptReader is the fake model behind receipt photos; nil unless started
	// WithReceiptReader.
	ReceiptReader *llmalloc.FakeClient
	// NFCe is the fake SEFAZ server; nil unless started WithNFCe.
	NFCe *nfcetest.Server
	// Pluggy is the fake Pluggy server; nil unless started WithPluggy.
	Pluggy *pluggytest.Server
	// Auth is the fake token verifier; nil when started WithoutAuth.
	Auth *auth.Fake
	// Planner is the Allocation job's planner over the same database. It
	// plans with the baseline allocator unless UseAllocator replaces it.
	Planner *dayplan.Planner
	// FinanceSyncer is the finance sync over the same database and fake Pluggy;
	// nil unless started with a finance key and WithPluggy.
	FinanceSyncer *finance.Syncer
	// FinanceReminders sends the Bill reminders through the fake Web Push
	// sender; nil unless started WithPush.
	FinanceReminders *finance.Reminders

	queries  *queryCounter
	alloc    *swapAllocator
	nudger   dayplan.Nudger
	llm      dayplan.Option
	insights dayplan.Option
	llmCfg   dayplan.LLMConfig
}

// swapAllocator is the Allocator the server and the job share, so a test can
// change it after the server started.
type swapAllocator struct {
	mu    sync.Mutex
	inner allocation.Allocator
}

func (s *swapAllocator) get() allocation.Allocator {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.inner
}

func (s *swapAllocator) Name() string { return s.get().Name() }

func (s *swapAllocator) Plan(st allocation.State) (allocation.Result, error) {
	return s.get().Plan(st)
}

// Response is a decoded HTTP response.
type Response struct {
	Status int
	Header http.Header
	Raw    []byte
	// Body is the response decoded as a JSON object; nil if it is not one.
	Body map[string]any
}

// Option adjusts the server.Deps a test starts the API with.
type Option func(*server.Deps)

// WithCORSAllowedOrigins sets the browser origins the API accepts.
func WithCORSAllowedOrigins(origins ...string) Option {
	return func(d *server.Deps) { d.CORSAllowedOrigins = origins }
}

// WithPush configures push with a recording fake sender and the given public
// VAPID key; the fake is exposed as App.Push.
func WithPush(publicKey string) Option {
	return func(d *server.Deps) {
		d.Push = push.NewFake()
		d.VAPIDPublicKey = publicKey
	}
}

// PhotosBaseURL is the public base URL WithPhotos configures.
const PhotosBaseURL = "https://cdn.test/avatars"

// WithPhotos configures photos with an in-memory object store and the base
// URL PhotosBaseURL; the fake is exposed as App.Photos.
func WithPhotos() Option {
	return func(d *server.Deps) {
		d.Photos = photos.NewFake()
		d.PhotosBaseURL = PhotosBaseURL
	}
}

// WithVoice turns voice on with a fake model, exposed as App.Voice.
func WithVoice() Option {
	return func(d *server.Deps) {
		d.Voice = llmalloc.NewFakeClient()
		d.VoiceModel = config.DefaultLLMModel
	}
}

// WithChat turns the finance chat on with a scripted model, exposed as App.Chat.
func WithChat() Option {
	return func(d *server.Deps) {
		d.Chat = llmalloc.NewScriptedClient()
		d.ChatModel = config.DefaultLLMModel
	}
}

// WithReceiptReader turns receipt photo reading on with a fake model, exposed
// as App.ReceiptReader.
func WithReceiptReader() Option {
	return func(d *server.Deps) {
		d.ReceiptReader = llmalloc.NewFakeClient()
		d.ReceiptModel = config.DefaultLLMModel
	}
}

// WithoutAuth leaves the token verifier unconfigured (nil), so routes that
// need a signed-in User answer 503.
func WithoutAuth() Option {
	return func(d *server.Deps) { d.Verifier = nil }
}

// WithEnvironment sets the environment name /admin/me reports.
func WithEnvironment(env string) Option {
	return func(d *server.Deps) { d.Environment = env }
}

// WithLLMDisplay sets the per-Home daily cap and the monthly spend limit (in
// micro-USD, zero for none) that GET /admin/ai shows.
func WithLLMDisplay(dailyCap int, limitMicros int64) Option {
	return func(d *server.Deps) {
		d.LLMDailyCapPerHome, d.LLMMonthlySpendLimitMicros = dailyCap, limitMicros
	}
}

// FinanceTestKey is the fixed encryption key tests start Finances with.
func FinanceTestKey() *[32]byte {
	k := [32]byte{1, 2, 3}
	return &k
}

// WithFinance sets the emails that may use Finances and the key that seals
// their credentials; a nil key starts the API as if none were configured.
func WithFinance(key *[32]byte, emails ...string) Option {
	return func(d *server.Deps) { d.FinanceAllowlist, d.FinanceKey = emails, key }
}

// WithFinanceSyncBudget sets how long one RunFinanceSync works. A tiny one ends
// each run after its first window, to test a resumed import.
func WithFinanceSyncBudget(d time.Duration) Option {
	return func(deps *server.Deps) { deps.FinanceSyncBudget = d }
}

// pending marks Deps.Pluggy until Start has a *testing.TB to start the fake with.
var pending = pluggy.NewHTTP("")

// WithPluggy points Finances at the fake Pluggy replaying the sandbox capture.
// The real adapter runs against it; the fake is exposed as App.Pluggy.
func WithPluggy() Option {
	return func(d *server.Deps) { d.Pluggy = pending }
}

// pendingNFCe marks Deps.NFCe until Start has a *testing.TB to start the fake with.
var pendingNFCe = nfce.NewHTTP(nil)

// WithNFCe points the Pantry receipts at the fake SEFAZ replaying the Ceará
// fixture. The real adapter runs against it; the fake is exposed as App.NFCe.
func WithNFCe() Option {
	return func(d *server.Deps) { d.NFCe = pendingNFCe }
}

// Start boots the API on a fresh database cloned from the migrated template.
func Start(t testing.TB, opts ...Option) *App {
	t.Helper()
	dbURL := NewMigratedDatabase(t)

	counter := &queryCounter{}
	pool, err := db.Connect(context.Background(), dbURL, 0, counter.trace)
	if err != nil {
		t.Fatalf("apitest: connect: %v", err)
	}
	// Registered after the database cleanup, so it runs first (LIFO) and the
	// DROP DATABASE does not see open connections.
	t.Cleanup(pool.Close)

	swappable := &swapAllocator{inner: allocation.Baseline{}}
	fake := clock.NewFake(StartTime)
	logs := &LogBuffer{}
	deps := server.Deps{
		DB:     pool,
		Clock:  fake,
		Logger: slog.New(slog.NewJSONHandler(logs, nil)),
		// Tests sign in through the fake, never real Cognito.
		Verifier: auth.NewFake(),
		// The API re-plans a Resident who checks in through the same Allocator
		// as the job, so UseAllocator reaches both.
		Allocator: swappable,
	}
	for _, opt := range opts {
		opt(&deps)
	}
	var fakePluggy *pluggytest.Server
	if deps.Pluggy == pending {
		fakePluggy = pluggytest.NewServer(t)
		deps.Pluggy = pluggy.NewHTTP(fakePluggy.URL)
	}
	var fakeNFCe *nfcetest.Server
	if deps.NFCe == pendingNFCe {
		fakeNFCe = nfcetest.NewServer(t)
		deps.NFCe = nfce.NewHTTP(map[string]string{"23": fakeNFCe.URL + nfcetest.Path})
	}
	srv := httptest.NewServer(server.New(deps))
	t.Cleanup(srv.Close)

	app := &App{URL: srv.URL, Clock: fake, DB: pool, Logs: logs, Pluggy: fakePluggy, NFCe: fakeNFCe, alloc: swappable, queries: counter}
	app.Push, _ = deps.Push.(*push.Fake)
	app.Photos, _ = deps.Photos.(*photos.Fake)
	app.Voice, _ = deps.Voice.(*llmalloc.FakeClient)
	app.Chat, _ = deps.Chat.(*llmalloc.ScriptedClient)
	app.ReceiptReader, _ = deps.ReceiptReader.(*llmalloc.FakeClient)
	if app.Push != nil {
		// The job nudges through the same fake the server sends with.
		app.nudger = nudge.New(pool, app.Push, slog.New(slog.NewJSONHandler(logs, nil)))
		app.FinanceReminders = finance.NewReminders(finance.NewStore(pool), push.NewStore(pool), app.Push,
			finance.NewAllowlist(deps.FinanceAllowlist), slog.New(slog.NewJSONHandler(logs, nil)))
	}
	app.UseAllocator(allocation.Baseline{})
	app.Auth, _ = deps.Verifier.(*auth.Fake)
	if deps.Pluggy != nil && deps.FinanceKey != nil {
		app.FinanceSyncer = finance.NewSyncer(finance.NewStore(pool), deps.Pluggy, deps.FinanceKey,
			finance.NewAllowlist(deps.FinanceAllowlist), slog.New(slog.NewJSONHandler(logs, nil)), deps.FinanceSyncBudget)
	}
	return app
}

// UseCategorizer makes the finance sync ask fake for the Spending Category of
// the Expenses that no correction and no Pluggy category decide. It needs
// WithFinance (with a key) and WithPluggy.
func (a *App) UseCategorizer(fake *llmalloc.FakeClient) {
	if a.FinanceSyncer == nil {
		panic("apitest: UseCategorizer needs WithFinance with a key and WithPluggy")
	}
	a.FinanceSyncer.WithCategorizer(llmalloc.NewCategorizer(fake), config.DefaultLLMModel)
}

// UseAllocator makes the Allocation job plan with al, for example a stub that
// proposes something the checker must reject.
func (a *App) UseAllocator(al allocation.Allocator) {
	if a.alloc != nil {
		a.alloc.mu.Lock()
		a.alloc.inner = al
		a.alloc.mu.Unlock()
	}
	var opts []dayplan.Option
	if a.nudger != nil {
		opts = append(opts, dayplan.WithNudger(a.nudger))
	}
	if a.llm != nil {
		opts = append(opts, a.llm)
	}
	if a.insights != nil {
		opts = append(opts, a.insights)
	}
	a.Planner = dayplan.New(a.DB, al, slog.New(slog.NewJSONHandler(a.Logs, nil)), opts...)
}

// UseLLM makes the Allocation job ask p first, with a daily cap of dailyCap
// calls per Home and timeout per call, falling back to the current allocator.
func (a *App) UseLLM(p dayplan.Proposer, dailyCap int, timeout time.Duration) {
	a.llmCfg.Proposer, a.llmCfg.DailyCap, a.llmCfg.CallTimeout = p, dailyCap, timeout
	a.llmCfg.Model = config.DefaultLLMModel // what a row records when the call reported no usage
	a.llm = dayplan.WithLLM(a.llmCfg)
	a.UseAllocator(a.alloc.get())
}

// UseExplainer makes the Allocation job explain each planned Home's Day Plan
// through e, with budget as the time for all the explanation calls of a tick
// (zero means the default). It shares the cap and the call timeout set by
// UseLLM, so call UseLLM first. Give it its own fake client, so the allocator
// and the explainer script and count their calls independently.
func (a *App) UseExplainer(e dayplan.Explainer, budget time.Duration) {
	a.llmCfg.Explainer, a.llmCfg.ExplainBudget = e, budget
	a.llm = dayplan.WithLLM(a.llmCfg)
	a.UseAllocator(a.alloc.get())
}

// UseInsighter makes the Allocation job write the weekly insights through fake,
// with budget as the time for all the insight calls of a tick (zero means the
// default). The call timeout is the one UseLLM set (5 seconds if it was not
// called). Give it its own fake client, so the insight calls are counted apart.
func (a *App) UseInsighter(fake *llmalloc.FakeClient, budget time.Duration) {
	timeout := a.llmCfg.CallTimeout
	if timeout == 0 {
		timeout = 5 * time.Second
	}
	job := insight.New(a.DB, llmalloc.NewInsighter(fake), slog.New(slog.NewJSONHandler(a.Logs, nil)), timeout, config.DefaultLLMModel)
	a.insights = dayplan.WithInsights(job, budget)
	a.UseAllocator(a.alloc.get())
}

// UseInsights is UseInsighter with any dayplan.Insights, for a stub that panics.
func (a *App) UseInsights(i dayplan.Insights, budget time.Duration) {
	a.insights = dayplan.WithInsights(i, budget)
	a.UseAllocator(a.alloc.get())
}

// RunAllocation runs the Allocation job once at the fake clock's current time,
// exactly as the scheduled tick does, and returns what it did.
func (a *App) RunAllocation(t testing.TB) dayplan.Summary {
	t.Helper()
	sum, err := a.Planner.RunDue(context.Background(), a.Clock.Now())
	if err != nil {
		t.Fatalf("apitest: RunAllocation: %v", err)
	}
	return sum
}

// RunFinanceSync runs the finance sync once at the fake clock's current time,
// exactly as the hourly event does, and returns what it did. It needs
// WithFinance (with a key) and WithPluggy.
func (a *App) RunFinanceSync(t testing.TB) finance.Summary {
	t.Helper()
	if a.FinanceSyncer == nil {
		t.Fatal("apitest: RunFinanceSync needs WithFinance with a key and WithPluggy")
	}
	sum, err := a.FinanceSyncer.Run(context.Background(), a.Clock.Now())
	if err != nil {
		t.Fatalf("apitest: RunFinanceSync: %v", err)
	}
	return sum
}

// RunFinanceReminders sends the Bill reminders once at the fake clock's current
// time, as the hourly event does after the sync. It needs WithPush.
func (a *App) RunFinanceReminders(t testing.TB) {
	t.Helper()
	if a.FinanceReminders == nil {
		t.Fatal("apitest: RunFinanceReminders needs WithPush")
	}
	if err := a.FinanceReminders.Run(context.Background(), a.Clock.Now()); err != nil {
		t.Fatalf("apitest: RunFinanceReminders: %v", err)
	}
}

// Client is a signed-in caller: every request carries its bearer token.
type Client struct {
	app    *App
	Token  string
	header http.Header
}

// SignInAs returns a Client signed in as the person with email. The same
// email is the same User; a different email is a different one. It needs the
// fake verifier, so it fails the test under WithoutAuth.
func (a *App) SignInAs(email string) *Client {
	if a.Auth == nil {
		panic("apitest: SignInAs needs the fake verifier (do not use WithoutAuth)")
	}
	return a.client(a.Auth.SignIn(email))
}

// SignInAsSuperAdmin is SignInAs for a person in the super-admin Cognito
// group: the same User as SignInAs(email), with a token that names the group.
func (a *App) SignInAsSuperAdmin(email string) *Client {
	if a.Auth == nil {
		panic("apitest: SignInAsSuperAdmin needs the fake verifier (do not use WithoutAuth)")
	}
	return a.client(a.Auth.SignInWithGroups(email, "super-admin"))
}

// SignInAsSubject is SignInAs for a given Cognito subject, to model a person
// whose email changed in Cognito.
func (a *App) SignInAsSubject(sub, email string) *Client {
	if a.Auth == nil {
		panic("apitest: SignInAsSubject needs the fake verifier (do not use WithoutAuth)")
	}
	return a.client(a.Auth.SignInSubject(sub, email))
}

func (a *App) client(token string) *Client {
	return &Client{app: a, Token: token, header: http.Header{"Authorization": {"Bearer " + token}}}
}

// Get sends GET path as this User.
func (c *Client) Get(path string) Response { return c.Do(http.MethodGet, path, nil, nil) }

// Post sends body as JSON to path as this User.
func (c *Client) Post(path string, body any) Response {
	return c.Do(http.MethodPost, path, body, nil)
}

// Put sends body as JSON to path as this User.
func (c *Client) Put(path string, body any) Response {
	return c.Do(http.MethodPut, path, body, nil)
}

// JoinHome makes this User a Resident of the existing Home homeID by inserting
// the residents row directly, so tests do not depend on the Invite flow. The
// User is created if this is their first request.
func (c *Client) JoinHome(t testing.TB, homeID string) {
	t.Helper()
	me := c.Get("/me")
	id, _ := me.Body["id"].(string)
	if id == "" {
		t.Fatalf("apitest: JoinHome: GET /me = %d %s", me.Status, me.Raw)
	}
	_, err := c.app.DB.Exec(context.Background(),
		`INSERT INTO residents (user_id, home_id, created_at) VALUES ($1, $2, $3)`,
		id, homeID, c.app.Clock.Now())
	if err != nil {
		t.Fatalf("apitest: JoinHome: %v", err)
	}
}

// Delete sends DELETE path as this User.
func (c *Client) Delete(path string) Response { return c.Do(http.MethodDelete, path, nil, nil) }

// SendRaw sends method path with a raw body as this User, for malformed or
// oversized input.
func (c *Client) SendRaw(method, path string, body []byte) Response {
	return c.app.sendRaw(method, path, body, c.header)
}

// SendBytes posts a raw body of the given content type as this User.
func (c *Client) SendBytes(path, contentType string, body []byte) Response {
	h := c.header.Clone()
	h.Set("Content-Type", contentType)
	return c.app.sendRaw(http.MethodPost, path, body, h)
}

// Do sends method path as this User, with an optional JSON body and extra
// request headers.
func (c *Client) Do(method, path string, body any, extra http.Header) Response {
	h := c.header.Clone()
	for k, vs := range extra {
		for _, v := range vs {
			h.Add(k, v)
		}
	}
	return c.app.doWith(method, path, body, h)
}

// Get sends GET path to the server.
func (a *App) Get(path string) Response { return a.do(http.MethodGet, path, nil) }

// Post sends body as JSON to path.
func (a *App) Post(path string, body any) Response { return a.do(http.MethodPost, path, body) }

// Put sends body as JSON to path.
func (a *App) Put(path string, body any) Response { return a.do(http.MethodPut, path, body) }

// SendRaw sends method path with a raw body, for malformed or oversized input.
func (a *App) SendRaw(method, path string, body []byte) Response {
	return a.sendRaw(method, path, body, nil)
}

func (a *App) sendRaw(method, path string, body []byte, header http.Header) Response {
	req, err := http.NewRequest(method, a.URL+path, bytes.NewReader(body))
	if err != nil {
		panic(err)
	}
	req.Header.Set("Content-Type", "application/json")
	if header.Get("Content-Type") != "" {
		req.Header.Del("Content-Type")
	}
	for k, vs := range header {
		for _, v := range vs {
			req.Header.Add(k, v)
		}
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		panic(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	out := Response{Status: res.StatusCode, Header: res.Header, Raw: raw}
	_ = json.Unmarshal(raw, &out.Body)
	return out
}

// Do sends method path with the given request headers and no body.
func (a *App) Do(method, path string, header http.Header) Response {
	return a.doWith(method, path, nil, header)
}

func (a *App) do(method, path string, body any) Response {
	return a.doWith(method, path, body, nil)
}

func (a *App) doWith(method, path string, body any, header http.Header) Response {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			panic(err)
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, a.URL+path, rd)
	if err != nil {
		panic(err)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, vs := range header {
		for _, v := range vs {
			req.Header.Add(k, v)
		}
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		panic(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	out := Response{Status: res.StatusCode, Header: res.Header, Raw: raw}
	_ = json.Unmarshal(raw, &out.Body)
	return out
}

// LogBuffer is a goroutine-safe io.Writer that captures server logs.
type LogBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (l *LogBuffer) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.Write(p)
}

func (l *LogBuffer) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.String()
}

// Contains reports whether the captured logs contain s.
func (l *LogBuffer) Contains(s string) bool { return strings.Contains(l.String(), s) }
