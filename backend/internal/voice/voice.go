// Package voice interprets a Resident's spoken command. Unlike the Allocator
// and the Explainer, it sends the model Chore titles and the Resident's words,
// today's date, the Home's Residents (id and display name, never an email) and
// up to 4 earlier turns of the open conversation with their pending actions
// (ADR 0035, amending ADR 0020). A Resident confirms Chore proposals; a record
// (kind "record") is applied without a tap after a visible timer. It never
// sends Energy, Restrictions, Preferences, Check-ins, emails or another Home.
// A transcript, history included, is neither stored nor logged; voice_calls
// and voice rows in llm_call_events hold ids, counts and fixed vocabulary only.
//
// A later tool that reads data or acts without confirmation, or an MCP
// server, needs a new ADR.
package voice

// DailyLimit is the voice calls a Resident may make per local day, apart from
// the Home's allocator and explanation calls.
const DailyLimit = 20
