package voice_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// planned is TwoResidents with voice on: A holds One and Two (proposed), B holds
// Three and Four, and Five is in the pool. Carry is a two-person Task in the pool.
func planned(t *testing.T) (app *apitest.App, a, b *apitest.Client, ids map[string]string) {
	t.Helper()
	app = apitest.Start(t, apitest.WithVoice())
	a = apitest.HomeWithResident(t, app, "a@example.com")
	b = apitest.ExtraResident(t, app, a, "b@example.com")
	apitest.SetBaseline(t, a, map[string]any{"monday": 4})
	apitest.SetBaseline(t, b, map[string]any{"monday": 4})
	app.Clock.Set(apitest.MondayAt(6))
	for _, n := range []string{"One", "Two", "Three", "Four", "Five"} {
		apitest.CreateChore(t, a, apitest.Chore(n, 7, 2, "normal", []string{}))
	}
	apitest.CreateChore(t, a, apitest.TwoPersonChore("Carry", 5))
	app.Clock.Set(apitest.MondayAt(7))
	app.RunAllocation(t)

	// The Allocator picks who gets which Chore, so name the Tasks by role.
	idsOf := func(c *apitest.Client, key string) (out []string) {
		for _, tk := range apitest.TaskList(t, apitest.DayPlan(t, c).Body[key]) {
			if key == "pool" && tk["people"] == float64(2) {
				out = append(out, "carry:"+tk["id"].(string))
			} else {
				out = append(out, tk["id"].(string))
			}
		}
		return out
	}
	mine, theirs, pool := idsOf(a, "mine"), idsOf(b, "mine"), idsOf(a, "pool")
	if len(mine) != 2 || len(theirs) != 2 || len(pool) != 2 {
		t.Fatalf("setup: mine %v theirs %v pool %v", mine, theirs, pool)
	}
	ids = map[string]string{"One": mine[0], "Two": mine[1], "Other": theirs[0]}
	for _, p := range pool {
		if id, ok := strings.CutPrefix(p, "carry:"); ok {
			ids["Carry"] = id
		} else {
			ids["Five"] = id
		}
	}
	if ids["Carry"] == "" || ids["Five"] == "" {
		t.Fatalf("setup: pool %v lacks the two-person and the one-person Task", pool)
	}
	return app, a, b, ids
}

func taskTool(name string, ids ...string) call {
	return call{name, map[string]any{"task_ids": ids}}
}

// first returns the one action of an interpret answer.
func first(t *testing.T, r apitest.Response) map[string]any {
	t.Helper()
	as := actions(t, r)
	if len(as) != 1 {
		t.Fatalf("actions = %s, want one", r.Raw)
	}
	return as[0].(map[string]any)
}

func TestTaskToolsByRelationMatrix(t *testing.T) {
	app, a, _, ids := planned(t)
	byTask := map[string]string{ // relation -> id
		"proposed": ids["One"],
		"pool":     ids["Five"],
		"pool2":    ids["Carry"],
		"other":    ids["Other"],
	}
	// "" means dropped.
	want := map[string]map[string]string{
		"proposed": {"commit_task": "", "refuse_task": "refuse"},
		"pool":     {"commit_task": "take", "refuse_task": ""},
		"pool2":    {"commit_task": "", "refuse_task": ""},
		"other":    {"commit_task": "", "refuse_task": ""},
	}
	for rel, tools := range want {
		for tool, verb := range tools {
			t.Run(rel+"/"+tool, func(t *testing.T) {
				say(app, taskTool(tool, byTask[rel]))
				r := interpret(a, "do it")
				if verb == "" {
					if r.Body["status"] != "nothing_understood" || len(actions(t, r)) != 0 {
						t.Fatalf("answer = %s, want the action dropped", r.Raw)
					}
					return
				}
				act := first(t, r)
				req := act["request"].(map[string]any)
				if act["kind"] != verb || act["taskId"] != byTask[rel] || act["choreName"] == "" || act["choreId"] == "" ||
					req["method"] != "POST" || req["path"] != "/home/tasks/"+byTask[rel]+"/"+verb || req["body"] != nil {
					t.Fatalf("action = %v, want %s", act, verb)
				}
			})
		}
	}
}

