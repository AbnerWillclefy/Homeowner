// Package llmalloc is the client of the language model and what is built on
// it: the Explainer, the Categorizer, the ReceiptReader and the voice and
// finance conversations. It does I/O, so it lives outside the pure allocation
// package, and the model is never trusted: its answers are validated in Go.
//
// The Explainer shows the model opaque ids (a Task's responsible Resident
// included), numbers and fixed vocabulary only, never names, emails, Chore
// titles or any text a User typed. This keeps personal data out of a third
// party and leaves nothing to inject a prompt through.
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
	"context"
	"encoding/json"
	"errors"
)

// ErrInvalidResponse is an answer that is not well formed: not JSON, an
// unknown field or reason, a missing list, or too large.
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
