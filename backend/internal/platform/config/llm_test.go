package config_test

import (
	"strings"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/config"
)

func TestLLMExplainerIsOffByDefault(t *testing.T) {
	c, err := config.Load(env(map[string]string{"DATABASE_URL": "postgres://x"}))
	if err != nil {
		t.Fatal(err)
	}
	if c.LLMExplainerEnabled {
		t.Fatal("the LLM explainer should be off by default")
	}
	if c.LLMModel != "claude-haiku-5-5" || c.LLMDailyCapPerHome != 3 || c.LLMTimeout != 15*time.Second {
		t.Fatalf("unexpected LLM defaults: model %q, cap %d, timeout %s", c.LLMModel, c.LLMDailyCapPerHome, c.LLMTimeout)
	}
}

func TestLLMExplainerOverrides(t *testing.T) {
	c, err := config.Load(env(map[string]string{
		"DATABASE_URL":           "postgres://x",
		"LLM_EXPLAINER_ENABLED":  "true",
		"ANTHROPIC_API_KEY":      "sk-test",
		"LLM_MODEL":              "claude-other",
		"LLM_DAILY_CAP_PER_HOME": "5",
		"LLM_TIMEOUT_SECONDS":    "10",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if !c.LLMExplainerEnabled || c.AnthropicAPIKey != "sk-test" || c.LLMModel != "claude-other" ||
		c.LLMDailyCapPerHome != 5 || c.LLMTimeout != 10*time.Second {
		t.Fatalf("unexpected config: %+v", c)
	}
}

func TestVoiceIsOffByDefaultAndNeedsAKeyWhenOn(t *testing.T) {
	base := map[string]string{"DATABASE_URL": "postgres://x"}
	with := func(kv ...string) func(string) string {
		m := map[string]string{}
		for k, v := range base {
			m[k] = v
		}
		for i := 0; i < len(kv); i += 2 {
			m[kv[i]] = kv[i+1]
		}
		return env(m)
	}
	c, err := config.Load(with())
	if err != nil || c.VoiceEnabled {
		t.Fatalf("default: %v, enabled %v", err, c.VoiceEnabled)
	}
	if _, err = config.Load(with("VOICE_ENABLED", "true")); err == nil || !strings.Contains(err.Error(), "ANTHROPIC_API_KEY") {
		t.Fatalf("want an ANTHROPIC_API_KEY error, got %v", err)
	}
	if c, err = config.Load(with("VOICE_ENABLED", "true", "ANTHROPIC_API_KEY", "sk-test")); err != nil || !c.VoiceEnabled {
		t.Fatalf("on: %v, enabled %v", err, c.VoiceEnabled)
	}
	if _, err = config.Load(with("VOICE_ENABLED", "maybe")); err == nil {
		t.Fatal("want an error for a bad VOICE_ENABLED")
	}
}

func TestLLMExplainerEnabledNeedsAKey(t *testing.T) {
	_, err := config.Load(env(map[string]string{
		"DATABASE_URL":          "postgres://x",
		"LLM_EXPLAINER_ENABLED": "true",
	}))
	if err == nil || !strings.Contains(err.Error(), "ANTHROPIC_API_KEY") || !strings.Contains(err.Error(), "LLM_EXPLAINER_ENABLED") {
		t.Fatalf("want an ANTHROPIC_API_KEY error naming LLM_EXPLAINER_ENABLED, got %v", err)
	}
}

// The old switch is gone: it neither turns the explainer on nor demands a key.
func TestTheOldAllocatorSwitchTurnsNothingOn(t *testing.T) {
	c, err := config.Load(env(map[string]string{
		"DATABASE_URL":          "postgres://x",
		"LLM_ALLOCATOR_ENABLED": "true",
	}))
	if err != nil {
		t.Fatalf("the old switch alone must not need a key: %v", err)
	}
	if c.LLMExplainerEnabled {
		t.Fatal("LLM_ALLOCATOR_ENABLED turned the explainer on")
	}
}

func TestLLMMonthlySpendLimitIsUnsetByDefault(t *testing.T) {
	c, err := config.Load(env(map[string]string{"DATABASE_URL": "postgres://x"}))
	if err != nil {
		t.Fatal(err)
	}
	if c.LLMMonthlySpendLimitMicros != 0 {
		t.Fatalf("limit = %d, want 0 (no limit configured)", c.LLMMonthlySpendLimitMicros)
	}
}

func TestLLMMonthlySpendLimitIsStoredAsMicroUSD(t *testing.T) {
	for in, want := range map[string]int64{
		"10":        10_000_000,
		"10.5":      10_500_000,
		"0.000001":  1,
		" 20.25 ":   20_250_000,
		"1234.0010": 1_234_001_000,
	} {
		c, err := config.Load(env(map[string]string{"DATABASE_URL": "postgres://x", "LLM_MONTHLY_SPEND_LIMIT_USD": in}))
		if err != nil {
			t.Errorf("%q: %v", in, err)
			continue
		}
		if c.LLMMonthlySpendLimitMicros != want {
			t.Errorf("%q = %d micro-USD, want %d", in, c.LLMMonthlySpendLimitMicros, want)
		}
	}
}

func TestLLMMonthlySpendLimitMustBeAPositiveDecimal(t *testing.T) {
	for _, in := range []string{"0", "0.0", "-5", "ten", "1e3", "1.2.3", "$10", "0.0000001", ".", "7.", "99999999999999999999"} {
		_, err := config.Load(env(map[string]string{"DATABASE_URL": "postgres://x", "LLM_MONTHLY_SPEND_LIMIT_USD": in}))
		if err == nil || !strings.Contains(err.Error(), "LLM_MONTHLY_SPEND_LIMIT_USD") {
			t.Errorf("%q: want an error naming LLM_MONTHLY_SPEND_LIMIT_USD, got %v", in, err)
		}
	}
}

func TestLLMSettingsMustBeValid(t *testing.T) {
	for name, kv := range map[string][2]string{
		"enabled not a bool": {"LLM_EXPLAINER_ENABLED", "yes please"},
		"cap zero":           {"LLM_DAILY_CAP_PER_HOME", "0"},
		"cap not a number":   {"LLM_DAILY_CAP_PER_HOME", "three"},
		"timeout zero":       {"LLM_TIMEOUT_SECONDS", "0"},
		"timeout negative":   {"LLM_TIMEOUT_SECONDS", "-1"},
	} {
		_, err := config.Load(env(map[string]string{"DATABASE_URL": "postgres://x", kv[0]: kv[1]}))
		if err == nil || !strings.Contains(err.Error(), kv[0]) {
			t.Errorf("%s: want an error naming %s, got %v", name, kv[0], err)
		}
	}
}
