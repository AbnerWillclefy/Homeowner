package voice

// interpretRequest is the body of POST /home/voice/interpret.
type interpretRequest struct {
	Transcript string `json:"transcript"`
	Locale     string `json:"locale"`
	// History are the earlier turns since the last apply, at most maxHistory,
	// oldest first. The last turn's actions are the pending list.
	History []historyTurn `json:"history"`
}

// Statuses of a Response.
const (
	statusOK                = "ok"
	statusNothingUnderstood = "nothing_understood"
	statusTooMany           = "too_many"
	// statusPartial: part of the command became an action and part did not.
	statusPartial = "partial"
)

// kindRecord is the kind of an action that records a Completion.
const kindRecord = "record"

// Response is what the Resident is shown to confirm or, for a record, have
// applied. Every field is fixed vocabulary, ids, Chore data or the Resident's
// own words turned into a validated Chore: the model's free text is never
// passed on. Names are never in it: the PWA names the Residents it already
// holds. Actions replace the pending list the Resident held: a turn that
// corrects an earlier one answers with the whole new list. Status is ok,
// partial (a part of the command is no action), nothing_understood or
// too_many (more than 5 proposals, none shown).
type Response struct {
	Status    string   `json:"status"`
	Actions   []Action `json:"actions"`
	Remaining int      `json:"remaining"`
}

// Action is one proposal. With Candidates, Request and ChoreID are absent and
// each candidate is a fully resolved action of its own. A record (kind
// "record") carries the Chore, the Home-local day On, and People: one array
// of Resident ids per person, where one id is resolved and several or none
// are a pick the Resident must make. Its Request is present only when every
// slot is resolved and the day is not AlreadyRecorded. HeldBy are the other
// Residents holding the Chore's open Task today. It lives in the response
// only: the prompt never says who holds a Task.
type Action struct {
	Kind       string       `json:"kind"`
	Request    *HTTPRequest `json:"request,omitempty"`
	TaskID     string       `json:"taskId,omitempty"`
	ChoreID    string       `json:"choreId,omitempty"`
	ChoreName  string       `json:"choreName,omitempty"`
	Changed    []string     `json:"changed,omitempty"`
	Candidates []Action     `json:"candidates,omitempty"`

	On              string     `json:"on,omitempty"`
	People          [][]string `json:"people,omitempty"`
	HeldBy          []string   `json:"heldBy,omitempty"`
	AlreadyRecorded bool       `json:"alreadyRecorded,omitempty"`
}

// HTTPRequest is the exact call the browser makes when the Resident confirms.
type HTTPRequest struct {
	Method string `json:"method"`
	Path   string `json:"path"`
	Body   any    `json:"body"`
}

// allowanceResponse is GET /home/voice: the calls the caller has left today.
type allowanceResponse struct {
	Remaining int `json:"remaining"`
	Limit     int `json:"limit"`
}
