package voice_test

import (
	"context"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// record_completion: what a Resident says they did, on which day and with whom (#1095).

func rec(choreIDs []string, daysAgo int, people ...[]string) call {
	if people == nil {
		people = [][]string{}
	}
	return call{"record_completion", map[string]any{"chore_ids": choreIDs, "days_ago": daysAgo, "people": people}}
}

func chore(t *testing.T, c *apitest.Client, name string, people int) string {
	t.Helper()
	body := apitest.Chore(name, 7, 2, "normal", []string{})
	body["people"] = people
	return apitest.CreateChore(t, c, body)
}

// home3 is a Home of A, B and C on 4 March 2026 (UTC) with the ids of each.
func home3(t *testing.T) (app *apitest.App, a *apitest.Client, aID, bID, cID string) {
	t.Helper()
	app = apitest.Start(t, apitest.WithVoice())
	a = apitest.HomeWithResident(t, app, "a@example.com")
	b := apitest.ExtraResident(t, app, a, "b@example.com")
	c := apitest.ExtraResident(t, app, a, "c@example.com")
	return app, a, apitest.ResidentID(t, a), apitest.ResidentID(t, b), apitest.ResidentID(t, c)
}

// home2 is a Home of A and B with voice on, and no Day Plan.
func home2(t *testing.T) (app *apitest.App, a, b *apitest.Client) {
	t.Helper()
	app = apitest.Start(t, apitest.WithVoice())
	a = apitest.HomeWithResident(t, app, "a@example.com")
	return app, a, apitest.ExtraResident(t, app, a, "b@example.com")
}

func sorted(ids ...string) []string {
	slices.Sort(ids)
	return ids
}

func ids(v any) []string {
	var out []string
	for _, x := range v.([]any) {
		out = append(out, x.(string))
	}
	slices.Sort(out)
	return out
}

// slots reads an action's people as sorted ids per slot.
func slots(a map[string]any) [][]string {
	var out [][]string
	for _, s := range a["people"].([]any) {
		out = append(out, ids(s))
	}
	return out
}

func TestRecordCompletionShowsTheDateAndItsRequestIsAcceptedByTheRoute(t *testing.T) {
	app, me := setup(t)
	id := chore(t, me, "Dishes", 1)
	self := apitest.ResidentID(t, me)
	say(app, rec([]string{id}, 1, []string{self}))

	a := first(t, interpret(me, "yesterday I did the dishes"))
	req := a["request"].(map[string]any)
	if a["kind"] != "record" || a["choreId"] != id || a["choreName"] != "Dishes" || a["on"] != "2026-03-03" ||
		!reflect.DeepEqual(slots(a), [][]string{{self}}) || a["alreadyRecorded"] == true ||
		req["method"] != "POST" || req["path"] != "/home/chores/"+id+"/completions" {
		t.Fatalf("action = %v", a)
	}
	if p := me.Post(req["path"].(string), req["body"]); p.Status != http.StatusCreated {
		t.Fatalf("POST the proposed request = %d %s, want 201", p.Status, p.Raw)
	}
}

func TestDaysAgoIsBoundedZeroToTwentyNine(t *testing.T) {
	app, me := setup(t)
	id := chore(t, me, "Dishes", 1)
	self := apitest.ResidentID(t, me)
	for _, tc := range []struct {
		days int
		on   string // "" means dropped
	}{{0, "2026-03-04"}, {29, "2026-02-03"}, {30, ""}, {-1, ""}} {
		say(app, rec([]string{id}, tc.days, []string{self}))
		r := interpret(me, "I did the dishes")
		if tc.on == "" {
			if r.Body["status"] != "nothing_understood" {
				t.Errorf("days_ago %d = %s, want it dropped", tc.days, r.Raw)
			}
			continue
		}
		if got := first(t, r)["on"]; got != tc.on {
			t.Errorf("days_ago %d on = %v, want %s", tc.days, got, tc.on)
		}
	}
}

func TestDaysAgoCountsFromTheHomesLocalDay(t *testing.T) {
	app := apitest.Start(t, apitest.WithVoice())
	me := app.SignInAs("a@example.com")
	if r := me.Post("/home", apitest.HomeBody("America/Sao_Paulo", "07:00")); r.Status != http.StatusCreated {
		t.Fatalf("POST /home = %d %s", r.Status, r.Raw)
	}
	id := chore(t, me, "Dishes", 1)
	self := apitest.ResidentID(t, me)
	app.Clock.Set(apitest.StartTime.Add(16 * 60 * 60 * 1e9)) // 01:00 UTC on the 5th, 22:00 on the 4th in Sao Paulo
	say(app, rec([]string{id}, 0, []string{self}))
	if got := first(t, interpret(me, "I did the dishes"))["on"]; got != "2026-03-04" {
		t.Fatalf("on = %v, want the Home's local day 2026-03-04", got)
	}
}

func TestSlotsResolveOrBecomePicksFromTheHomesOwnResidents(t *testing.T) {
	app, a, aID, bID, cID := home3(t)
	other := apitest.HomeWithResident(t, app, "x@example.com")
	foreign := apitest.ResidentID(t, other)
	id := chore(t, a, "Dishes", 1)
	all := []string{aID, bID, cID}
	slices.Sort(all)

	for name, tc := range map[string]struct {
		people   [][]string
		want     [][]string
		resolved bool
	}{
		"speaker by id":      {[][]string{{aID}}, [][]string{{aID}}, true},
		"nobody matched":     {[][]string{{}}, [][]string{all}, false},
		"two matched":        {[][]string{{bID, cID}}, [][]string{sorted(bID, cID)}, false},
		"another Home's id":  {[][]string{{foreign}}, [][]string{all}, false},
		"foreign beside own": {[][]string{{foreign, bID}}, [][]string{{bID}}, true},
	} {
		t.Run(name, func(t *testing.T) {
			say(app, rec([]string{id}, 0, tc.people...))
			act := first(t, interpret(a, "x"))
			if got := slots(act); !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("people = %v, want %v", got, tc.want)
			}
			if _, has := act["request"]; has != tc.resolved {
				t.Fatalf("request present = %v, want %v: %v", has, tc.resolved, act)
			}
		})
	}
}

