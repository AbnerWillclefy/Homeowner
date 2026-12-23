package main

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/aws/aws-sdk-go-v2/service/ssm"
	"github.com/aws/aws-sdk-go-v2/service/ssm/types"
	"github.com/aws/smithy-go"
)

type fakeSSM struct {
	params map[string]string
	err    error
	calls  [][]string
}

// GetParameters answers as SSM does: a name that does not exist is listed in
// InvalidParameters, and a refused call returns nothing at all.
func (f *fakeSSM) GetParameters(_ context.Context, in *ssm.GetParametersInput, _ ...func(*ssm.Options)) (*ssm.GetParametersOutput, error) {
	f.calls = append(f.calls, in.Names)
	if in.WithDecryption == nil || !*in.WithDecryption {
		return nil, errors.New("fake: decryption not requested")
	}
	if f.err != nil {
		return nil, f.err
	}
	out := &ssm.GetParametersOutput{}
	for _, name := range in.Names {
		if v, ok := f.params[name]; ok {
			out.Parameters = append(out.Parameters, types.Parameter{Name: &name, Value: &v})
		} else {
			out.InvalidParameters = append(out.InvalidParameters, name)
		}
	}
	return out, nil
}

func envOf(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func TestSecretsResolvedFromSSMWhenParameterNamesAreSet(t *testing.T) {
	fake := &fakeSSM{params: map[string]string{
		"/p/db":      "postgres://pooled",
		"/p/migrate": "postgres://direct",
	}}
	getenv, err := withSSMSecrets(context.Background(), fake, envOf(map[string]string{
		"DATABASE_URL_SSM_PARAM":         "/p/db",
		"MIGRATE_DATABASE_URL_SSM_PARAM": "/p/migrate",
		"PORT":                           "8080",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if got := getenv("DATABASE_URL"); got != "postgres://pooled" {
		t.Errorf("DATABASE_URL = %q", got)
	}
	if got := getenv("MIGRATE_DATABASE_URL"); got != "postgres://direct" {
		t.Errorf("MIGRATE_DATABASE_URL = %q", got)
	}
	if got := getenv("PORT"); got != "8080" {
		t.Errorf("other variables must pass through, PORT = %q", got)
	}
}

func TestEveryNamedParameterIsReadInOneCall(t *testing.T) {
	env := map[string]string{}
	fake := &fakeSSM{params: map[string]string{}}
	plains := []string{"DATABASE_URL", "MIGRATE_DATABASE_URL", "VAPID_PRIVATE_KEY", "ANTHROPIC_API_KEY", "FINANCE_ALLOWLIST", "FINANCE_ENCRYPTION_KEY"}
	for _, plain := range plains {
		env[plain+"_SSM_PARAM"] = "/p/" + plain
		fake.params["/p/"+plain] = "value of " + plain
	}
	getenv, err := withSSMSecrets(context.Background(), fake, envOf(env))
	if err != nil {
		t.Fatal(err)
	}
	if len(fake.calls) != 1 || len(fake.calls[0]) != len(plains) {
		t.Fatalf("want one call with %d names, got %v", len(plains), fake.calls)
	}
	for _, plain := range plains {
		if got := getenv(plain); got != "value of "+plain {
			t.Errorf("%s = %q", plain, got)
		}
	}
}

func TestOptionalFinanceKeyMissingDoesNotStopStartup(t *testing.T) {
	fake := &fakeSSM{params: map[string]string{"/p/db": "postgres://pooled"}}
	env := map[string]string{
		"DATABASE_URL_SSM_PARAM":           "/p/db",
		"FINANCE_ENCRYPTION_KEY_SSM_PARAM": "/p/key",
	}
	getenv, err := withSSMSecrets(context.Background(), fake, envOf(env))
	if err != nil {
		t.Fatalf("a missing optional parameter must not fail: %v", err)
	}
	if getenv("FINANCE_ENCRYPTION_KEY") != "" || getenv("DATABASE_URL") != "postgres://pooled" {
		t.Error("key must stay empty and the other secrets resolve")
	}

	fake.params["/p/key"] = "a2V5"
	getenv, _ = withSSMSecrets(context.Background(), fake, envOf(env))
	if got := getenv("FINANCE_ENCRYPTION_KEY"); got != "a2V5" {
		t.Errorf("FINANCE_ENCRYPTION_KEY = %q", got)
	}
}

func TestFailedCallStopsStartupAndNeverTurnsFinancesOff(t *testing.T) {
	for label, failure := range map[string]error{
		"throttled":     &smithy.GenericAPIError{Code: "ThrottlingException", Message: "Rate exceeded"},
		"access denied": &smithy.GenericAPIError{Code: "AccessDeniedException", Message: "not authorized"},
		"network error": errors.New("dial tcp: i/o timeout"),
	} {
		t.Run(label, func(t *testing.T) {
			// Only the optional key is read, so nothing else can be what stops the start.
			_, err := withSSMSecrets(context.Background(), &fakeSSM{err: failure}, envOf(map[string]string{
				"FINANCE_ENCRYPTION_KEY_SSM_PARAM": "/p/key",
			}))
			if !errors.Is(err, failure) || !strings.Contains(err.Error(), "/p/key") {
				t.Errorf("want an error naming /p/key and wrapping %v, got %v", failure, err)
			}
		})
	}
}

func TestEmptyParameterStopsStartupOnlyWhenRequired(t *testing.T) {
	fake := &fakeSSM{params: map[string]string{"/p/db": "", "/p/key": "", "/p/migrate": "postgres://secret-direct"}}
	_, err := withSSMSecrets(context.Background(), fake, envOf(map[string]string{
		"DATABASE_URL_SSM_PARAM":         "/p/db",
		"MIGRATE_DATABASE_URL_SSM_PARAM": "/p/migrate",
	}))
	if err == nil || !strings.Contains(err.Error(), "/p/db") || strings.Contains(err.Error(), "secret-direct") {
		t.Errorf("want an error naming /p/db and no value, got %v", err)
	}

	getenv, err := withSSMSecrets(context.Background(), fake, envOf(map[string]string{
		"FINANCE_ENCRYPTION_KEY_SSM_PARAM": "/p/key",
	}))
	if err != nil {
		t.Fatalf("an empty optional parameter must not fail: %v", err)
	}
	if got := getenv("FINANCE_ENCRYPTION_KEY"); got != "" {
		t.Errorf("FINANCE_ENCRYPTION_KEY = %q", got)
	}
}

func TestFinanceAllowlistResolvedFromSSM(t *testing.T) {
	fake := &fakeSSM{params: map[string]string{"/p/finance": "ana@example.com"}}
	getenv, err := withSSMSecrets(context.Background(), fake, envOf(map[string]string{
		"FINANCE_ALLOWLIST_SSM_PARAM": "/p/finance",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if got := getenv("FINANCE_ALLOWLIST"); got != "ana@example.com" {
		t.Errorf("FINANCE_ALLOWLIST = %q", got)
	}
}

func TestVAPIDPrivateKeyResolvedFromSSM(t *testing.T) {
	fake := &fakeSSM{params: map[string]string{"/p/vapid": "private-key-value"}}
	getenv, err := withSSMSecrets(context.Background(), fake, envOf(map[string]string{
		"VAPID_PRIVATE_KEY_SSM_PARAM": "/p/vapid",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if got := getenv("VAPID_PRIVATE_KEY"); got != "private-key-value" {
		t.Errorf("VAPID_PRIVATE_KEY = %q", got)
	}
}

func TestAnthropicAPIKeyResolvedFromSSM(t *testing.T) {
	fake := &fakeSSM{params: map[string]string{"/p/anthropic": "anthropic-key-value"}}
	getenv, err := withSSMSecrets(context.Background(), fake, envOf(map[string]string{
		"ANTHROPIC_API_KEY_SSM_PARAM": "/p/anthropic",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if got := getenv("ANTHROPIC_API_KEY"); got != "anthropic-key-value" {
		t.Errorf("ANTHROPIC_API_KEY = %q", got)
	}
}

func TestMissingParameterErrorNamesParameterButNotAnyValue(t *testing.T) {
	fake := &fakeSSM{params: map[string]string{"/p/migrate": "postgres://secret-direct"}}
	_, err := withSSMSecrets(context.Background(), fake, envOf(map[string]string{
		"DATABASE_URL_SSM_PARAM":         "/p/missing",
		"MIGRATE_DATABASE_URL_SSM_PARAM": "/p/migrate",
	}))
	if err == nil {
		t.Fatal("expected an error")
	}
	if !strings.Contains(err.Error(), "/p/missing") {
		t.Errorf("error should name the parameter: %v", err)
	}
	if strings.Contains(err.Error(), "secret-direct") {
		t.Errorf("error leaks a value: %v", err)
	}
}

func TestPlainVariableWinsAndSkipsSSM(t *testing.T) {
	fake := &fakeSSM{params: map[string]string{"/p/db": "postgres://from-ssm"}}
	getenv, err := withSSMSecrets(context.Background(), fake, envOf(map[string]string{
		"DATABASE_URL":           "postgres://plain",
		"DATABASE_URL_SSM_PARAM": "/p/db",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if got := getenv("DATABASE_URL"); got != "postgres://plain" {
		t.Errorf("DATABASE_URL = %q, want plain value", got)
	}
	if len(fake.calls) != 0 {
		t.Errorf("SSM should not be called, got %v", fake.calls)
	}
}

func TestNoParameterNamesMeansNoSSMCalls(t *testing.T) {
	fake := &fakeSSM{}
	if _, err := withSSMSecrets(context.Background(), fake, envOf(nil)); err != nil {
		t.Fatal(err)
	}
	if len(fake.calls) != 0 {
		t.Errorf("unexpected calls %v", fake.calls)
	}
}
