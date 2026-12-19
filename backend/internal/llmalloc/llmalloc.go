// Package llmalloc is the LLM allocator (ADR 0004): it asks a language model
// for a Day Plan and turns the answer into an allocation.Result. It does I/O,
// so it lives outside the pure allocation package, and it is never trusted:
// the caller referees every proposal with allocation.Check and falls back to
// the baseline when it fails.
//
// The Allocator and the Explainer show the model opaque ids (a Task's
// responsible Resident included), numbers and fixed vocabulary only, never names, emails, Chore titles or any text a User typed.
// This keeps personal data out of a third party and leaves nothing to inject a
// prompt through.
//
// The Categorizer (categorizer.go) is the exception: it sees bank merchant
// text, which a bank wrote and a User did not type. What is filtered, in Go and
// not by the model: only the normalised merchant key is sent (letters only, so
// no digits, dates or card fragments), never an amount, a date, an account name
// or an id; and keys that start like a transfer to a person (PIX, TED, DOC,
// TRANSF) are never sent, since bank descriptions of those carry the
// counterparty's name. The answer is a closed enum by index, so the model never
// writes text back.
//
// Voice commands (package voice) send Chore titles and the Resident's words,
// behind a confirmation: see ADR 0020. The ReceiptReader (receipt.go) sends a
// photo of a grocery receipt, which the User takes and then checks and corrects
// before anything is saved: see ADR 0026. Nothing in the photo is stored or
// logged, and the answer is validated in Go like every other.
//
// The finance chat (package finchat) is the last exception: it sends a User's
// own amounts, dates and descriptions through read-only tools, with transfers
// and Manual cards redacted in Go, and stores and logs nothing of the
// conversation: see ADR 0027.
//
// The Insighter (insighter.go) is the weekly insight's exception to the "ids
// only" rule above: one call per Resident per week shows the model display
// names, Chore titles and that Resident's own Energy and lasting Restrictions,
// never a housemate's, an email or an id. What is sent and what never is lives
// in ADR 0041, and its text is validated in Go before it is stored.
package llmalloc

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"slices"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
)

// ErrInvalidResponse is an answer that is not a well-formed plan: not JSON,
// an unknown field or reason, a missing list, or too large.
var ErrInvalidResponse = errors.New("llm: invalid response")

// maxAnswerBytes bounds the answer we are willing to decode.
const maxAnswerBytes = 64 << 10

// Request is one call to the model.
type Request struct {
	// System holds the static rules.
	System string
	// User is the day's state as JSON.
	User string
	// Schema is the JSON Schema the answer must follow.
	Schema map[string]any
	// MaxTokens bounds the answer.
	MaxTokens int
	// Thinking turns on adaptive thinking, whose tokens count against
	// MaxTokens. Off, the model answers straight away.
	Thinking bool
	// Tools, when set, makes the model answer with tool calls instead of
	// Schema: Complete then returns a JSON array of ToolCall. Not with Thinking.
	Tools []Tool
	// Image, when set, is a JPEG sent before User as an image block. Only the
	// ReceiptReader uses it.
	Image []byte
}

// Tool is one action the model may propose. InputSchema is a strict JSON
// Schema object: additionalProperties false on every object.
type Tool struct {
	Name        string
	Description string
	InputSchema map[string]any
}

// ToolCall is one action the model proposed, with its raw input.
type ToolCall struct {
	Name  string          `json:"name"`
	Input json.RawMessage `json:"input"`
}

// Usage is what one call to the model consumed. Model is the one the client
// was configured with (LLM_MODEL), the key of the price table, not the
// snapshot id a response may carry. Adaptive thinking tokens are inside
// OutputTokens.
type Usage struct {
	Model        string
	InputTokens  int64
	OutputTokens int64
}

// Client sends a Request to a model and returns its structured answer, the
// JSON object that follows Request.Schema, or with Request.Tools a JSON array
// of ToolCall. It must honour ctx's deadline.
//
// The *Usage is nil when the API sent none (a timeout, a transport or HTTP
// error), and non-nil whenever a response came back, even with an error such
// as ErrInvalidResponse: the tokens were spent. nil is not zero tokens.
//
// Client covers single-shot calls only. The multi-turn tool conversation the
// chat uses is Anthropic.Converse, which is not part of this interface: its
// consumer declares the one method it needs (ScriptedClient is its fake).
type Client interface {
	Complete(ctx context.Context, req Request) (json.RawMessage, *Usage, error)
}

// Allocator proposes Day Plans through a Client.
type Allocator struct {
	client Client
}