func TestAResolvedSlotIsNotACandidateOfAnEmptyOne(t *testing.T) {
	app, a, aID, bID, cID := home3(t)
	id := chore(t, a, "Dishes", 1)
	say(app, rec([]string{id}, 0, []string{aID}, []string{}))
	act := first(t, interpret(a, "x"))
	if got, want := slots(act), [][]string{{aID}, sorted(bID, cID)}; !reflect.DeepEqual(got, want) {
		t.Fatalf("people = %v, want %v", got, want)
	}
	// Naming the same Resident twice is one slot.
	say(app, rec([]string{id}, 0, []string{aID}, []string{aID}))
	if got := slots(first(t, interpret(a, "x"))); !reflect.DeepEqual(got, [][]string{{aID}}) {
		t.Fatalf("repeated id = %v, want one slot", got)
	}
}

func TestAnEmptySlotWithOneCandidateLeftStaysAPick(t *testing.T) {
	app, a, _ := home2(t)
	aID := apitest.ResidentID(t, a)
	id := chore(t, a, "Dishes", 1)
	say(app, rec([]string{id}, 0, []string{aID}, []string{}))
	act := first(t, interpret(a, "x"))
	if _, has := act["request"]; has {
		t.Fatalf("request present for an unresolved slot: %v", act)
	}
	if got := slots(act); len(got) != 2 || len(got[1]) != 0 {
		t.Fatalf("people = %v, want the second slot empty", got)
	}
}

