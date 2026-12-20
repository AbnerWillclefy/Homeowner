// Package server builds the HTTP handler for the API.
package server

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/admin"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/catalog"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/chores"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/choresettings"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/finance"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/finchat"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/homes"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/insight"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/invites"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/nfce"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/pantry"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/photos"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/auth"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/clock"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/httpx"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/pluggy"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/profile"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/push"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/ranks"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/residents"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/streak"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/tasks"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/users"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/vocab"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/voice"
)

// Deps is everything outside the system that tests need to fake. Tests build
// it through apitest, never with a literal, so adding a field does not touch
// existing tests.
type Deps struct {
	DB    *pgxpool.Pool
	Clock clock.Clock
	// Logger is optional; it defaults to JSON on stdout.
	Logger *slog.Logger
	// CORSAllowedOrigins are the browser origins allowed to call the API.
	// Empty means no CORS headers.
	CORSAllowedOrigins []string
	// Push sends Web Push messages; nil means push is not configured and the
	// /push/* routes answer 503.
	Push push.Sender
	// VAPIDPublicKey is the application server key browsers subscribe with.
	VAPIDPublicKey string
	// Verifier checks the bearer token; nil means auth is not configured and
	// routes that need a signed-in User answer 503.
	Verifier auth.Verifier
	// Allocator plans a Resident again when they ask for their Tasks right
	// away; nil means allocation.Baseline. It must be the Allocator the
	// scheduled job uses.
	Allocator allocation.Allocator
	// Voice is the model behind POST /home/voice/interpret; nil means voice is
	// off and the route answers 503. VoiceModel is what an event row records
	// when a call reported no Usage.
	Voice      llmalloc.Client
	VoiceModel string
	// Chat is the model behind POST /me/finance/chat; nil means the route
	// answers 503 chat_unavailable. ChatModel is what an event row records when
	// a call reported no Usage.
	Chat      finchat.Model
	ChatModel string
	// Photos is the private photo bucket; nil means photos are not configured
	// and the /me/photo routes answer 503.
	Photos photos.ObjectStore
	// PhotosBaseURL is the public URL photos are served from, without a
	// trailing slash.
	PhotosBaseURL string
	// Environment is local, staging or production; /admin/me reports it.
	Environment string
	// LLMDailyCapPerHome and LLMMonthlySpendLimitMicros are what GET /admin/ai
	// shows beside the usage: the job's per-Home daily cap and the Anthropic
	// Console's monthly limit in micro-USD (zero: none configured). Display
	// only, nothing in the API enforces either.
	LLMDailyCapPerHome         int
	LLMMonthlySpendLimitMicros int64
	// FinanceAllowlist is the emails that may use Finances, read once at
	// start-up. Empty or nil means nobody.
	FinanceAllowlist []string
	// FinanceKey seals the Pluggy credentials. Nil means finance routes
	// answer 503 to allowed Users.
	FinanceKey *[32]byte
	// Pluggy reads the User's banks; nil means the routes that call Pluggy
	// answer 503.
	Pluggy pluggy.Client
	// NFCe reads grocery receipts from SEFAZ; nil means the receipt route
	// answers 503.
	NFCe nfce.Client
	// ReceiptReader is the model behind POST /me/finance/pantry/receipts/photo;
	// nil means the route answers 503. ReceiptModel is what an event row records
	// when a call reported no Usage.
	ReceiptReader llmalloc.Client
	ReceiptModel  string
	// FinanceSyncBudget is the time budget of the sync that apitest runs; the
	// server never reads it (the finance Lambda is another command).
	FinanceSyncBudget time.Duration
}

const healthTimeout = 2 * time.Second