func TestEveryProposedTaskRequestIsAcceptedByItsEndpoint(t *testing.T) {
	app, a, _, ids := planned(t)
	for _, c := range []struct{ tool, task string }{
		{"refuse_task", ids["One"]}, {"refuse_task", ids["Two"]}, {"commit_task", ids["Five"]},
	} {
		say(app, taskTool(c.tool, c.task))
		req := first(t, interpret(a, "go"))["request"].(map[string]any)
		if p := a.Post(req["path"].(string), req["body"]); p.Status != http.StatusOK {
			t.Fatalf("POST %v = %d %s, want 200", req["path"], p.Status, p.Raw)
		}
	}
}

func TestTwoMatchingTasksAreCandidatesEachWithItsOwnKind(t *testing.T) {
	app, a, _, ids := planned(t)
	say(app, taskTool("refuse_task", ids["One"], ids["Two"], ids["One"]))
	cs := first(t, interpret(a, "I will not do them"))["candidates"].([]any)
	if len(cs) != 2 {
		t.Fatalf("candidates = %v, want 2", cs)
	}
	if c := cs[0].(map[string]any); c["kind"] != "refuse" || c["taskId"] != ids["One"] {
		t.Fatalf("candidate 0 = %v", c)
	}
	if c := cs[1].(map[string]any); c["kind"] != "refuse" || c["taskId"] != ids["Two"] {
		t.Fatalf("candidate 1 = %v", c)
	}
}

func TestEveryTaskActionCarriesTheDayItOpened(t *testing.T) {
	app, a, _, ids := planned(t)
	opened := map[string]any{}
	for _, key := range []string{"mine", "pool"} {
		for _, tk := range apitest.TaskList(t, apitest.DayPlan(t, a).Body[key]) {
			opened[tk["id"].(string)] = tk["windowStart"]
		}
	}
	if opened[ids["One"]] == nil || opened[ids["One"]] == "" {
		t.Fatalf("setup: windowStart = %v", opened)
	}
	say(app, taskTool("commit_task", ids["Five"]), taskTool("refuse_task", ids["One"], ids["Two"]))
	as := actions(t, interpret(a, "go"))
	cs := as[1].(map[string]any)["candidates"].([]any)
	got := []map[string]any{as[0].(map[string]any), cs[0].(map[string]any), cs[1].(map[string]any)}
	for i, task := range []string{ids["Five"], ids["One"], ids["Two"]} {
		if got[i]["taskId"] != task || got[i]["openedOn"] != opened[task] {
			t.Errorf("action %d = %v, want openedOn %v", i, got[i], opened[task])
		}
	}
}

func TestTaskAndChoreActionsShareTheFiveActionCap(t *testing.T) {
	app, a, _, ids := planned(t)
	say(app, taskTool("refuse_task", ids["One"]), taskTool("refuse_task", ids["Two"]), taskTool("commit_task", ids["Five"]))
	if r := interpret(a, "three"); r.Body["status"] != "ok" || len(actions(t, r)) != 3 {
		t.Fatalf("three tasks = %s", r.Raw)
	}
	say(app, taskTool("refuse_task", ids["One"]), taskTool("refuse_task", ids["Two"]), taskTool("commit_task", ids["Five"]),
		create(trash()), create(trash()), create(trash()))
	if r := interpret(a, "six"); r.Body["status"] != "too_many" || len(actions(t, r)) != 0 {
		t.Fatalf("six calls = %s", r.Raw)
	}
}