func TestATwoPersonChoreWithOnePersonGetsItsPartnerOrAPick(t *testing.T) {
	// A Home of two: the other Resident is filled in.
	app, a, b := home2(t)
	aID, bID := apitest.ResidentID(t, a), apitest.ResidentID(t, b)
	id := chore(t, a, "Carry", 2)
	say(app, rec([]string{id}, 0, []string{aID}))
	act := first(t, interpret(a, "x"))
	if got := slots(act); !reflect.DeepEqual(got, [][]string{{aID}, {bID}}) {
		t.Fatalf("home of two people = %v", got)
	}
	req := act["request"].(map[string]any)
	if p := a.Post(req["path"].(string), req["body"]); p.Status != http.StatusCreated {
		t.Fatalf("POST = %d %s, want 201", p.Status, p.Raw)
	}

	// A Home of three: a pick.
	app3, a3, aID3, bID3, cID3 := home3(t)
	id3 := chore(t, a3, "Carry", 2)
	say(app3, rec([]string{id3}, 0, []string{aID3}))
	act = first(t, interpret(a3, "x"))
	if _, has := act["request"]; has {
		t.Fatalf("home of three has a request: %v", act)
	}
	if got := slots(act); len(got) != 2 || !reflect.DeepEqual(got[0], []string{aID3}) || !reflect.DeepEqual(got[1], sorted(bID3, cID3)) {
		t.Fatalf("home of three people = %v, want the speaker and a pick of the others", got)
	}
}

func TestSeveralChoresAreCandidatesEachWithItsOwnPartnerFill(t *testing.T) {
	app, a, b := home2(t)
	aID, bID := apitest.ResidentID(t, a), apitest.ResidentID(t, b)
	one, two := chore(t, a, "Dishes", 1), chore(t, a, "Carry", 2)
	say(app, rec([]string{one, "not-an-id", two, one}, 0, []string{aID}))
	cs := first(t, interpret(a, "x"))["candidates"].([]any)
	if len(cs) != 2 {
		t.Fatalf("candidates = %v, want 2", cs)
	}
	if c := cs[0].(map[string]any); c["choreId"] != one || !reflect.DeepEqual(slots(c), [][]string{{aID}}) {
		t.Fatalf("candidate 0 = %v", c)
	}
	if c := cs[1].(map[string]any); c["choreId"] != two || !reflect.DeepEqual(slots(c), [][]string{{aID}, {bID}}) {
		t.Fatalf("candidate 1 = %v", c)
	}
}

func TestAnUnknownChoreIsDropped(t *testing.T) {
	app, me := setup(t)
	say(app, rec([]string{"00000000-0000-0000-0000-000000000000"}, 0, []string{apitest.ResidentID(t, me)}))
	if r := interpret(me, "x"); r.Body["status"] != "nothing_understood" {
		t.Fatalf("answer = %s", r.Raw)
	}
}

func TestATaskHeldByAnotherResidentIsReturnedAsHeldBy(t *testing.T) {
	app, a, b, taskIDs := planned(t)
	aID, bID := apitest.ResidentID(t, a), apitest.ResidentID(t, b)
	choreOf := func(c *apitest.Client, key, task string) string {
		for _, tk := range apitest.TaskList(t, apitest.DayPlan(t, c).Body[key]) {
			if tk["id"] == task {
				return tk["choreId"].(string)
			}
		}
		t.Fatalf("task %s not in %s", task, key)
		return ""
	}
	theirs, mine := choreOf(b, "mine", taskIDs["Other"]), choreOf(a, "mine", taskIDs["One"])

	say(app, rec([]string{theirs}, 0, []string{aID}))
	act := first(t, interpret(a, "x"))
	if !reflect.DeepEqual(ids(act["heldBy"]), []string{bID}) || act["request"] == nil {
		t.Fatalf("action = %v, want heldBy B and still a request", act)
	}
	say(app, rec([]string{mine}, 0, []string{aID}))
	if act := first(t, interpret(a, "x")); act["heldBy"] != nil {
		t.Fatalf("own Task = %v, want no heldBy", act)
	}
}

func TestAnAlreadyRecordedChoreAndDayHasNoRequest(t *testing.T) {
	app, me := setup(t)
	id := chore(t, me, "Dishes", 1)
	self := apitest.ResidentID(t, me)
	if p := me.Post("/home/chores/"+id+"/completions", map[string]any{"on": "2026-03-03", "residentIds": []string{self}}); p.Status != http.StatusCreated {
		t.Fatalf("setup record = %d %s", p.Status, p.Raw)
	}
	say(app, rec([]string{id}, 1, []string{self}))
	act := first(t, interpret(me, "yesterday I did the dishes"))
	if act["alreadyRecorded"] != true || act["request"] != nil {
		t.Fatalf("action = %v, want alreadyRecorded and no request", act)
	}
	say(app, rec([]string{id}, 2, []string{self}))
	if act := first(t, interpret(me, "the day before")); act["alreadyRecorded"] == true || act["request"] == nil {
		t.Fatalf("another day = %v, want a request", act)
	}
}

