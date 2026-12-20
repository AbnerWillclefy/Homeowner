package llmalloc_test

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
)

const goodInsight = `{"summary_en_US":"s en","summary_pt_BR":"s pt","recommendation_en_US":"r en","recommendation_pt_BR":"r pt"}`

func writeWith(t *testing.T, answer string) (llmalloc.InsightAnswer, error) {
	t.Helper()
	fake := llmalloc.NewFakeClient()
	fake.Answer(answer)
	got, _, err := llmalloc.NewInsighter(fake).Write(context.Background(), map[string]string{"k": "v"})
	return got, err
}

func TestInsighterReadsTheFourTexts(t *testing.T) {
	t.Parallel()
	got, err := writeWith(t, goodInsight)
	if err != nil {
		t.Fatal(err)
	}
	if got.Summary.EnUS != "s en" || got.Summary.PtBR != "s pt" || got.Recommendation.EnUS != "r en" || got.Recommendation.PtBR != "r pt" {
		t.Errorf("got %+v", got)
	}
}

func TestInsighterRefusesABadShape(t *testing.T) {
	t.Parallel()
	for name, answer := range map[string]string{
		"not json":          `nope`,
		"an extra field":    strings.Replace(goodInsight, `}`, `,"extra":"x"}`, 1),
		"a missing field":   `{"summary_en_US":"a","summary_pt_BR":"b","recommendation_en_US":"c"}`,
		"two answers":       goodInsight + goodInsight,
		"a wrong type":      `{"summary_en_US":1,"summary_pt_BR":"b","recommendation_en_US":"c","recommendation_pt_BR":"d"}`,
		"over the byte cap": `{"summary_en_US":"` + strings.Repeat("a", 70<<10) + `"}`,
	} {
		if _, err := writeWith(t, answer); !errors.Is(err, llmalloc.ErrInvalidResponse) {
			t.Errorf("%s: err = %v, want ErrInvalidResponse", name, err)
		}
	}
}

func TestInsighterSendsOneCallWithTheFactsAsJSON(t *testing.T) {
	t.Parallel()
	fake := llmalloc.NewFakeClient()
	fake.Answer(goodInsight)
	if _, usage, err := llmalloc.NewInsighter(fake).Write(context.Background(), map[string]string{"k": "v"}); err != nil || usage == nil {
		t.Fatalf("err = %v, usage = %v", err, usage)
	}
	req := fake.LastRequest()
	if fake.Calls() != 1 || req.User != `{"k":"v"}` || req.System == "" || req.MaxTokens != 600 {
		t.Errorf("calls = %d, request = %+v", fake.Calls(), req)
	}
}

// The ranks block (#1182): the model may praise a climb, and never frames a
// tier as a loss or a point total as a ranking against housemates.
func TestInsighterPromptGuidesTheRanksWording(t *testing.T) {
	t.Parallel()
	fake := llmalloc.NewFakeClient()
	fake.Answer(goodInsight)
	if _, _, err := llmalloc.NewInsighter(fake).Write(context.Background(), map[string]string{}); err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"pointsEarned", "tierStart", "tierEnd", "encouraging", "Never present a tier or points as a loss"} {
		if !strings.Contains(fake.LastRequest().System, want) {
			t.Errorf("the system prompt does not say %q", want)
		}
	}
}

func TestFakeClientKeepsEveryRequest(t *testing.T) {
	t.Parallel()
	fake := llmalloc.NewFakeClient()
	fake.Answer(goodInsight)
	in := llmalloc.NewInsighter(fake)
	for _, v := range []string{"one", "two"} {
		if _, _, err := in.Write(context.Background(), v); err != nil {
			t.Fatal(err)
		}
	}
	got := fake.Requests()
	if len(got) != 2 || got[0].User != `"one"` || got[1].User != `"two"` {
		t.Errorf("requests = %+v", got)
	}
	got[0].User = "changed"
	if fake.Requests()[0].User != `"one"` {
		t.Error("Requests returned the fake's own slice")
	}
}
