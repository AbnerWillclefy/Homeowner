package llmalloc

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/explain"
)

// Explainer writes the plain-language explanation of a Home's Day Plan through
// the same Client the Allocator uses: one call covers every Resident of the
// Home. Like the Allocator it is never trusted: the caller keeps the template
// for any Resident whose summary is missing or fails explain.ValidSummary.
//
// The model sees opaque ids, numbers, reason ids and the Category vocabulary
// only: no names, no Chore titles, no free text. The text is advisory prose;
// the plan was refereed before and the reason labels on each card stay the
// ground truth.
type Explainer struct {
	client Client
}

// NewExplainer returns an Explainer that asks client.
func NewExplainer(client Client) *Explainer { return &Explainer{client: client} }

// Explain asks the model for one summary (headline and detail) per Resident and
// returns the valid ones by Resident id. Client errors are returned as they are;
// an answer that is not a well-formed list, or is in the old shape, is
// ErrInvalidResponse. An entry with an unknown or repeated Resident id, a
// missing part, or a part that fails explain.ValidSummary, is dropped, so a
// Resident can be missing from the result. The *Usage is what the call
// consumed, also when the answer is invalid; nil when the call returned none.
func (e *Explainer) Explain(ctx context.Context, residents []explain.ResidentFacts) (map[string]explain.Summary, *Usage, error) {
	user, err := json.Marshal(explainInput{Residents: residents})
	if err != nil {
		return nil, nil, fmt.Errorf("llm: build explanation prompt: %w", err)
	}
	raw, usage, err := e.client.Complete(ctx, Request{
		System:    explainSystemPrompt,
		User:      string(user),
		Schema:    explainSchema,
		MaxTokens: min(256+400*len(residents), 4000),
	})
	if err != nil {
		return nil, usage, err
	}
	texts, err := decodeExplanations(raw, residents)
	return texts, usage, err
}

const explainSystemPrompt = `You explain today's household Day Plan to each Resident of one Home.

The user message is JSON: for each Resident, their energy, the Tasks they were given and the reasons of the Tasks left in the pool.
Each Task has the reason it was given (deadline_today, importance, lateness, fits_energy, liked, spared_dislike, turn_taking, rescue_day, taken), its category, effort, importance and people (2 means shared with a partner). Pool reasons say why Tasks nobody holds were left out (awaiting_rescue means a long-overdue Task waits for the day with the most Energy, then it is done alone, reason rescue_day).

Write for each Resident, in the second person ("you"), a summary of the whole day made of a headline and a detail.
The headline is one plain sentence about the whole day, at most 120 characters.
The detail is one or two plain, warm sentences, at most 280 characters, saying why the day looks the way it does. Do not restate each Task's reason: mention at most the main reason or two, and the pool.
A day with energy 0 reads as rest being the plan, with no blame or urgency.
Use only the facts given. Do not invent reasons, names, times or promises, and do not mention other Residents.
Write the headline and the detail twice: once in English (en_US) and once in Brazilian Portuguese (pt_BR), plain text only with no links, markup or line breaks.
Answer for every Resident, using their resident_id exactly as given.`

var explainSchema = map[string]any{
	"type":                 "object",
	"additionalProperties": false,
	"required":             []string{"explanations"},
	"properties": map[string]any{
		"explanations": map[string]any{
			"type": "array",
			"items": map[string]any{
				"type":                 "object",
				"additionalProperties": false,
				"required":             []string{"resident_id", "headline_en_US", "headline_pt_BR", "detail_en_US", "detail_pt_BR"},
				"properties": map[string]any{
					"resident_id":    map[string]any{"type": "string"},
					"headline_en_US": map[string]any{"type": "string"},
					"headline_pt_BR": map[string]any{"type": "string"},
					"detail_en_US":   map[string]any{"type": "string"},
					"detail_pt_BR":   map[string]any{"type": "string"},
				},
			},
		},
	},
}

type explainInput struct {
	Residents []explain.ResidentFacts `json:"residents"`
}

type explainAnswer struct {
	Explanations *[]struct {
		ResidentID   string `json:"resident_id"`
		HeadlineEnUS string `json:"headline_en_US"`
		HeadlinePtBR string `json:"headline_pt_BR"`
		DetailEnUS   string `json:"detail_en_US"`
		DetailPtBR   string `json:"detail_pt_BR"`
	} `json:"explanations"`
}

// decodeExplanations reads the answer strictly: size-capped, unknown fields
// refused, nothing after it.
func decodeExplanations(raw json.RawMessage, residents []explain.ResidentFacts) (map[string]explain.Summary, error) {
	if len(raw) > maxAnswerBytes {
		return nil, fmt.Errorf("%w: %d bytes", ErrInvalidResponse, len(raw))
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	var a explainAnswer
	if err := dec.Decode(&a); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrInvalidResponse, err)
	}
	if err := dec.Decode(&json.RawMessage{}); err != io.EOF {
		return nil, fmt.Errorf("%w: data after the answer", ErrInvalidResponse)
	}
	if a.Explanations == nil {
		return nil, fmt.Errorf("%w: explanations are required", ErrInvalidResponse)
	}

	known := make(map[string]bool, len(residents))
	for _, r := range residents {
		known[r.ResidentID] = true
	}
	// One pass. A repeated id is a confused answer: neither copy is kept,
	// whichever is valid or comes first.
	out := map[string]explain.Summary{}
	seen := map[string]bool{}
	for _, x := range *a.Explanations {
		if !known[x.ResidentID] {
			continue
		}
		if seen[x.ResidentID] {
			delete(out, x.ResidentID)
			continue
		}
		seen[x.ResidentID] = true
		s := explain.Summary{
			Headline: explain.Texts{EnUS: x.HeadlineEnUS, PtBR: x.HeadlinePtBR},
			Detail:   explain.Texts{EnUS: x.DetailEnUS, PtBR: x.DetailPtBR},
		}
		if explain.ValidSummary(s) {
			out[x.ResidentID] = s
		}
	}
	return out, nil
}