func TestRecordCompletionWorksBeforeTheDayPlanExists(t *testing.T) {
	app, me := setup(t) // setup never runs the allocation
	id := chore(t, me, "Dishes", 1)
	say(app, rec([]string{id}, 0, []string{apitest.ResidentID(t, me)}))
	if first(t, interpret(me, "x"))["request"] == nil {
		t.Fatal("no request without a Day Plan")
	}
}

func TestChoreCandidatesCarryTheirLastCompletion(t *testing.T) {
	app, me := setup(t)
	done, never := chore(t, me, "Dishes", 1), chore(t, me, "Laundry", 1)
	self := apitest.ResidentID(t, me)
	for _, on := range []string{"2026-03-01", "2026-03-03"} { // 3 days ago, then 1 day ago
		if p := me.Post("/home/chores/"+done+"/completions", map[string]any{"on": on, "residentIds": []string{self}}); p.Status != http.StatusCreated {
			t.Fatalf("setup record = %d %s", p.Status, p.Raw)
		}
	}
	app.Clock.Set(apitest.StartTime.Add(40 * 24 * time.Hour)) // far beyond the 30-day read of recordedSince
	say(app, rec([]string{done, never}, 0, []string{self}))
	// lastDone is the Chore's, not the candidate's day: both candidates share the day asked for.
	for _, tool := range []string{"record", "edit_chore"} {
		if tool == "edit_chore" {
			say(app, edit(map[string]any{"chore_ids": []string{done, never}, "baseEffort": 1}))
		}
		cs := first(t, interpret(me, "x"))["candidates"].([]any)
		if len(cs) != 2 {
			t.Fatalf("%s candidates = %v", tool, cs)
		}
		a, b := cs[0].(map[string]any), cs[1].(map[string]any)
		if a["choreId"] != done || a["lastDone"] != "2026-03-03" {
			t.Errorf("%s done candidate = %v, want lastDone 2026-03-03", tool, a)
		}
		if _, has := b["lastDone"]; b["choreId"] != never || has {
			t.Errorf("%s never-done candidate = %v, want no lastDone", tool, b)
		}
	}
}

