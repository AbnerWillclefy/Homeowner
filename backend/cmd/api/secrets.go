package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/ssm"
)

// secretParams maps a plain variable to the variable naming the SSM parameter
// that holds its value. Lambda environment variables cannot reference SSM and
// would expose the URLs in the console, so the function reads them at startup.
//
// An optional entry disables one feature instead of the service: when its
// parameter is missing or empty, the variable stays empty and a warning names it.
// A failed call always stops the start. GetParameters takes at most 10 names.
var secretParams = []struct {
	plain, param string
	optional     bool
}{
	{"DATABASE_URL", "DATABASE_URL_SSM_PARAM", false},
	{"MIGRATE_DATABASE_URL", "MIGRATE_DATABASE_URL_SSM_PARAM", false},
	{"VAPID_PRIVATE_KEY", "VAPID_PRIVATE_KEY_SSM_PARAM", false},
	{"ANTHROPIC_API_KEY", "ANTHROPIC_API_KEY_SSM_PARAM", false},
	{"FINANCE_ALLOWLIST", "FINANCE_ALLOWLIST_SSM_PARAM", false},
	{"FINANCE_ENCRYPTION_KEY", "FINANCE_ENCRYPTION_KEY_SSM_PARAM", true},
}

// parameterGetter is the slice of the SSM client the resolver needs.
type parameterGetter interface {
	GetParameters(ctx context.Context, in *ssm.GetParametersInput, opts ...func(*ssm.Options)) (*ssm.GetParametersOutput, error)
}

// withSSMSecrets returns a getenv that serves secrets from SSM for each plain
// variable that is empty while its *_SSM_PARAM variable is set. A plain
// variable always wins. All of them are read in one call, so that many cold
// starts at once stay under SSM's rate limit. A throttled call is left to the
// SDK's standard retries. Errors name the parameters and never carry a value.
func withSSMSecrets(ctx context.Context, client parameterGetter, getenv func(string) string) (func(string) string, error) {
	var names []string
	for _, s := range secretParams {
		if name := getenv(s.param); name != "" && getenv(s.plain) == "" {
			names = append(names, name)
		}
	}
	if len(names) == 0 {
		return getenv, nil
	}
	out, err := client.GetParameters(ctx, &ssm.GetParametersInput{Names: names, WithDecryption: boolPtr(true)})
	if err != nil {
		return nil, fmt.Errorf("read SSM parameters %s: %w", strings.Join(names, ", "), err)
	}
	// A name SSM does not have is absent from Parameters.
	values := map[string]string{}
	for _, p := range out.Parameters {
		values[aws.ToString(p.Name)] = aws.ToString(p.Value)
	}
	resolved := map[string]string{}
	for _, s := range secretParams {
		name := getenv(s.param)
		if name == "" || getenv(s.plain) != "" {
			continue
		}
		if values[name] != "" {
			resolved[s.plain] = values[name]
			continue
		}
		if !s.optional {
			return nil, fmt.Errorf("SSM parameter %s is missing or empty", name)
		}
		slog.Warn("optional SSM parameter missing or empty, feature disabled", "parameter", name)
	}
	return func(k string) string {
		if v, ok := resolved[k]; ok {
			return v
		}
		return getenv(k)
	}, nil
}

// ssmGetenv wires withSSMSecrets to the real SSM client, creating it only when
// some parameter name is actually set so local runs need no AWS configuration.
func ssmGetenv(ctx context.Context, getenv func(string) string) (func(string) string, error) {
	need := false
	for _, s := range secretParams {
		if getenv(s.param) != "" && getenv(s.plain) == "" {
			need = true
		}
	}
	if !need {
		return getenv, nil
	}
	awsCfg, err := awsconfig.LoadDefaultConfig(ctx)
	if err != nil {
		return nil, errors.New("load AWS config for SSM")
	}
	return withSSMSecrets(ctx, ssm.NewFromConfig(awsCfg), getenv)
}

func boolPtr(b bool) *bool { return &b }