// New returns an Allocator that asks client.
func New(client Client) *Allocator { return &Allocator{client: client} }

// Name goes in the run record of every plan this Allocator makes.
func (a *Allocator) Name() string { return "llm" }

// Token budget of one call. Adaptive thinking spends output tokens, which
// count against max_tokens, and it has no budget_tokens: the ceiling is the
// only limit. A truncated answer is a fallback (llm_invalid_response), unused
// allowance costs nothing, and the caller's call deadline bounds the time
// either way, so the allowance errs high.
const (
	thinkingAllowance   = 4096
	answerTokensPerTask = 128
	maxTokensCap        = 8192
)

// maxTokens is the thinking allowance plus room for the answer on n Tasks,
// never above the cap.
func maxTokens(n int) int { return min(thinkingAllowance+answerTokensPerTask*n, maxTokensCap) }

// Propose asks the model for a Day Plan. Go decides first what the model must
// not: a Task not allowed today, or with too few eligible Residents, goes
// straight to the pool and is not sent; the rest carry the Residents who may
// take them. When nothing is left to ask, the model is not called. Errors
// from the client are returned as they are (a deadline stays
// context.DeadlineExceeded); an answer that is not a well-formed plan is
// ErrInvalidResponse. A well-formed plan may still break every rule: only
// allocation.Check decides.
//
// The Proposal's Usage is what the call consumed, also when the answer is
// invalid (the Proposal is returned with the error then). Called says whether
// the model was asked at all: false (with a nil Usage) when nothing was left
// to ask, true with a nil Usage when the call returned none.
func (a *Allocator) Propose(ctx context.Context, st allocation.State) (Proposal, error) {
	open, pooled := screen(st)
	if len(open) == 0 {
		return Proposal{Result: build(nil, nil, st, pooled)}, nil
	}
	in := inputOf(st, open)
	user, err := json.Marshal(in)
	if err != nil {
		return Proposal{}, fmt.Errorf("llm: build prompt: %w", err)
	}
	raw, usage, err := a.client.Complete(ctx, Request{
		System:    systemPrompt,
		User:      string(user),
		Schema:    schema,
		MaxTokens: maxTokens(len(in.Tasks)),
		Thinking:  true,
	})
	if err != nil {
		return Proposal{Usage: usage, Called: true}, err
	}
	res, err := decode(raw, st, pooled)
	return Proposal{Result: res, Usage: usage, Called: true}, err
}

// Proposal is what Propose returns: the plan and what asking for it cost.
type Proposal struct {
	Result allocation.Result
	// Usage is what the call consumed; nil when the API sent none.
	Usage *Usage
	// Called is false when nothing was left to ask the model.
	Called bool
}

// AssignmentReasons and PoolReasons are the only reasons the model may give.
var (
	AssignmentReasons = []allocation.Reason{
		allocation.ReasonDeadlineToday, allocation.ReasonImportance, allocation.ReasonLateness,
		allocation.ReasonFitsEnergy, allocation.ReasonLiked, allocation.ReasonSparedDislike, allocation.ReasonTurnTaking,
	}
	PoolReasons = []allocation.Reason{
		allocation.ReasonNoEnergyLeft, allocation.ReasonRestrictedForAll,
		allocation.ReasonTwoPersonDeferred, allocation.ReasonWeekdayNotAllowed,
	}
)

const systemPrompt = `You plan today's household chores for one Home.

The user message is JSON: today's date and weekday (0 = Sunday), the Residents and the open Tasks.
Assign Tasks to Residents and leave the rest in the pool. Hard rules, never break them:
- The total effort of a Resident's Tasks must not exceed their energy.
- Give a Task only to a Resident listed in its eligible. Tasks not in the input are already decided.
- A Task with "with" goes to that Resident and one other eligible Resident.
- A Task with people 2 goes to exactly two different Residents, each paying its full effort, and appears once per Resident. Otherwise it stays in the pool.
- Give each Task to at most one Resident (two for people 2). Use only ids from the input.

Priorities, in order: Tasks whose window_end is today or earlier, then importance (essential, normal, nice_to_have), then the oldest window_start.
Among Residents who may take a Task: prefer one who likes its chore, spare one who dislikes it, and when all dislike it, give it to whoever did it longest ago (last_done; absent means never).

Give one reason per assignment and per pooled Task, from the allowed values only.`

