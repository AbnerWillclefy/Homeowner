package voice_test

import (
	"encoding/json"
	"errors"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// The history of a conversation: earlier turns and the actions pending (#1095).

func turn(transcript string, actions ...any) map[string]any {
	if actions == nil {
		actions = []any{}
	}
	return map[string]any{"transcript": transcript, "actions": actions}
}

func interpretWith(c *apitest.Client, transcript string, history ...any) apitest.Response {
	return c.Post("/home/voice/interpret", map[string]any{"transcript": transcript, "locale": "en-US", "history": history})
}

// promptHistory is the history key of the last prompt.
func promptHistory(t *testing.T, app *apitest.App) []map[string]any {
	t.Helper()
	var msg struct{ History []map[string]any }
	if err := json.Unmarshal([]byte(app.Voice.LastRequest().User), &msg); err != nil {
		t.Fatal(err)
	}
	return msg.History
}

func TestBadHistoryIsRefusedBeforeAnyCallOrReservation(t *testing.T) {
	app, me := setup(t)
	say(app, create(trash()))
	five := []any{turn("a"), turn("b"), turn("c"), turn("d"), turn("e")}
	for name, h := range map[string][]any{
		"5 turns":       five,
		"501 runes":     {turn(strings.Repeat("é", 501))},
		"empty turn":    {turn("  ")},
		"control char":  {turn("a\u0007b")},
		"second is bad": {turn("ok"), turn("")},
	} {
		if r := interpretWith(me, "hello", h...); r.Status != http.StatusBadRequest || r.Body["error"] != "invalid_history" {
			t.Errorf("%s = %d %s, want 400 invalid_history", name, r.Status, r.Raw)
		}
	}
	big := interpretWith(me, "hello", turn(strings.Repeat("x", 400)), turn("pad", map[string]any{"kind": strings.Repeat("y", 17<<10)}))
	if big.Status != http.StatusRequestEntityTooLarge {
		t.Errorf("17 KB body = %d, want 413", big.Status)
	}
	if app.Voice.Calls() != 0 || voiceCalls(t, app) != 0 {
		t.Fatalf("calls = %d, voice_calls = %d, want none", app.Voice.Calls(), voiceCalls(t, app))
	}
	if r := interpretWith(me, "hello", turn("a"), turn("b"), turn("c"), turn("d")); r.Status != http.StatusOK {
		t.Errorf("4 turns = %d %s, want 200", r.Status, r.Raw)
	}
}

func TestHistoryReachesThePromptInCompactFormAndANameIsNeverEchoed(t *testing.T) {
	app, me := setup(t)
	id := chore(t, me, "Dishes", 1)
	self := apitest.ResidentID(t, me)
	say(app, rec([]string{id}, 1, []string{self}))
	pending := first(t, interpret(me, "yesterday I did the dishes"))
	pending["choreName"] = "MODELTEXT"

	say(app)
	interpretWith(me, "no, the day before", turn("yesterday I did the dishes", pending))
	h := promptHistory(t, app)
	if len(h) != 1 || h[0]["transcript"] != "yesterday I did the dishes" {
		t.Fatalf("history = %v", h)
	}
	as := h[0]["actions"].([]any)
	if len(as) != 1 {
		t.Fatalf("actions = %v", as)
	}
	want := map[string]any{"tool": "record_completion", "chore_id": id, "days_ago": float64(1), "people": []any{[]any{self}}}
	if b, _ := json.Marshal(as[0]); string(b) != mustJSON(want) {
		t.Fatalf("action = %s, want %s", b, mustJSON(want))
	}
	if strings.Contains(app.Voice.LastRequest().User, "MODELTEXT") {
		t.Fatal("a chore name from the client reached the prompt")
	}
}

func mustJSON(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}

func TestHistoryActionsOutsideTheSetSentAreDropped(t *testing.T) {
	app, a, _, taskIDs := planned(t)
	self := apitest.ResidentID(t, a)
	other := apitest.HomeWithResident(t, app, "c@example.com")
	foreign := chore(t, other, "Secret", 1)
	own := chore(t, a, "Dishes", 1)
	const gone = "00000000-0000-0000-0000-000000000000"
	req := map[string]any{"method": "POST", "path": "/x", "body": nil}

	say(app)
	interpretWith(a, "ok", turn("earlier",
		map[string]any{"kind": "accept", "taskId": taskIDs["One"], "request": req},
		map[string]any{"kind": "accept", "taskId": gone, "request": req},
		map[string]any{"kind": "complete", "taskId": taskIDs["One"]},
		map[string]any{"kind": "record", "choreId": foreign, "on": "2026-03-02", "people": [][]string{{self}}},
		map[string]any{"kind": "record", "choreId": own, "on": "2026-01-01", "people": [][]string{{self}}},
		map[string]any{"kind": "record", "choreId": own, "on": "2026-03-02", "people": [][]string{{self, foreign, gone}}},
		map[string]any{"kind": "create_chore", "request": map[string]any{"body": map[string]any{"name": "x", "baseEffort": 9}}},
		map[string]any{"kind": "edit_chore", "choreId": foreign, "request": map[string]any{"body": trash()}},
		map[string]any{"kind": "surprise"}))
	as := promptHistory(t, app)[0]["actions"].([]any)
	if len(as) != 2 {
		t.Fatalf("actions = %v, want the valid accept and the record with its known ids", as)
	}
	if as[0].(map[string]any)["task_id"] != taskIDs["One"] || as[0].(map[string]any)["tool"] != "commit_task" {
		t.Errorf("accept = %v", as[0])
	}
	if got := mustJSON(as[1].(map[string]any)["people"]); got != mustJSON([][]string{{self}}) {
		t.Errorf("people = %s, want only the Home's Resident", got)
	}
	user := app.Voice.LastRequest().User
	if strings.Contains(user, foreign) || strings.Contains(user, gone) || strings.Contains(user, "Secret") {
		t.Errorf("the prompt carries an id or name from outside the set: %s", user)
	}
}

func TestAValidCreateInHistoryReachesThePromptAsItsChoreBody(t *testing.T) {
	app, me := setup(t)
	say(app, create(trash()))
	pending := first(t, interpret(me, "create trash"))
	say(app)
	interpretWith(me, "every 5 days", turn("create trash", pending))
	as := promptHistory(t, app)[0]["actions"].([]any)
	if len(as) != 1 || as[0].(map[string]any)["tool"] != "create_chore" || as[0].(map[string]any)["chore"].(map[string]any)["name"] != "Take out the trash" {
		t.Fatalf("history actions = %v", as)
	}
}

func TestACorrectionReplacesThePendingList(t *testing.T) {
	app, me := setup(t)
	id := chore(t, me, "Dishes", 1)
	self := apitest.ResidentID(t, me)
	say(app, rec([]string{id}, 1, []string{self}), create(trash()))
	pending := actions(t, interpret(me, "yesterday dishes and make a trash chore"))

	say(app, rec([]string{id}, 2, []string{self}))
	r := interpretWith(me, "the day before, no trash", turn("yesterday dishes and make a trash chore", pending...))
	as := actions(t, r)
	if len(as) != 1 || as[0].(map[string]any)["on"] != "2026-03-02" {
		t.Fatalf("answer = %s, want only the corrected record: the earlier actions do not come back", r.Raw)
	}
	if r.Body["remaining"] != float64(18) {
		t.Fatalf("remaining = %v, a correction counts as a command", r.Body["remaining"])
	}
}

func TestHistoryTranscriptsAreNeverLogged(t *testing.T) {
	app, me := setup(t)
	const secret = "quokka-history-secret"
	say(app, create(trash()))
	interpretWith(me, "hello", turn(secret))
	interpretWith(me, "hello", turn(secret+"\u0007"))
	app.Voice.Fail(errors.New("down"))
	interpretWith(me, "hello", turn(secret))
	if app.Logs.Contains(secret) {
		t.Fatalf("a history transcript is in the logs: %s", app.Logs.String())
	}
}

// The words of this turn date only what it adds or changes: a record the model
// repeats from the pending list keeps its day, and the Resident confirms (#1455).
func TestAnOldDayDropsNewAndRedatedRecordsButNotRepeatedOnes(t *testing.T) {
	app, a, b := home2(t)
	aID, bID := apitest.ResidentID(t, a), apitest.ResidentID(t, b)
	dishes, car := chore(t, a, "Dishes", 1), chore(t, a, "Car", 1)
	say(app, rec([]string{dishes}, 1, []string{aID}))
	pending := actions(t, interpret(a, "I did the dishes yesterday"))
	earlier := turn("I did the dishes yesterday", pending...)

	// Said of the car: the dishes stay as they were.
	say(app, rec([]string{dishes}, 1, []string{aID}), rec([]string{car}, 29, []string{aID}))
	r := interpretWith(a, "and I washed the car last month", earlier)
	if as := actions(t, r); r.Body["status"] != "partial" || len(as) != 1 ||
		as[0].(map[string]any)["choreId"] != dishes || as[0].(map[string]any)["on"] != "2026-03-03" {
		t.Errorf("added = %s, want only the pending dishes, partial", r.Raw)
	}
	// The model ignores a correction and repeats the old day: it waits for Confirm.
	say(app, rec([]string{dishes}, 1, []string{aID}))
	if r := interpretWith(a, "actually it was two months ago", earlier); r.Body["status"] != "partial" {
		t.Errorf("unchanged = %s, want partial", r.Raw)
	}
	for name, c := range map[string]call{
		"another day":    rec([]string{dishes}, 29, []string{aID}),
		"another person": rec([]string{dishes}, 1, []string{bID}),
		"another chore":  rec([]string{car}, 1, []string{aID}),
	} {
		say(app, c)
		if r := interpretWith(a, "actually it was two months ago", earlier); r.Body["status"] != "nothing_understood" {
			t.Errorf("%s = %s, want dropped", name, r.Raw)
		}
	}
	// Only the last turn is pending.
	say(app, rec([]string{dishes}, 1, []string{aID}))
	if r := interpretWith(a, "two months ago", earlier, turn("no")); r.Body["status"] != "nothing_understood" {
		t.Errorf("older turn = %s, want dropped", r.Raw)
	}
}

// The model may list the two people of a pending record in the other order.
func TestARepeatedRecordIsTheSameInAnyOrderOfPeople(t *testing.T) {
	app, a, b := home2(t)
	aID, bID := apitest.ResidentID(t, a), apitest.ResidentID(t, b)
	carry := chore(t, a, "Carry", 2)
	say(app, rec([]string{carry}, 1, []string{aID}, []string{bID}))
	pending := actions(t, interpret(a, "we carried it yesterday"))
	say(app, rec([]string{carry}, 1, []string{bID}, []string{aID}))
	if r := interpretWith(a, "and the rest last month", turn("x", pending...)); len(actions(t, r)) != 1 {
		t.Fatalf("answer = %s, want the record kept", r.Raw)
	}
}

// A pick has no Chore of its own, so it repeats a pending one only when the
// candidates are the same (#1455).
func TestAnOldDayKeepsOnlyThePickThatWasPending(t *testing.T) {
	app, a, _ := home2(t)
	aID := apitest.ResidentID(t, a)
	dishes, pans := chore(t, a, "Dishes", 1), chore(t, a, "Pans", 1)
	wash, fold := chore(t, a, "Wash clothes", 1), chore(t, a, "Fold clothes", 1)
	say(app, rec([]string{dishes, pans}, 1, []string{aID}))
	earlier := turn("I washed up yesterday", actions(t, interpret(a, "I washed up yesterday"))...)

	for name, c := range map[string]struct {
		say  call
		want string
	}{
		"the same pick":            {rec([]string{pans, dishes}, 1, []string{aID}), "partial"},
		"other chores":             {rec([]string{wash, fold}, 1, []string{aID}), "nothing_understood"},
		"the same pick, other day": {rec([]string{dishes, pans}, 29, []string{aID}), "nothing_understood"},
	} {
		say(app, c.say)
		if r := interpretWith(a, "and the clothes two months ago", earlier); r.Body["status"] != c.want {
			t.Errorf("%s = %s, want %s", name, r.Raw, c.want)
		}
	}
}

// "No, it was yesterday" after two actions means both, even when the model
// answers with one call naming the two chores (#1456).
func TestOneCallCorrectingTwoPendingRecordsKeepsBoth(t *testing.T) {
	app, a, b := home2(t)
	aID, bID := apitest.ResidentID(t, a), apitest.ResidentID(t, b)
	dishes, trashID := chore(t, a, "Dishes", 1), chore(t, a, "Trash", 1)

	say(app, rec([]string{dishes}, 0, []string{aID}), rec([]string{trashID}, 0, []string{aID}))
	pending := actions(t, interpret(a, "I did the dishes and took out the trash"))
	say(app, rec([]string{dishes, trashID}, 1, []string{aID}))
	r := interpretWith(a, "actually it was yesterday", turn("I did the dishes and took out the trash", pending...))

	as := actions(t, r)
	if r.Body["status"] != "ok" || len(as) != 2 {
		t.Fatalf("answer = %s, want both records", r.Raw)
	}
	for i, id := range []string{dishes, trashID} {
		act := as[i].(map[string]any)
		if act["choreId"] != id || act["on"] != "2026-03-03" || act["request"] == nil || !reflect.DeepEqual(slots(act), [][]string{{aID}}) {
			t.Errorf("action %d = %v, want %s yesterday by the speaker", i, act, id)
		}
	}

	// Each had its own person: a merged call naming everyone leaves them their own.
	say(app, rec([]string{dishes}, 0, []string{bID}), rec([]string{trashID}, 0, []string{aID}))
	pending = actions(t, interpret(a, "x"))
	say(app, rec([]string{dishes, trashID}, 1, []string{bID}, []string{aID}))
	as = actions(t, interpretWith(a, "actually it was yesterday", turn("x", pending...)))
	if got := [][][]string{slots(as[0].(map[string]any)), slots(as[1].(map[string]any))}; !reflect.DeepEqual(got, [][][]string{{{bID}}, {{aID}}}) {
		t.Errorf("people = %v, want each record's own", got)
	}
	// A merged call naming someone else corrects the person of both.
	say(app, rec([]string{dishes, trashID}, 0, []string{bID}))
	as = actions(t, interpretWith(a, "both were b", turn("x", pending...)))
	if len(as) != 2 || !reflect.DeepEqual(slots(as[0].(map[string]any)), [][]string{{bID}}) || !reflect.DeepEqual(slots(as[1].(map[string]any)), [][]string{{bID}}) {
		t.Errorf("answer = %v, want both by B", as)
	}
}

func TestSeveralChoresStayAPickUnlessEveryOneWasPendingOnItsOwn(t *testing.T) {
	app, me := setup(t)
	self := apitest.ResidentID(t, me)
	dishes, trashID := chore(t, me, "Dishes", 1), chore(t, me, "Trash", 1)
	one := func(id string) any {
		return map[string]any{"kind": "record", "choreId": id, "on": "2026-03-04", "people": [][]string{{self}}}
	}
	pick := map[string]any{"kind": "record", "candidates": []any{one(dishes), one(trashID)}}
	for name, history := range map[string][]any{
		"no history":               {},
		"only one was pending":     {turn("x", one(dishes))},
		"they were already a pick": {turn("x", pick)},
		"pending in an older turn": {turn("x", one(dishes), one(trashID)), turn("y")},
		"one was an edit":          {turn("x", one(dishes), map[string]any{"kind": "edit_chore", "choreId": trashID})},
	} {
		say(app, rec([]string{dishes, trashID}, 1, []string{self}))
		as := actions(t, interpretWith(me, "yesterday", history...))
		if len(as) != 1 || as[0].(map[string]any)["candidates"] == nil {
			t.Errorf("%s: actions = %v, want one pick", name, as)
		}
	}
}

func TestSplitRecordsStillStopAtFiveActions(t *testing.T) {
	app, me := setup(t)
	self := apitest.ResidentID(t, me)
	var chores []string
	var pending []any
	for _, name := range []string{"A", "B", "C", "D", "E"} {
		id := chore(t, me, name, 1)
		chores = append(chores, id)
		pending = append(pending, map[string]any{"kind": "record", "choreId": id, "on": "2026-03-04", "people": [][]string{{self}}})
	}
	say(app, rec(chores, 1, []string{self}), create(trash()))
	if r := interpretWith(me, "yesterday, and add trash", turn("x", pending...)); r.Body["status"] != "too_many" || len(actions(t, r)) != 0 {
		t.Fatalf("six actions = %s, want too_many", r.Raw)
	}
}
