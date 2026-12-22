package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/insight"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/nudge"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/clock"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/config"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/db"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/push"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/ranks"
)

func newPlanner(ctx context.Context, cfg config.Config, log *slog.Logger) (*dayplan.Planner, func(), error) {
	pool, err := db.Connect(ctx, cfg.DatabaseURL, cfg.DBMaxConns)
	if err != nil {
		return nil, nil, err
	}
	// Push is off without VAPID keys: the tick then only plans, as before.
	opts := []dayplan.Option{dayplan.WithSettler(ranks.NewStore(pool))}
	if cfg.VAPIDEnabled() {
		sender := push.NewWebPushSender(cfg.VAPIDPublicKey, cfg.VAPIDPrivateKey, cfg.VAPIDSubject)
		opts = append(opts, dayplan.WithNudger(nudge.New(pool, sender, log)))
	} else {
		log.Warn("push disabled: VAPID keys are not set, the Allocation job sends no nudges")
	}
	// The explainer is off unless switched on; the baseline plans either way and
	// the template is then the only explanation.
	if cfg.LLMExplainerEnabled {
		// One client serves the explanation writer and the insight writer: same
		// key, model, cap and timeout.
		client := llmalloc.NewAnthropic(cfg.AnthropicAPIKey, cfg.LLMModel)
		opts = append(opts, dayplan.WithLLM(dayplan.LLMConfig{
			Explainer: llmalloc.NewExplainer(client),
			DailyCap:  cfg.LLMDailyCapPerHome, CallTimeout: cfg.LLMTimeout,
			Model: cfg.LLMModel,
		}))
		// The same switch turns the weekly insight on (ADR 0041): with it off the
		// step is never installed.
		opts = append(opts, dayplan.WithInsights(
			insight.New(pool, ranks.NewStore(pool), llmalloc.NewInsighter(client), log, cfg.LLMTimeout, cfg.LLMModel), 0))
		log.Info("llm explainer on", "model", cfg.LLMModel, "daily_cap_per_home", cfg.LLMDailyCapPerHome)
	} else {
		log.Info("llm explainer off: the template is the only explanation")
	}
	return dayplan.New(pool, allocation.Baseline{}, log, opts...), pool.Close, nil
}

// allocate runs the Allocation job once and exits: it plans every Home whose
// Allocation time has arrived. It is the same code the scheduled tick runs, for
// a local run (`docker compose run api allocate`) or a manual catch-up.
func allocate(ctx context.Context, cfg config.Config, log *slog.Logger) error {
	p, closeDB, err := newPlanner(ctx, cfg, log)
	if err != nil {
		return err
	}
	defer closeDB()
	_, err = p.RunDue(ctx, clock.System{}.Now())
	return err
}

// events serves the Allocation job's Lambda: an HTTP server whose only route is
// the scheduled tick that Lambda Web Adapter forwards (docs/adr/0008). Run it
// from the same image as the API with the command `events`.
func events(ctx context.Context, cfg config.Config, log *slog.Logger) error {
	p, closeDB, err := newPlanner(ctx, cfg, log)
	if err != nil {
		return err
	}
	defer closeDB()

	// Replan is staging-only: the flag is set on that function alone.
	var evOpts []dayplan.EventsOption
	if cfg.ReplanEnabled {
		evOpts = append(evOpts, dayplan.WithReplan())
		log.Warn("replan on: the function replans a Home on request")
	}
	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           dayplan.EventsHandler(p, clock.System{}, log, evOpts...),
		ReadHeaderTimeout: 5 * time.Second,
	}
	errc := make(chan error, 1)
	go func() { errc <- srv.ListenAndServe() }()
	log.Info("listening for allocation events", "addr", srv.Addr)

	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