var schema = map[string]any{
	"type":                 "object",
	"additionalProperties": false,
	"required":             []string{"assignments", "pool"},
	"properties": map[string]any{
		"assignments": map[string]any{
			"type": "array",
			"items": map[string]any{
				"type":                 "object",
				"additionalProperties": false,
				"required":             []string{"task_id", "resident_id", "reason"},
				"properties": map[string]any{
					"task_id":     map[string]any{"type": "string"},
					"resident_id": map[string]any{"type": "string"},
					"reason":      map[string]any{"type": "string", "enum": AssignmentReasons},
				},
			},
		},
		"pool": map[string]any{
			"type": "array",
			"items": map[string]any{
				"type":                 "object",
				"additionalProperties": false,
				"required":             []string{"task_id", "reason"},
				"properties": map[string]any{
					"task_id": map[string]any{"type": "string"},
					"reason":  map[string]any{"type": "string", "enum": PoolReasons},
				},
			},
		},
	},
}

// input is what the model sees: ids, numbers and fixed vocabulary only.
type input struct {
	Today     string          `json:"today"`
	Weekday   int             `json:"weekday"`
	Residents []residentInput `json:"residents"`
	Tasks     []taskInput     `json:"tasks"`
}

type residentInput struct {
	ID          string            `json:"id"`
	Energy      int               `json:"energy"`
	Preferences map[string]string `json:"preferences,omitempty"`
	LastDone    map[string]string `json:"last_done,omitempty"`
}

// taskInput is a Task the model may place. Eligible lists, sorted, the
// Residents who may take it by weekday and Restrictions, decided in Go.
type taskInput struct {
	ID          string                `json:"id"`
	ChoreID     string                `json:"chore_id"`
	Effort      int                   `json:"effort"`
	Importance  allocation.Importance `json:"importance"`
	People      int                   `json:"people"`
	WindowStart string                `json:"window_start"`
	WindowEnd   string                `json:"window_end"`
	Eligible    []string              `json:"eligible"`
	// With is the responsible Resident of a two-person Task, who must be one
	// of its two.
	With string `json:"with,omitempty"`
}

// screen decides in Go what the model must not. It returns the Tasks the model
// may place, each with its eligible Residents, and the entries it pooled
// itself, in the baseline's order of checks: weekday not allowed, then a
// responsible Resident who is absent or not eligible (waiting_for_responsible),
// then too few eligible Residents (counted over all Residents, not only those
// with Energy). A one-person Task with a responsible Resident is offered to
// them alone (Eligible does that); a two-person one carries them as With. A
// Task with Effort below 1 still goes to the model, as before.
// Energy is not filtered here: over_energy is the model's job and the
// referee's.
func screen(st allocation.State) (open []taskInput, pooled []allocation.PoolEntry) {
	for _, t := range st.Tasks {
		if !allocation.WeekdayAllowed(t, st.Today) {
			pooled = append(pooled, allocation.PoolEntry{TaskID: t.ID, Reason: allocation.ReasonWeekdayNotAllowed})
			continue
		}
		if t.Responsible != "" {
			i := slices.IndexFunc(st.Residents, func(r allocation.Resident) bool { return r.ID == t.Responsible })
			if i < 0 || !allocation.Eligible(st.Residents[i], t, st.Today) {
				pooled = append(pooled, allocation.PoolEntry{TaskID: t.ID, Reason: allocation.ReasonWaitingForResponsible})
				continue
			}
		}
		var eligible []string
		for _, r := range st.Residents {
			if allocation.Eligible(r, t, st.Today) {
				eligible = append(eligible, r.ID)
			}
		}
		if len(eligible) < allocation.PeopleNeeded(t) {
			pooled = append(pooled, allocation.PoolEntry{TaskID: t.ID, Reason: allocation.ReasonRestrictedForAll})
			continue
		}
		slices.Sort(eligible)
		in := taskInput{ID: t.ID, ChoreID: t.ChoreID, Effort: t.Effort, Importance: t.Importance,
			People: t.People, WindowStart: day(t.WindowStart), WindowEnd: day(t.WindowEnd), Eligible: eligible}
		if allocation.PeopleNeeded(t) > 1 {
			in.With = t.Responsible
		}
		open = append(open, in)
	}
	return open, pooled
}

// inputOf formats what the model sees: the Residents of st and the open Tasks
// that screen let through.
func inputOf(st allocation.State, open []taskInput) input {
	in := input{Today: day(st.Today), Weekday: st.Today.Weekday(),
		Residents: []residentInput{}, Tasks: open}
	for _, r := range st.Residents {
		ri := residentInput{ID: r.ID, Energy: r.Energy}
		for chore, p := range r.Preferences {
			if p == allocation.Neutral {
				continue
			}
			if ri.Preferences == nil {
				ri.Preferences = map[string]string{}
			}
			ri.Preferences[chore] = map[allocation.Preference]string{allocation.Like: "like", allocation.Dislike: "dislike"}[p]
		}
		for chore, d := range r.LastDone {
			if ri.LastDone == nil {
				ri.LastDone = map[string]string{}
			}
			ri.LastDone[chore] = day(d)
		}
		in.Residents = append(in.Residents, ri)
	}
	return in
}

