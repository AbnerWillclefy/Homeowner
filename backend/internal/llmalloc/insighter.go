package llmalloc

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/explain"
)

// Insighter writes the weekly insight (ADR 0041) through the same Client as the
// Explainer: one call per Resident, never one per Home. It is the one place the
// model sees names, Chore titles and a Resident's own Energy and Restrictions;
// what exactly is sent is the caller's Facts (package insight), reviewed against
// the ADR's "Never sent" list. It is never trusted: the caller validates the text
// (insight.ValidAnswer) and stores nothing when it fails.
type Insighter struct {
	client Client
}

// NewInsighter returns an Insighter that asks client.
func NewInsighter(client Client) *Insighter { return &Insighter{client: client} }

// InsightAnswer is the summary and the one recommendation, in both locales. It
// has the shape of insight.Answer, which llmalloc cannot import (insight imports
// this package for Usage).
type InsightAnswer struct {
	Summary        explain.Texts
	Recommendation explain.Texts
}

// Write asks the model for one insight about the facts, any value that marshals
// to JSON. Client errors are returned as they are; an answer that is not the
// four strings, is too large or has data after it is ErrInvalidResponse. The
// *Usage is what the call consumed, also when the answer is invalid; nil when
// the call returned none.
func (i *Insighter) Write(ctx context.Context, facts any) (InsightAnswer, *Usage, error) {
	user, err := json.Marshal(facts)
	if err != nil {
		return InsightAnswer{}, nil, fmt.Errorf("llm: build insight prompt: %w", err)
	}
	raw, usage, err := i.client.Complete(ctx, Request{
		System:    insightSystemPrompt,
		User:      string(user),
		Schema:    insightSchema,
		MaxTokens: 600,
	})
	if err != nil {
		return InsightAnswer{}, usage, err
	}
	a, err := decodeInsight(raw)
	return a, usage, err
}

const insightSystemPrompt = `You write a short reading of one Resident's past week in a shared household, and one recommendation for the week ahead.

The user message is JSON about the week: the reader (their name, their Energy on each day, their own lasting Restrictions, and counts of the Tasks proposed to them and kept, taken from the pool, and done, with the Effort done, and when they have any their points earned and tiers), their housemates (name, done count and Effort done), and each Chore that moved (title, category, how many times the reader and others did it, how many times it was refused, the reasons it was left in the pool, and how many days overdue it ended the week).
When the reader has ranks, it holds pointsEarned (the points their week added; never a loss) and their tier at the start and the end of the week (tierStart, tierEnd). You may mention a tier moving up, or points earned, in an encouraging way. Never present a tier or points as a loss, a ranking or a comparison with a housemate, and do not mention ranks when the field is absent.
proposed counts the Tasks the plans kept for the reader: a refused Task is not in it. refused is per Chore, never per Resident: do not say who refused.

Write in the second person ("you"), for the reader only.
summary: what got done and what stalled, at most 280 characters.
recommendation: exactly one concrete, advisory suggestion for the week ahead, at most 200 characters. Suggest, never command, and never blame anyone.
Use only the facts given. Do not invent reasons, names, times or promises.
Do not mention any housemate's health, Energy or Restrictions, even if you could guess them.
Write each text twice: once in English (en_US) and once in Brazilian Portuguese (pt_BR), plain text only with no links, markup or line breaks.`

var insightSchema = map[string]any{
	"type":                 "object",
	"additionalProperties": false,
	"required":             []string{"summary_en_US", "summary_pt_BR", "recommendation_en_US", "recommendation_pt_BR"},
	"properties": map[string]any{
		"summary_en_US":        map[string]any{"type": "string"},
		"summary_pt_BR":        map[string]any{"type": "string"},
		"recommendation_en_US": map[string]any{"type": "string"},
		"recommendation_pt_BR": map[string]any{"type": "string"},
	},
}

type insightWire struct {
	SummaryEnUS        *string `json:"summary_en_US"`
	SummaryPtBR        *string `json:"summary_pt_BR"`
	RecommendationEnUS *string `json:"recommendation_en_US"`
	RecommendationPtBR *string `json:"recommendation_pt_BR"`
}

// decodeInsight reads the answer strictly, like decodeExplanations.
func decodeInsight(raw json.RawMessage) (InsightAnswer, error) {
	if len(raw) > maxAnswerBytes {
		return InsightAnswer{}, fmt.Errorf("%w: %d bytes", ErrInvalidResponse, len(raw))
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	var w insightWire
	if err := dec.Decode(&w); err != nil {
		return InsightAnswer{}, fmt.Errorf("%w: %w", ErrInvalidResponse, err)
	}
	if err := dec.Decode(&json.RawMessage{}); err != io.EOF {
		return InsightAnswer{}, fmt.Errorf("%w: data after the answer", ErrInvalidResponse)
	}
	if w.SummaryEnUS == nil || w.SummaryPtBR == nil || w.RecommendationEnUS == nil || w.RecommendationPtBR == nil {
		return InsightAnswer{}, fmt.Errorf("%w: all four texts are required", ErrInvalidResponse)
	}
	return InsightAnswer{
		Summary:        explain.Texts{EnUS: *w.SummaryEnUS, PtBR: *w.SummaryPtBR},
		Recommendation: explain.Texts{EnUS: *w.RecommendationEnUS, PtBR: *w.RecommendationPtBR},
	}, nil
}