// New returns the API handler. It is a plain http.Handler so the Lambda
// adapter can wrap it unchanged. Every route is listed here, each served by
// its domain's Handler behind the access check it needs.
func New(deps Deps) http.Handler {
	if deps.Logger == nil {
		deps.Logger = slog.New(slog.NewJSONHandler(os.Stdout, nil))
	}
	if deps.Allocator == nil {
		deps.Allocator = allocation.Baseline{}
	}
	db, clk, log := deps.DB, deps.Clock, deps.Logger
	homeStore := homes.NewStore(db)
	s := &server{deps: deps, users: users.NewStore(db), homes: homeStore,
		admin: admin.NewHandler(admin.NewStore(db), clk, log,
			admin.Display{DailyCapPerHome: deps.LLMDailyCapPerHome, MonthlySpendLimitMicros: deps.LLMMonthlySpendLimitMicros})}

	// Photos are off when there is no store, and then no URL is built either.
	photosBase := deps.PhotosBaseURL
	if deps.Photos == nil {
		photosBase = ""
	}
	photoURL := photos.URLBuilder(photosBase)
	financeAllow := finance.NewAllowlist(deps.FinanceAllowlist)
	me := users.NewHandler(s.users, homeStore, photoURL, financeAllow.Allows, clk, log)
	home := homes.NewHandler(homeStore, clk, log)
	photosH := photos.NewHandler(deps.Photos, s.users, photoURL, clk, log)
	invite := invites.NewHandler(invites.NewStore(db), clk, log)
	chore := chores.NewHandler(chores.NewStore(db), clk, log)
	choreSettings := choresettings.NewHandler(choresettings.NewStore(db), log)
	task := tasks.NewHandler(tasks.NewStore(db), clk, log)
	planner := dayplan.New(db, deps.Allocator, log)
	dayPlan := dayplan.NewHandler(planner, dayplan.NewStore(db), clk, log)
	prof := profile.NewHandler(profile.NewStore(db), clk, log)
	streakStore := streak.NewStore(db)
	streaks := streak.NewHandler(streakStore, clk, log)
	rankStore := ranks.NewStore(db)
	rankH := ranks.NewHandler(rankStore, clk, log)
	insightsH := insight.NewHandler(db, clk, log)
	residentsH := residents.NewHandler(residents.NewStore(db), streakStore, rankStore, planner, photoURL, clk, log)
	voiceH := voice.NewHandler(deps.Voice, voice.NewStore(db), deps.VoiceModel, clk, log)
	pushes := push.NewHandler(push.NewStore(db), deps.Push, deps.VAPIDPublicKey, financeAllow.Allows, clk, log)
	fin := finance.NewHandler(finance.NewStore(db), deps.FinanceKey, deps.Pluggy, deps.Environment, clk, log)
	chatH := finchat.NewHandler(deps.Chat, fin, finchat.NewStore(db), deps.ChatModel, clk, log)
	pantryH := pantry.NewHandler(pantry.NewStore(db), finance.NewStore(db), deps.NFCe, deps.ReceiptReader, deps.ReceiptModel, clk, log)

	user, resident := s.requireUser, s.requireResident
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.healthz)
	mux.HandleFunc("GET /boot", user(s.boot(financeAllow, []bootRead{
		{"/me", me.Me, gateUser, ""}, {"/me/onboarding", me.Onboarding, gateUser, ""}, {"/me/rank", rankH.Get, gateUser, ""}, {"/demands", vocab.ServeDemands, gateUser, ""},
		{"/home", home.Get, gateResident, ""}, {"/home/day-plan", dayPlan.Get, gateResident, ""},
		{"/home/streak", streaks.Get, gateResident, ""}, {"/home/insights/current", insightsH.Current, gateResident, ""},
		{"/home/residents", residentsH.List, gateResident, ""},
		{"/me/finance", fin.Status, gateFinance, ""}, {"/me/finance/bills", fin.ListBills, gateFinance, "month"},
		{"/me/finance/commitments", fin.Commitments, gateFinance, "from"},
		{"/me/finance/savings", fin.Savings, gateFinance, ""}, {"/me/finance/bill-suggestions", fin.BillSuggestions, gateFinance, ""},
	})))
	mux.HandleFunc("GET /me", user(me.Me))
	mux.HandleFunc("GET /me/rank", user(rankH.Get))
	mux.HandleFunc("POST /me/rank/seen", user(rankH.Seen))
	mux.HandleFunc("PUT /me/name", user(me.SetName))
	mux.HandleFunc("PUT /me/nickname", user(me.SetNickname))
	mux.HandleFunc("DELETE /me/nickname", user(me.ClearNickname))
	mux.HandleFunc("GET /ranking", user(rankH.Ranking))
	mux.HandleFunc("POST /me/photo/uploads", photosH.RequireConfigured(user(photosH.Presign)))
	mux.HandleFunc("PUT /me/photo", photosH.RequireConfigured(user(photosH.Confirm)))
	mux.HandleFunc("DELETE /me/photo", photosH.RequireConfigured(user(photosH.Remove)))
	mux.HandleFunc("GET /me/onboarding", user(me.Onboarding))
	mux.HandleFunc("PUT /me/onboarding", user(me.AdvanceOnboarding))
	mux.HandleFunc("POST /home", user(home.Create))
	mux.HandleFunc("GET /home", resident(home.Get))
	mux.HandleFunc("GET /home/residents", resident(residentsH.List))
	mux.HandleFunc("GET /home/residents/{id}", resident(residentsH.Get))
	mux.HandleFunc("GET /home/completions", resident(residentsH.History))
	mux.HandleFunc("GET /home/insights/current", resident(insightsH.Current))
	mux.HandleFunc("GET /home/insights", resident(insightsH.History))
	mux.HandleFunc("POST /home/insights/{weekStart}/dismiss", resident(insightsH.Dismiss))
	mux.HandleFunc("PATCH /home/completions/{id}", resident(residentsH.MoveCompletion))
	mux.HandleFunc("PUT /home", resident(home.Update))
	mux.HandleFunc("DELETE /home/residents/me", resident(home.Leave))
	mux.HandleFunc("GET /home/chores", resident(chore.List))
	mux.HandleFunc("POST /home/chores", resident(chore.Create))
	mux.HandleFunc("PUT /home/chores/{id}", resident(chore.Update))
	mux.HandleFunc("DELETE /home/chores/{id}", resident(chore.Delete))
	mux.HandleFunc("GET /home/chores/settings", resident(choreSettings.Get))
	mux.HandleFunc("PUT /home/chores/{id}/preference", resident(choreSettings.SetPreference))
	mux.HandleFunc("DELETE /home/chores/{id}/preference", resident(choreSettings.ClearPreference))
	mux.HandleFunc("PUT /home/chores/{id}/restriction", resident(choreSettings.AddRestriction))
	mux.HandleFunc("DELETE /home/chores/{id}/restriction", resident(choreSettings.RemoveRestriction))
	mux.HandleFunc("PUT /home/chores/{id}/responsible", resident(choreSettings.SetResponsible))
	mux.HandleFunc("DELETE /home/chores/{id}/responsible", resident(choreSettings.ClearResponsible))
	mux.HandleFunc("GET /home/voice", voiceH.RequireConfigured(resident(voiceH.Allowance)))
	mux.HandleFunc("POST /home/voice/interpret", voiceH.RequireConfigured(resident(voiceH.Interpret)))
	mux.HandleFunc("POST /home/invites", resident(invite.Create))
	mux.HandleFunc("GET /invites/{token}", invite.Lookup)
	mux.HandleFunc("POST /invites/{token}/accept", user(invite.Accept))
	mux.HandleFunc("GET /home/tasks", resident(task.List))
	mux.HandleFunc("GET /home/day-plan", resident(dayPlan.Get))
	mux.HandleFunc("POST /home/day-plan/me", resident(dayPlan.PlanMe))
	mux.HandleFunc("POST /home/chores/{id}/completions", resident(dayPlan.Record))
	mux.HandleFunc("POST /home/tasks/{id}/refuse", resident(dayPlan.Refuse))
	mux.HandleFunc("POST /home/tasks/{id}/take", resident(dayPlan.Take))
	mux.HandleFunc("POST /home/tasks/{id}/complete", resident(dayPlan.Complete))
	mux.HandleFunc("GET /home/streak", resident(streaks.Get))
	mux.HandleFunc("GET /categories", user(vocab.ServeCategories))
	mux.HandleFunc("GET /demands", user(vocab.ServeDemands))
	mux.HandleFunc("GET /catalog", user(catalog.ServeEntries))
	mux.HandleFunc("POST /catalog/proposals", user(catalog.ServeProposals))
	mux.HandleFunc("GET /me/profile", user(prof.Get))
	mux.HandleFunc("PUT /me/baseline", user(prof.SetBaseline))
	mux.HandleFunc("PUT /me/away", resident(prof.SetAway))
	mux.HandleFunc("DELETE /me/away", resident(prof.ClearAway))
	mux.HandleFunc("PUT /me/preferences/{category}", user(prof.SetPreference))
	mux.HandleFunc("PUT /me/restrictions/{demand}", user(prof.AddRestriction))
	mux.HandleFunc("DELETE /me/restrictions/{demand}", user(prof.RemoveRestriction))
	mux.HandleFunc("GET /push/vapid-public-key", pushes.RequireConfigured(pushes.PublicKey))
	mux.HandleFunc("PUT /push/subscription", pushes.RequireConfigured(user(pushes.PutSubscription)))
	mux.HandleFunc("DELETE /push/subscription", pushes.RequireConfigured(user(pushes.DeleteSubscription)))
	mux.HandleFunc("POST /push/test", pushes.RequireConfigured(user(pushes.SendTest)))
	// Every /admin/ path, known or not, goes through the guard first.
	mux.Handle("/admin/", s.requireSuperAdmin(s.adminMux()))
	// Every /me/finance path, known or not, meets the allowlist first.
	guarded := s.requireFinance(financeAllow, financeMux(fin, pantryH, chatH))
	mux.Handle("/me/finance", guarded)
	mux.Handle("/me/finance/", guarded)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		httpx.WriteError(w, http.StatusNotFound, "not found")
	})

	return s.cors(s.recoverPanics(s.logRequests(mux)))
}

// server holds what the middleware needs: the Deps, and the stores that find
// the caller's User and Home.
type server struct {
	deps  Deps
	users *users.Store
	homes *homes.Store
	// admin serves the routes of the admin route table (admin.go).
	admin *admin.Handler
}

func (s *server) healthz(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), healthTimeout)
	defer cancel()
	if err := s.deps.DB.Ping(ctx); err != nil {
		s.deps.Logger.Error("health check: database ping failed", "error", err.Error())
		httpx.WriteJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "unavailable"})
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}
