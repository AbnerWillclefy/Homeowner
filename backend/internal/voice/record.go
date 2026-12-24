package voice

import (
	"encoding/json"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/chores"
)

// resident is a Resident of the Home as the prompt names them: name is the
// display name, nil when they have none, and never the email.
type resident struct {
	id   string
	name *string
}

// recordedOn is a Chore with a Completion on a Home-local day.
type recordedOn struct {
	choreID string
	on      allocation.Date
}

// scene is everything an answer is checked against: the Home's own Chores,
// open Tasks and Residents, and the day it is today there.
type scene struct {
	chores    []chores.Chore
	tasks     []taskRef
	residents []resident
	speaker   string
	today     allocation.Date
	// heldBy are the other Residents holding each Chore's open Task today.
	heldBy map[string][]string
	// recorded are the Completions of the last 30 days; it feeds alreadyRecorded
	// and never the prompt.
	recorded map[recordedOn]bool
	// lastDone is each Chore's latest Completion ever; it feeds lastDone on
	// candidates and never the prompt.
	lastDone map[string]allocation.Date
	// pending are the records the last turn left pending, by Chore.
	pending map[string][]Action
}

func dateString(d allocation.Date) string { return d.Time().Format(time.DateOnly) }

type recordInput struct {
	ChoreIDs []string   `json:"chore_ids"`
	DaysAgo  *int       `json:"days_ago"`
	People   [][]string `json:"people"`
}

// recordBody is the body of POST /home/chores/{id}/completions.
type recordBody struct {
	On          string   `json:"on"`
	ResidentIDs []string `json:"residentIds"`
}

// The time words that put a day out of reach or leave it vague, over the words
// of a transcript as spaces join them.
var (
	monthsOrYears = regexp.MustCompile(` (há|faz) ((mais|menos|cerca|perto) de |quase )?(\S+ ){1,2}(mês|meses|ano|anos) ` +
		`| (mês|meses|ano|anos) (atrás|passado) ` +
		`| (months?|years?) ago | last (month|year) `)
	namedMonth = regexp.MustCompile(` (?:(\d{1,2})(?:st|nd|rd|th|º|o)? )?(?:em|de|of|in|on|last) (janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro` +
		`|january|february|march|april|may|june|july|august|september|october|november|december)(?: (\d{1,2})(?:st|nd|rd|th|º|o)?)? `)
	dayOfLastMonth   = regexp.MustCompile(` (\d{1,2})(?:st|nd|rd|th|º|o)? (?:do mês passado|of last month) `)
	decemberLastYear = regexp.MustCompile(` (dezembro|december)( \d{1,2}(?:st|nd|rd|th|º|o)?)? (?:do ano passado|(?:of )?last year) `)
	months           = map[string]time.Month{"janeiro": 1, "fevereiro": 2, "março": 3, "abril": 4, "maio": 5, "junho": 6,
		"julho": 7, "agosto": 8, "setembro": 9, "outubro": 10, "novembro": 11, "dezembro": 12,
		"january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
		"july": 7, "august": 8, "september": 9, "october": 10, "november": 11, "december": 12}
)