func day(d allocation.Date) string { return d.Time().Format(time.DateOnly) }

// answer is the shape the schema asks for. The lists are pointers so a
// missing one is told apart from an empty one.
type answer struct {
	Assignments *[]struct {
		TaskID     string            `json:"task_id"`
		ResidentID string            `json:"resident_id"`
		Reason     allocation.Reason `json:"reason"`
	} `json:"assignments"`
	Pool *[]struct {
		TaskID string            `json:"task_id"`
		Reason allocation.Reason `json:"reason"`
	} `json:"pool"`
}

// decode reads the model's answer strictly and builds a complete Result: the
// assignments as given (Check judges them, duplicates included), and every
// other Task of st in the pool, with the model's reason when it gave one and
// no_energy_left when it left the Task out. A Task Go pooled keeps its Go
// reason; if the model assigned it anyway the assignment stays, the Task is
// not also pooled, and Check refuses the plan.
func decode(raw json.RawMessage, st allocation.State, goPooled []allocation.PoolEntry) (allocation.Result, error) {
	if len(raw) > maxAnswerBytes {
		return allocation.Result{}, fmt.Errorf("%w: %d bytes", ErrInvalidResponse, len(raw))
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	var a answer
	if err := dec.Decode(&a); err != nil {
		return allocation.Result{}, fmt.Errorf("%w: %w", ErrInvalidResponse, err)
	}
	if err := dec.Decode(&json.RawMessage{}); err != io.EOF {
		return allocation.Result{}, fmt.Errorf("%w: data after the answer", ErrInvalidResponse)
	}
	if a.Assignments == nil || a.Pool == nil {
		return allocation.Result{}, fmt.Errorf("%w: assignments and pool are required", ErrInvalidResponse)
	}

	var assignments []allocation.Assignment
	for _, as := range *a.Assignments {
		if as.TaskID == "" || as.ResidentID == "" || !slices.Contains(AssignmentReasons, as.Reason) {
			return allocation.Result{}, fmt.Errorf("%w: bad assignment %+v", ErrInvalidResponse, as)
		}
		assignments = append(assignments,
			allocation.Assignment{TaskID: as.TaskID, ResidentID: as.ResidentID, Reason: as.Reason})
	}
	reasons := map[string]allocation.Reason{}
	for _, p := range *a.Pool {
		if p.TaskID == "" || !slices.Contains(PoolReasons, p.Reason) {
			return allocation.Result{}, fmt.Errorf("%w: bad pool entry %+v", ErrInvalidResponse, p)
		}
		reasons[p.TaskID] = p.Reason
	}
	return build(assignments, reasons, st, goPooled), nil
}

// build makes the complete Result: the assignments as given, and every Task of
// st that is not assigned in the pool, in st's order. A pooled Task takes the
// reason Go gave it, else the model's, else no_energy_left; except that one
// with a responsible Resident is always waiting_for_responsible, whatever the
// model said, unless it is weekday_not_allowed, which wins as in
// allocation.Plan.
func build(assignments []allocation.Assignment, reasons map[string]allocation.Reason, st allocation.State, goPooled []allocation.PoolEntry) allocation.Result {
	if assignments == nil {
		assignments = []allocation.Assignment{} // the JSON stays []
	}
	res := allocation.Result{DayPlan: allocation.DayPlan{Assignments: assignments}}
	assigned := map[string]bool{}
	for _, as := range assignments {
		assigned[as.TaskID] = true
	}
	if reasons == nil {
		reasons = map[string]allocation.Reason{}
	}
	for _, p := range goPooled { // Go's reason wins over the model's
		reasons[p.TaskID] = p.Reason
	}
	for _, t := range st.Tasks {
		if assigned[t.ID] {
			continue
		}
		reason, ok := reasons[t.ID]
		if !ok {
			reason = allocation.ReasonNoEnergyLeft
		}
		if t.Responsible != "" && reason != allocation.ReasonWeekdayNotAllowed {
			reason = allocation.ReasonWaitingForResponsible
		}
		res.Pool = append(res.Pool, allocation.PoolEntry{TaskID: t.ID, Reason: reason})
	}
	return res
}