// A day the app cannot record is never written on another one (#1455): whatever
// days_ago the model sends, a time the Resident put in months or years drops it.
func TestADayNamedInMonthsOrYearsIsNeverRecordedOnAnotherDay(t *testing.T) {
	app, me := setup(t)
	id := chore(t, me, "Dishes", 1)
	self := apitest.ResidentID(t, me)
	app.Clock.Set(time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)) // days_ago reaches back to 24 November
	for _, tc := range []struct {
		said    string
		days    int
		dropped bool
	}{
		{"Lavei a louça há dois meses", 29, true},
		{"Lavei a louça em setembro", 29, true},
		{"Lavei a louça em setembro", 0, true},
		{"Faz 3 meses que lavei a louça", 29, true},
		{"Há um mês lavei a louça", 29, true},
		{"Lavei a louça dois meses atrás", 29, true},
		{"Lavei a louça no mês passado", 29, true},
		{"Lavei a louça no ano passado", 29, true},
		{"Lavei a louça dia 3 de março", 29, true},
		{"I did the dishes two months ago", 29, true},
		{"I did the dishes a year ago", 29, true},
		{"I did the dishes last year", 29, true},
		{"I did the dishes last September", 29, true},
		{"Last month I did the dishes", 29, true},
		{"I did the dishes in September", 29, true},
		{"I did the dishes on March 3rd", 29, true},
		{"Lavei a louça há mais de um mês", 29, true},
		{"Faz quase dois meses que lavei a louça", 29, true},
		{"Lavei a louça há cerca de 2 meses", 29, true},
		{"Lavei a louça há 29 dias", 29, false},
		{"Lavei a louça há 2 dias neste mês", 2, false},
		{"Lavei a louça dia 24 de novembro", 29, false},
		{"Lavei a louça dia 3 de novembro", 29, true},
		{"Lavei a louça em novembro", 29, true},
		{"I did the dishes in November", 29, true},
		{"Lavei a louça dia 1º de novembro", 29, true},
		{"Lavei a louça dia primeiro de novembro", 29, true},
		{"Lavei a louça dia primeiro de dezembro", 22, false},
		{"I did the dishes on November 3rd", 29, true},
		{"I did the dishes on the 3rd of November", 29, true},
		{"I did the dishes on November 28th", 25, false},
		{"I did the dishes on the 28th of November", 25, false},
		{"Lavei a louça dia 28 do mês passado", 25, false},
		{"Lavei a louça dia 28 do mês passado e a pia dia 2 do mês passado", 29, true},
		{"I did the dishes on the 28th of last month", 25, false},
		{"Lavei a louça dia 2 do mês passado", 29, true},
		{"I did the dishes on the 2nd of last month", 29, true},
		{"I did the dishes in December", 3, false},
		{"Troquei o filtro do mês", 0, false},
		{"Fiz a limpeza do ano", 0, false},
		{"I may have done the dishes", 1, false},
	} {
		resetCalls(t, app) // the table is longer than the daily limit
		say(app, rec([]string{id}, tc.days, []string{self}))
		r := interpretWith(me, tc.said)
		if got := r.Body["status"] == "nothing_understood"; got != tc.dropped {
			t.Errorf("%q with days_ago %d = %s, want dropped %v", tc.said, tc.days, r.Raw, tc.dropped)
		}
	}
}

// days_ago null is the model saying the day is vague or out of range.
func TestANullDaysAgoIsNotUnderstoodBesideTheRest(t *testing.T) {
	app, me := setup(t)
	id := chore(t, me, "Dishes", 1)
	vague := call{"record_completion", map[string]any{"chore_ids": []string{id}, "days_ago": nil, "people": [][]string{}}}
	say(app, vague)
	if r := interpret(me, "I did the dishes a while back"); r.Body["status"] != "nothing_understood" {
		t.Fatalf("alone = %s", r.Raw)
	}
	say(app, vague, create(trash()))
	if r := interpret(me, "I did the dishes a while back, add trash"); r.Body["status"] != "partial" || len(actions(t, r)) != 1 {
		t.Fatalf("beside another = %s", r.Raw)
	}
}

func resetCalls(t *testing.T, app *apitest.App) {
	t.Helper()
	if _, err := app.DB.Exec(context.Background(), `DELETE FROM voice_calls`); err != nil {
		t.Fatal(err)
	}
}

// Near the turn of a month or a year, "last month" and "last year" are still in reach.
func TestADayOfLastMonthOrYearIsRecordedWhileInReach(t *testing.T) {
	app, me := setup(t)
	id := chore(t, me, "Dishes", 1)
	self := apitest.ResidentID(t, me)
	january, march := time.Date(2027, 1, 3, 12, 0, 0, 0, time.UTC), time.Date(2027, 3, 1, 12, 0, 0, 0, time.UTC)
	for _, tc := range []struct {
		said  string
		today time.Time
		want  string
	}{
		{"Lavei a louça dia 30 de dezembro do ano passado", january, "ok"},
		{"I did the dishes on December 30 of last year", january, "ok"},
		{"Lavei a louça em novembro do ano passado", january, "nothing_understood"},
		{"Lavei a louça no ano passado", january, "nothing_understood"},
		{"Lavei a louça dia 28 do mês passado", march, "ok"}, // 29 days back is still January
		{"Lavei a louça dia 31 do mês passado", march, "nothing_understood"},
	} {
		app.Clock.Set(tc.today)
		say(app, rec([]string{id}, 1, []string{self}))
		if r := interpretWith(me, tc.said); r.Body["status"] != tc.want {
			t.Errorf("%q on %s = %s, want %s", tc.said, tc.today.Format(time.DateOnly), r.Raw, tc.want)
		}
	}
}