// namesUnrecordableDay reports whether the transcript puts its time in months
// or years, or names a month, or a day of one, that days_ago cannot reach. The model
// clamps such a day into range (#1455), so this does not rest on its answer.
// A record repeated from the pending list is not dropped: see repeatsPending.
// shortcut: these phrases only, in any part of the command; a day said another
// way ("há 8 semanas", "3 de dezembro de 2025") rests on the model giving the
// real number or null.
func namesUnrecordableDay(transcript string, today allocation.Date) bool {
	words := strings.FieldsFunc(strings.ToLower(transcript), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	text := strings.ReplaceAll(" "+strings.Join(words, " ")+" ", " primeiro ", " 1 ")
	// "dia 28 do mês passado" and "dezembro do ano passado" may still be in reach:
	// take the period out when they are, and let days_ago date them.
	lastMonth := today.Time().AddDate(0, 0, -today.Time().Day()).Month()
	text = dayOfLastMonth.ReplaceAllStringFunc(text, func(said string) string {
		if day, _ := strconv.Atoi(dayOfLastMonth.FindStringSubmatch(said)[1]); inReach(lastMonth, day, today) {
			return " "
		}
		return said
	})
	if (today - maxDaysAgo).Time().Year() < today.Time().Year() {
		text = decemberLastYear.ReplaceAllString(text, " $1$2 ")
	}
	if monthsOrYears.MatchString(text) {
		return true
	}
	for _, m := range namedMonth.FindAllStringSubmatch(text, -1) {
		if day, _ := strconv.Atoi(m[1] + m[3]); !inReach(months[m[2]], day, today) {
			return true
		}
	}
	return false
}

// inReach reports whether days_ago can give this day of the month, or its first
// when none was said (0): a month partly out of reach names no day in it.
func inReach(month time.Month, day int, today allocation.Date) bool {
	for d := today - maxDaysAgo; d <= today; d++ {
		if t := d.Time(); t.Month() == month && t.Day() == max(day, 1) {
			return true
		}
	}
	return false
}

// pendingRecords reads the pending records off the last turn of history.
func pendingRecords(history []historyTurn) map[string][]Action {
	out := map[string][]Action{}
	if len(history) == 0 {
		return out
	}
	for _, raw := range history[len(history)-1].Actions {
		var a Action
		if json.Unmarshal(raw, &a) == nil && a.Kind == kindRecord {
			out[a.ChoreID] = append(out[a.ChoreID], a)
		}
	}
	return out
}

// repeatsPending reports whether a is a pending record again: the same Chore,
// day and people, in any order. A pick is the same when its candidates are.
func (sc scene) repeatsPending(a Action) bool {
	return slices.ContainsFunc(sc.pending[a.ChoreID], func(p Action) bool { return sameRecord(p, a) })
}

func sameRecord(p, a Action) bool {
	if len(p.Candidates) != len(a.Candidates) {
		return false
	}
	for _, c := range a.Candidates {
		if !slices.ContainsFunc(p.Candidates, func(q Action) bool { return sameRecord(q, c) }) {
			return false
		}
	}
	return p.ChoreID == a.ChoreID && p.On == a.On && slices.Equal(anyOrder(p.People), anyOrder(a.People))
}

func anyOrder(slots [][]string) []string {
	out := make([]string, len(slots))
	for i, s := range slots {
		out[i] = strings.Join(slices.Sorted(slices.Values(s)), ",")
	}
	slices.Sort(out)
	return out
}

// recordActions turns a record_completion call into actions. days_ago null or
// outside 0..29 and Chores that were not sent drop it. Several Chores left are
// candidates of one pick, unless each was already pending on its own: then the
// call corrects them all, and each is an action (#1456).
func recordActions(raw json.RawMessage, byID map[string]chores.Chore, sc scene) []Action {
	var in recordInput
	if !strictDecode(raw, &in) || in.DaysAgo == nil || *in.DaysAgo < 0 || *in.DaysAgo > maxDaysAgo {
		return nil
	}
	on := sc.today - allocation.Date(*in.DaysAgo)
	var found []Action
	done := map[string]bool{}
	for _, id := range in.ChoreIDs {
		c, ok := byID[id]
		if !ok || done[id] {
			continue
		}
		done[id] = true
		found = append(found, sc.recordOne(c, on, in.People))
	}
	if len(found) < 2 {
		return found
	}
	if split := sc.splitPending(found, byID, on, in.People); split != nil {
		return split
	}
	return []Action{{Kind: kindRecord, Candidates: found}}
}

// splitPending is nil unless every Chore found was pending on its own. One call
// has one list of people for all of them, so when it names just everyone the
// pending records named, each keeps its own; otherwise it corrects them all.
func (sc scene) splitPending(found []Action, byID map[string]chores.Chore, on allocation.Date, named [][]string) []Action {
	var held [][]string
	people := make([][][]string, len(found))
	for i, f := range found {
		p, ok := sc.pending[f.ChoreID]
		if !ok {
			return nil
		}
		people[i] = p[len(p)-1].People
		held = append(held, people[i]...)
	}
	if !slices.Equal(idSet(held), idSet(named)) {
		return found
	}
	out := make([]Action, len(found))
	for i, f := range found {
		out[i] = sc.recordOne(byID[f.ChoreID], on, people[i])
	}
	return out
}

func idSet(slots [][]string) []string {
	out := slices.Concat(slots...)
	slices.Sort(out)
	return slices.Compact(out)
}

func (sc scene) recordOne(c chores.Chore, on allocation.Date, named [][]string) Action {
	people := sc.slots(named, c.People)
	a := Action{Kind: kindRecord, ChoreID: c.ID, ChoreName: c.Name, On: dateString(on), People: people,
		HeldBy: sc.heldBy[c.ID], AlreadyRecorded: sc.recorded[recordedOn{c.ID, on}]}
	ids := make([]string, len(people))
	for i, s := range people {
		if len(s) != 1 {
			return a
		}
		ids[i] = s[0]
	}
	if !a.AlreadyRecorded {
		a.Request = &HTTPRequest{Method: "POST", Path: "/home/chores/" + c.ID + "/completions",
			Body: recordBody{On: a.On, ResidentIDs: ids}}
	}
	return a
}

// slots keeps the Home's own Resident ids of each named slot: one id is
// resolved, several are a pick. A repeated resolved id is one slot. A Chore of
// two with one slot gets its partner: the other Resident in a Home of two. Any
// slot still missing or empty is a pick among the Residents not resolved,
// and stays empty when fewer than two are left.
func (sc scene) slots(named [][]string, people int) [][]string {
	inHome := map[string]bool{}
	for _, r := range sc.residents {
		inHome[r.id] = true
	}
	resolved := map[string]bool{}
	var out [][]string
	for _, n := range named {
		keep := []string{}
		for _, id := range n {
			if inHome[id] && !slices.Contains(keep, id) {
				keep = append(keep, id)
			}
		}
		if len(keep) == 1 {
			if resolved[keep[0]] {
				continue
			}
			resolved[keep[0]] = true
		}
		out = append(out, keep)
	}
	if people == 2 && len(out) == 1 && len(out[0]) == 1 && len(sc.residents) == 2 {
		for _, r := range sc.residents {
			if !resolved[r.id] {
				out = append(out, []string{r.id})
				resolved[r.id] = true
			}
		}
	}
	for len(out) < people {
		out = append(out, []string{})
	}
	for i, s := range out {
		if len(s) == 0 {
			var c []string
			for _, r := range sc.residents {
				if !resolved[r.id] {
					c = append(c, r.id)
				}
			}
			// One candidate left is not a pick: it would read as resolved.
			if len(c) > 1 {
				out[i] = c
			}
		}
	}
	return out
}

// historyTurn is one earlier turn of the conversation since the last apply.
// Its actions are the Action objects this route returned, as the PWA holds
// them, so they are untrusted like the model's own output.
type historyTurn struct {
	Transcript string            `json:"transcript"`
	Actions    []json.RawMessage `json:"actions"`
}

// promptHistory turns each turn's actions into the compact form the model
// reads: tool, ids, days_ago, people. Only ids in sc and Chore bodies that pass
// chores.Validate survive, so a Task that closed between turns drops silently.
// A Chore's name is never echoed: the prompt has the stored titles.
func promptHistory(history []historyTurn, sc scene) []map[string]any {
	out := make([]map[string]any, len(history))
	for i, h := range history {
		as := []map[string]any{}
		for _, raw := range h.Actions {
			var a Action
			if json.Unmarshal(raw, &a) != nil {
				continue
			}
			if m := sc.compact(a); m != nil && len(as) < maxActions {
				as = append(as, m)
			}
		}
		out[i] = map[string]any{"transcript": h.Transcript, "actions": as}
	}
	return out
}

func (sc scene) compact(a Action) map[string]any {
	if len(a.Candidates) > 0 {
		var cs []map[string]any
		for _, c := range a.Candidates {
			c.Candidates = nil
			if m := sc.compact(c); m != nil {
				cs = append(cs, m)
			}
		}
		if cs == nil {
			return nil
		}
		return map[string]any{"candidates": cs}
	}
	choreOK := slices.ContainsFunc(sc.chores, func(c chores.Chore) bool { return c.ID == a.ChoreID })
	taskOK := slices.ContainsFunc(sc.tasks, func(t taskRef) bool { return t.id == a.TaskID })
	switch a.Kind {
	case kindRecord:
		on, err := time.Parse(time.DateOnly, a.On)
		days := int(sc.today - allocation.DateOf(on))
		if !choreOK || err != nil || days < 0 || days > maxDaysAgo {
			return nil
		}
		return map[string]any{"tool": toolRecord, "chore_id": a.ChoreID, "days_ago": days, "people": sc.knownPeople(a.People)}
	case "accept", "take":
		if taskOK {
			return map[string]any{"tool": toolCommitTask, "task_id": a.TaskID}
		}
	case "refuse":
		if taskOK {
			return map[string]any{"tool": toolRefuseTask, "task_id": a.TaskID}
		}
	case toolCreateChore, toolEditChore:
		if a.Request == nil || (a.Kind == toolEditChore && !choreOK) {
			return nil
		}
		b, _ := json.Marshal(a.Request.Body)
		var in chores.Input
		if json.Unmarshal(b, &in) != nil {
			return nil
		}
		if f, ok := validChore(in); ok {
			m := map[string]any{"tool": a.Kind, "chore": f}
			if a.Kind == toolEditChore {
				m["chore_id"] = a.ChoreID
			}
			return m
		}
	}
	return nil
}

// knownPeople keeps only the ids of the Home's own Residents.
func (sc scene) knownPeople(slots [][]string) [][]string {
	out := make([][]string, 0, len(slots))
	for _, s := range slots {
		keep := []string{}
		for _, id := range s {
			if slices.ContainsFunc(sc.residents, func(r resident) bool { return r.id == id }) {
				keep = append(keep, id)
			}
		}
		out = append(out, keep)
	}
	return out
}
