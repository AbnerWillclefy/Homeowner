package admin_test

import (
	"context"
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/admin"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// aiAt asks GET /admin/ai?range=rng as the super admin and decodes it.
func aiAt(t *testing.T, c *apitest.Client, rng string) admin.AIResponse {
	t.Helper()
	res := c.Get("/admin/ai?range=" + rng)
	if res.Status != http.StatusOK {
		t.Fatalf("GET /admin/ai?range=%s = %d %s", rng, res.Status, res.Raw)
	}
	var out admin.AIResponse
	if err := json.Unmarshal(res.Raw, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

var haiku = llmalloc.Usage{Model: "claude-haiku-5-5", InputTokens: 1000, OutputTokens: 200}

func explainerAnswer(items ...string) string {
	return `{"explanations": [` + strings.Join(items, ",") + `]}`
}

func explainerItem(id, text string) string {
	b, _ := json.Marshal(map[string]string{
		"resident_id": id, "headline_en_US": text, "headline_pt_BR": "pt " + text,
		"detail_en_US": "Detail " + text, "detail_pt_BR": "pt detail " + text,
	})
	return string(b)
}

func residentOf(t *testing.T, app *apitest.App, email string) string {
	t.Helper()
	var id string
	err := app.DB.QueryRow(context.Background(),
		`SELECT r.id FROM residents r JOIN users u ON u.id = r.user_id WHERE u.email = $1`, email).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

// llmWeek plans one Home of two Residents on 2, 3 and 4 March 2026 through the
// real Allocation job, with the explainer faked:
//
//	day 1: explainer accepted for both Residents
//	day 2: explainer accepted for one Resident of two, and reports a model with no price
//	day 3: explainer skipped by the cap
//
// It returns the app with the clock at 09:00 UTC on 4 March.
func llmWeek(t *testing.T, opts ...apitest.Option) *apitest.App {
	t.Helper()
	app := apitest.Start(t, opts...)
	a := apitest.HomeWithResident(t, app, "a@example.com")
	b := apitest.ExtraResident(t, app, a, "b@example.com")
	for _, c := range []*apitest.Client{a, b} {
		apitest.SetBaseline(t, c, map[string]any{"monday": 4, "tuesday": 4, "wednesday": 4})
	}
	app.Clock.Set(apitest.MondayAt(6))
	for _, n := range []string{"One", "Two", "Three"} {
		apitest.CreateChore(t, a, apitest.Chore(n, 1, 2, "normal", []string{}))
	}
	ra, rb := residentOf(t, app, "a@example.com"), residentOf(t, app, "b@example.com")
	expl := llmalloc.NewFakeClient()
	app.UseLLM(3, time.Second)
	app.UseExplainer(llmalloc.NewExplainer(expl), 0)

	app.Clock.Set(apitest.MondayAt(7))
	expl.Answer(explainerAnswer(explainerItem(ra, "Alpha"), explainerItem(rb, "Bravo")))
	app.RunAllocation(t)

	apitest.AtDay(app, 3)
	expl.Answer(explainerAnswer(explainerItem(ra, "Alpha"), explainerItem(rb, ""))) // one summary invalid
	expl.ReportUsage("mystery", 500, 50)
	app.RunAllocation(t)

	apitest.AtDay(app, 4)
	if _, err := app.DB.Exec(context.Background(), `INSERT INTO llm_calls (home_id, call_date, calls) SELECT id, '2026-03-04', 3 FROM homes`); err != nil {
		t.Fatal(err)
	}
	app.RunAllocation(t)

	// The elapsed time of a call is real time, so pin it: one latency per day.
	for date, ms := range map[string]int{"2026-03-02": 40, "2026-03-03": 60} {
		if _, err := app.DB.Exec(context.Background(),
			`UPDATE llm_call_events SET latency_ms = $2 WHERE local_date = $1::text::date AND latency_ms IS NOT NULL`,
			date, ms); err != nil {
			t.Fatal(err)
		}
	}
	return app
}

func TestAIReportsCallsLatencyTokensAndCostPerDayAndService(t *testing.T) {
	t.Parallel()
	app := llmWeek(t)
	got := aiAt(t, app.SignInAsSuperAdmin("admin@example.com"), "7d")

	c, ok := llmalloc.Prices.Estimate(&haiku)
	if !ok || c <= 0 {
		t.Fatalf("setup: haiku estimate = %d %v", c, ok)
	}
	f := func(v float64) *float64 { return &v }
	i := func(v int) *int { return &v }
	want := map[string]admin.AIServices{
		"2026-03-02": {
			Explainer: admin.ServiceDay{Outcomes: admin.Outcomes{Accepted: 1}, LatencyP50Ms: f(40), LatencyMaxMs: i(40),
				InputTokens: 1000, OutputTokens: 200, EstCostMicros: c},
		},
		"2026-03-03": {
			// The unknown model: tokens are summed, the cost is not, and the call is counted apart.
			Explainer: admin.ServiceDay{Outcomes: admin.Outcomes{Accepted: 1}, LatencyP50Ms: f(60), LatencyMaxMs: i(60),
				InputTokens: 500, OutputTokens: 50, UncostedCalls: 1},
		},
		"2026-03-04": {
			// A skip is not a call: no latency, nothing uncosted.
			Explainer: admin.ServiceDay{Outcomes: admin.Outcomes{SkippedCap: 1}},
		},
	}
	if got.Range != "7d" || got.From != "2026-02-26" || got.To != "2026-03-04" || len(got.Days) != 7 || !got.CostIsEstimate {
		t.Fatalf("range/from/to/days/costIsEstimate = %s %s %s %d %v", got.Range, got.From, got.To, len(got.Days), got.CostIsEstimate)
	}
	for _, day := range got.Days {
		w := want[day.Date] // a day with no events is all zero and null
		if !reflect.DeepEqual(day.Services, w) {
			t.Errorf("%s = %+v\nwant %+v", day.Date, day.Services, w)
		}
	}
}

func TestAIMedianAndMaxCoverEveryCallOfTheDayAndIgnoreSkips(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	for _, row := range []struct {
		outcome string
		latency any
	}{{"accepted", 100}, {"accepted", 200}, {"accepted", 300}, {"error", 400}, {"skipped_cap", nil}, {"skipped_budget", nil}} {
		if _, err := app.DB.Exec(context.Background(), `
			INSERT INTO llm_call_events (created_at, local_date, service, model, outcome, latency_ms)
			VALUES ($1, '2026-03-04', 'explainer', 'claude-haiku-5-5', $2, $3)`,
			app.Clock.Now(), row.outcome, row.latency); err != nil {
			t.Fatal(err)
		}
	}
	got := aiAt(t, app.SignInAsSuperAdmin("admin@example.com"), "7d")

	a := got.Days[len(got.Days)-1].Services.Explainer
	if a.LatencyP50Ms == nil || *a.LatencyP50Ms != 250 || a.LatencyMaxMs == nil || *a.LatencyMaxMs != 400 {
		t.Errorf("p50/max = %v/%v, want 250/400 over the four calls", a.LatencyP50Ms, a.LatencyMaxMs)
	}
	if a.Outcomes != (admin.Outcomes{Accepted: 3, Error: 1, SkippedCap: 1, SkippedBudget: 1}) {
		t.Errorf("outcomes = %+v", a.Outcomes)
	}
	if v := got.Days[len(got.Days)-2].Services.Voice; v.LatencyP50Ms != nil || v.LatencyMaxMs != nil {
		t.Errorf("voice latency = %v/%v on a day with no calls, want null", v.LatencyP50Ms, v.LatencyMaxMs)
	}
}

func TestAIAnswersWithAVoiceRow(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	if _, err := app.DB.Exec(context.Background(), `
		INSERT INTO llm_call_events (created_at, local_date, service, model, outcome, latency_ms, input_tokens, output_tokens, est_cost_micros)
		VALUES ($1, '2026-03-04', 'voice', 'claude-haiku-5-5', 'accepted', 90, 300, 40, 120)`,
		app.Clock.Now()); err != nil {
		t.Fatal(err)
	}
	got := aiAt(t, app.SignInAsSuperAdmin("admin@example.com"), "7d")

	today := got.Days[len(got.Days)-1].Services
	if today.Voice.Outcomes.Accepted != 1 || today.Voice.EstCostMicros != 120 {
		t.Errorf("voice = %+v, want one accepted call of 120 micro-USD", today.Voice)
	}
	if today.Explainer != (admin.ServiceDay{}) {
		t.Errorf("explainer = %+v, want zero", today.Explainer)
	}
}

func TestAIAnswersWithAChatRow(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	if _, err := app.DB.Exec(context.Background(), `
		INSERT INTO llm_call_events (created_at, local_date, service, model, outcome, latency_ms, input_tokens, output_tokens, est_cost_micros)
		VALUES ($1, '2026-03-04', 'chat', 'claude-haiku-5-5', 'accepted', 90, 300, 40, 70)`,
		app.Clock.Now()); err != nil {
		t.Fatal(err)
	}
	got := aiAt(t, app.SignInAsSuperAdmin("admin@example.com"), "7d")

	today := got.Days[len(got.Days)-1].Services
	if today.Chat.Outcomes.Accepted != 1 || today.Chat.EstCostMicros != 70 {
		t.Errorf("chat = %+v, want one accepted call of 70 micro-USD", today.Chat)
	}
}

func TestAIChatRowsReachThePageWithoutTheUserAndLeaveOtherServicesAlone(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t, apitest.WithFinance(apitest.FinanceTestKey(), "ana@example.com"))
	ctx := context.Background()
	var id string
	// A User who asked questions: a join from llm_call_events to them would leak.
	if err := app.DB.QueryRow(ctx, `INSERT INTO users (cognito_sub, email, created_at, updated_at) VALUES ('sub-ana', 'ana@example.com', now(), now()) RETURNING id`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if _, err := app.DB.Exec(ctx, `INSERT INTO finance_chat_calls (user_id, call_date, questions) VALUES ($1, '2026-03-04', 3)`, id); err != nil {
		t.Fatal(err)
	}
	if _, err := app.DB.Exec(ctx, `
		INSERT INTO llm_call_events (created_at, local_date, service, model, outcome, latency_ms, input_tokens, output_tokens, est_cost_micros)
		VALUES ($1, '2026-03-04', 'chat', 'claude-haiku-5-5', 'accepted', 100, 300, 40, 70),
		       ($1, '2026-03-04', 'chat', 'claude-haiku-5-5', 'accepted', 200, 100, 20, 30),
		       ($1, '2026-03-04', 'chat', 'claude-haiku-5-5', 'timeout', NULL, NULL, NULL, NULL),
		       ($1, '2026-03-04', 'chat', 'claude-haiku-5-5', 'skipped_cap', NULL, NULL, NULL, NULL),
		       ($1, '2026-03-04', 'voice', 'claude-haiku-5-5', 'accepted', 90, 300, 40, 120)`,
		app.Clock.Now()); err != nil {
		t.Fatal(err)
	}
	super := app.SignInAsSuperAdmin("admin@example.com")
	res := super.Get("/admin/ai?range=7d")
	if res.Status != http.StatusOK {
		t.Fatalf("status = %d %s", res.Status, res.Raw)
	}
	for _, leak := range []string{id, "ana@example.com"} {
		if strings.Contains(string(res.Raw), leak) {
			t.Errorf("the response contains %q, a User", leak)
		}
	}

	got := aiAt(t, super, "7d")
	today := got.Days[len(got.Days)-1].Services
	c := today.Chat
	if c.Outcomes.Accepted != 2 || c.Outcomes.Timeout != 1 || c.Outcomes.SkippedCap != 1 || c.InputTokens != 400 || c.OutputTokens != 60 || c.EstCostMicros != 100 {
		t.Errorf("chat = %+v, want 2 accepted, 1 timeout, 1 skipped_cap, 400/60 tokens, 100 micro-USD", c)
	}
	if today.Voice.Outcomes.Accepted != 1 || today.Voice.EstCostMicros != 120 || today.Categorizer != (admin.ServiceDay{}) {
		t.Errorf("voice = %+v, categorizer = %+v, want the voice call alone", today.Voice, today.Categorizer)
	}
}

func TestAIAnswersWithAReceiptRow(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	if _, err := app.DB.Exec(context.Background(), `
		INSERT INTO llm_call_events (created_at, local_date, service, model, outcome, latency_ms, input_tokens, output_tokens, est_cost_micros, items_sent, items_accepted)
		VALUES ($1, '2026-03-04', 'receipt', 'claude-haiku-5-5', 'accepted', 900, 3000, 600, 4000, 1, 12)`,
		app.Clock.Now()); err != nil {
		t.Fatal(err)
	}
	got := aiAt(t, app.SignInAsSuperAdmin("admin@example.com"), "7d")

	today := got.Days[len(got.Days)-1].Services
	if today.Receipt.Outcomes.Accepted != 1 || today.Receipt.EstCostMicros != 4000 {
		t.Errorf("receipt = %+v, want one accepted call of 4000 micro-USD", today.Receipt)
	}
	if today.Voice != (admin.ServiceDay{}) {
		t.Errorf("voice = %+v, want zero", today.Voice)
	}
}

func TestAIAnswersWithACategorizerRowAndCountsItsCost(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	if _, err := app.DB.Exec(context.Background(), `
		INSERT INTO llm_call_events (created_at, local_date, service, model, outcome, latency_ms, input_tokens, output_tokens,
		                             est_cost_micros, items_sent, items_accepted)
		VALUES ($1, '2026-03-04', 'categorizer', 'claude-haiku-5-5', 'accepted', 90, 1600, 1200, 760, 100, 98)`,
		app.Clock.Now()); err != nil {
		t.Fatal(err)
	}
	got := aiAt(t, app.SignInAsSuperAdmin("admin@example.com"), "7d")

	c := got.Days[len(got.Days)-1].Services.Categorizer
	if c.Outcomes.Accepted != 1 || c.InputTokens != 1600 || c.EstCostMicros != 760 {
		t.Errorf("categorizer = %+v, want one accepted call of 760 micro-USD", c)
	}
	if got.MonthToDate.EstCostMicros != 760 {
		t.Errorf("month to date = %d, want the categorizer's 760 included", got.MonthToDate.EstCostMicros)
	}
	if got.Previous.Services.Categorizer != (admin.ServiceDay{}) {
		t.Errorf("previous categorizer = %+v, want zero", got.Previous.Services.Categorizer)
	}
}

func TestAIMonthToDateCostIsUTCCalendarMonthAndIndependentOfTheRange(t *testing.T) {
	t.Parallel()
	app := llmWeek(t, apitest.WithLLMDisplay(3, 10_000_000))
	// Last month's event: outside the month, and 37 days back from 4 March
	// is outside every range.
	if _, err := app.DB.Exec(context.Background(), `
		INSERT INTO llm_call_events (created_at, local_date, service, model, outcome, latency_ms, est_cost_micros)
		VALUES ('2026-02-28 23:59:59+00', '2026-02-28', 'allocator', 'claude-haiku-5-5', 'accepted', 10, 999)`); err != nil {
		t.Fatal(err)
	}
	c, _ := llmalloc.Prices.Estimate(&haiku)
	su := app.SignInAsSuperAdmin("admin@example.com")

	for _, rng := range []string{"7d", "30d"} {
		got := aiAt(t, su, rng)
		// One haiku call costs c; the mystery model is uncosted.
		want := admin.MonthToDate{Month: "2026-03", EstCostMicros: c, UncostedCalls: 1, LimitMicros: ptr(int64(10_000_000))}
		if got.MonthToDate.Month != want.Month || got.MonthToDate.EstCostMicros != want.EstCostMicros ||
			got.MonthToDate.UncostedCalls != want.UncostedCalls ||
			got.MonthToDate.LimitMicros == nil || *got.MonthToDate.LimitMicros != *want.LimitMicros {
			t.Errorf("%s monthToDate = %+v, want %+v", rng, got.MonthToDate, want)
		}
		if got.DailyCapPerHome != 3 {
			t.Errorf("dailyCapPerHome = %d, want 3", got.DailyCapPerHome)
		}
	}
}

func ptr[T any](v T) *T { return &v }

func TestAINoSpendLimitConfiguredIsNull(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	res := app.SignInAsSuperAdmin("admin@example.com").Get("/admin/ai?range=7d")
	if res.Status != http.StatusOK {
		t.Fatalf("status = %d %s", res.Status, res.Raw)
	}
	month := res.Body["monthToDate"].(map[string]any)
	if v, present := month["limitMicros"]; !present || v != nil {
		t.Errorf("limitMicros = %v (present %v), want null", v, present)
	}
}

func TestAIExplanationShareAndTemplateReasons(t *testing.T) {
	t.Parallel()
	app := llmWeek(t)
	got := aiAt(t, app.SignInAsSuperAdmin("admin@example.com"), "7d")

	// Two Residents on three planned days is six explanations. The LLM wrote
	// three (2 + 1). Of the other three, two were never asked for (the cap
	// skipped day 3) and one was asked for but came back invalid (partial).
	wantReasons := admin.TemplateReasons{SkippedCap: 2, Partial: 1}
	e := got.ExplanationShare
	if e.LLM != 3 || e.Template != 3 || e.TemplateReasons != wantReasons {
		t.Errorf("explanationShare = %+v, want llm 3, template 3, reasons %v", e, wantReasons)
	}
}

// The LLM allocator's rows stay in the table as history. They are not
// reported per service, but month to date is the bill and still sums them.
func TestAIOldAllocatorRowsAreNotReportedButStillCostMoney(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	if _, err := app.DB.Exec(context.Background(), `
		INSERT INTO llm_call_events (created_at, local_date, service, model, outcome, latency_ms, est_cost_micros)
		VALUES ($1, '2026-03-04', 'allocator', 'claude-haiku-5-5', 'accepted', 10, 777)`, app.Clock.Now()); err != nil {
		t.Fatal(err)
	}
	res := app.SignInAsSuperAdmin("admin@example.com").Get("/admin/ai?range=7d")
	if res.Status != http.StatusOK {
		t.Fatalf("status = %d %s", res.Status, res.Raw)
	}
	if strings.Contains(string(res.Raw), `"allocator"`) {
		t.Errorf("the response still names an allocator: %s", res.Raw)
	}
	var got admin.AIResponse
	if err := json.Unmarshal(res.Raw, &got); err != nil {
		t.Fatal(err)
	}
	if today := got.Days[len(got.Days)-1].Services; today != (admin.AIServices{}) {
		t.Errorf("today = %+v, want the old allocator row left out", today)
	}
	if got.MonthToDate.EstCostMicros != 777 {
		t.Errorf("month to date = %d, want the old row's 777", got.MonthToDate.EstCostMicros)
	}
}

func TestAIRejectsAnyOtherRange(t *testing.T) {
	t.Parallel()
	su := apitest.Start(t).SignInAsSuperAdmin("admin@example.com")
	for _, path := range []string{"/admin/ai", "/admin/ai?range=", "/admin/ai?range=90d"} {
		if res := su.Get(path); res.Status != http.StatusBadRequest || res.Body["error"] != "invalid range" {
			t.Errorf("GET %s = %d %s, want 400 invalid range", path, res.Status, res.Raw)
		}
	}
}

func TestAIEmptyRangeHasZeroFilledDays(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t, apitest.WithLLMDisplay(3, 0))
	res := app.SignInAsSuperAdmin("admin@example.com").Get("/admin/ai?range=30d")
	if res.Status != http.StatusOK {
		t.Fatalf("status = %d %s", res.Status, res.Raw)
	}
	if days := res.Body["days"].([]any); len(days) != 30 {
		t.Errorf("days = %d, want 30", len(days))
	}
}

func TestAILeaksNoPersonalDataAndHasAKnownKeySet(t *testing.T) {
	t.Parallel()
	app := llmWeek(t, apitest.WithLLMDisplay(3, 10_000_000))
	res := app.SignInAsSuperAdmin("admin@example.com").Get("/admin/ai?range=30d")
	if res.Status != http.StatusOK {
		t.Fatalf("GET /admin/ai = %d %s", res.Status, res.Raw)
	}
	var decoded any
	if err := json.Unmarshal(res.Raw, &decoded); err != nil {
		t.Fatal(err)
	}

	secrets := []string{"a@example.com", "b@example.com", "One", "Two", "Three", "Alpha", "Bravo"}
	forbidden := map[string]bool{"email": true, "name": true, "displayName": true, "userId": true, "user_id": true,
		"title": true, "choreName": true, "prompt": true, "text": true, "headline": true, "detail": true,
		"homeId": true, "residentId": true, "runId": true}
	walk(decoded, func(k string) {
		if forbidden[k] {
			t.Errorf("response has the key %q: %s", k, res.Raw)
		}
	}, func(s string) {
		for _, secret := range secrets {
			if strings.EqualFold(s, secret) || strings.Contains(s, "@") {
				t.Errorf("response has the value %q", s)
			}
		}
	})

	// The whole key set is known, so a new field must be added here on purpose.
	keys := map[string]bool{}
	walk(decoded, func(k string) { keys[k] = true }, func(string) {})
	for _, k := range []string{"range", "from", "to", "costIsEstimate", "days", "date", "services", "explainer", "categorizer", "voice", "receipt", "chat", "insight",
		"outcomes", "accepted", "rejected_by_referee", "invalid_response", "timeout", "error", "skipped_cap", "skipped_budget",
		"latencyP50Ms", "latencyMaxMs", "inputTokens", "outputTokens", "estCostMicros", "uncostedCalls",
		"monthToDate", "month", "limitMicros", "dailyCapPerHome",
		"explanationShare", "llm", "template", "templateReasons", "partial", "notAsked", "previous"} {
		if !keys[k] {
			t.Errorf("response lacks the key %q", k)
		}
		delete(keys, k)
	}
	if len(keys) != 0 {
		t.Errorf("response has unexpected keys %v", keys)
	}
}

func TestAIAnswersWithAnInsightRow(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	if _, err := app.DB.Exec(context.Background(), `
		INSERT INTO llm_call_events (created_at, local_date, service, model, outcome, latency_ms, input_tokens, output_tokens, est_cost_micros)
		VALUES ($1, '2026-03-04', 'insight', 'claude-haiku-5-5', 'accepted', 90, 300, 40, 70)`,
		app.Clock.Now()); err != nil {
		t.Fatal(err)
	}
	got := aiAt(t, app.SignInAsSuperAdmin("admin@example.com"), "7d")

	today := got.Days[len(got.Days)-1].Services
	if today.Insight.Outcomes.Accepted != 1 || today.Insight.EstCostMicros != 70 {
		t.Errorf("insight = %+v, want one accepted call of 70 micro-USD", today.Insight)
	}
}