func TestThePromptTasksCarryOnlyFourKeysAndNothingOfOthers(t *testing.T) {
	app, a, b, ids := planned(t)
	say(app)
	interpret(a, "hello")
	user := app.Voice.LastRequest().User
	var msg struct{ Tasks []map[string]any }
	if err := json.Unmarshal([]byte(user), &msg); err != nil {
		t.Fatal(err)
	}
	if len(msg.Tasks) != 6 {
		t.Fatalf("tasks = %v, want 6", msg.Tasks)
	}
	relations := map[string]int{}
	for _, tk := range msg.Tasks {
		if len(tk) != 4 || tk["id"] == nil || tk["chore_id"] == nil || tk["people"] == nil || tk["relation"] == nil {
			t.Errorf("task keys = %v, want id, chore_id, people, relation", tk)
		}
		relations[tk["relation"].(string)]++
	}
	if relations["proposed_to_you"] != 2 || relations["pool"] != 2 || relations["held_by_other"] != 2 {
		t.Fatalf("relations = %v", relations)
	}
	for _, banned := range []string{userID(t, b), strings.ToLower(b.Get("/me").Body["email"].(string)), "energy", "restriction", "preference", "check", "reason"} {
		if strings.Contains(strings.ToLower(user), banned) {
			t.Errorf("the prompt contains %q: %s", banned, user)
		}
	}
	_ = ids
}

func TestATaskOfAnotherHomeIsNotSentAndIsDroppedIfReturned(t *testing.T) {
	app, a, _, ids := planned(t)
	other := apitest.HomeWithResident(t, app, "c@example.com")
	apitest.SetBaseline(t, other, map[string]any{"monday": 4})
	apitest.CreateChore(t, other, apitest.Chore("Secret", 7, 2, "normal", []string{}))
	app.RunAllocation(t)
	theirs := apitest.IDOf(t, apitest.TaskList(t, apitest.DayPlan(t, other).Body["mine"]), "Secret")

	say(app, taskTool("refuse_task", theirs))
	r := interpret(a, "x")
	if r.Body["status"] != "nothing_understood" || strings.Contains(app.Voice.LastRequest().User, theirs) {
		t.Fatalf("foreign task = %s", r.Raw)
	}
	say(app, taskTool("refuse_task", theirs, ids["One"]))
	r = interpret(a, "x")
	if act := first(t, r); r.Body["status"] != "ok" || act["taskId"] != ids["One"] {
		t.Fatalf("mixed ids = %s, want ok with only Home A's Task", r.Raw)
	}
}

func TestBeforeTheAllocationTimeNoTasksAreSent(t *testing.T) {
	app := apitest.Start(t, apitest.WithVoice())
	a := apitest.HomeWithResident(t, app, "a@example.com")
	app.Clock.Set(apitest.MondayAt(6))
	apitest.CreateChore(t, a, apitest.Chore("One", 7, 2, "normal", []string{}))
	say(app)
	interpret(a, "hello")
	var msg struct{ Tasks []any }
	if err := json.Unmarshal([]byte(app.Voice.LastRequest().User), &msg); err != nil || msg.Tasks == nil || len(msg.Tasks) != 0 {
		t.Fatalf("tasks = %v (%v), want []", msg.Tasks, err)
	}
}

func TestARefusedPoolTaskBesideAValidActionIsPartial(t *testing.T) {
	app, a, _, ids := planned(t)
	say(app, taskTool("refuse_task", ids["One"]), taskTool("refuse_task", ids["Five"]))
	r := interpret(a, "I will not do One and I will not do Five")
	if _, quoted := r.Body["notUnderstood"]; r.Body["status"] != "partial" || first(t, r)["taskId"] != ids["One"] || quoted {
		t.Fatalf("answer = %s, want partial with only the allowed action and no quotes", r.Raw)
	}
}

func TestIdenticalCallsMergedIntoOneAreNotADroppedPart(t *testing.T) {
	app, a, _, ids := planned(t)
	say(app, taskTool("refuse_task", ids["One"]), taskTool("refuse_task", ids["One"]))
	r := interpret(a, "not One, not One")
	if r.Body["status"] != "ok" || first(t, r)["taskId"] != ids["One"] {
		t.Fatalf("answer = %s, want ok with one action", r.Raw)
	}
}
