package voice

import (
	"encoding/json"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/dayplan"
)

// A Proposed Task can only be refused: the web no longer accepts (#1188).
func TestAProposedTaskOnlyAllowsRefuse(t *testing.T) {
	v := dayplan.View{Planned: true, Mine: []dayplan.TaskView{{}}}
	v.Mine[0].ID, v.Mine[0].People = "t1", 1
	ref := taskRefs(v)[0]
	if got := taskVerb(toolRefuseTask, ref); got != "refuse" {
		t.Errorf("refuse = %q, want refuse", got)
	}
	if got := taskVerb(toolCommitTask, ref); got != "" {
		t.Errorf("commit = %q, want dropped", got)
	}
}

// A null "required" is not a JSON Schema array and strict tool use can reject it.
func TestEveryToolSchemaRequiredIsAnArray(t *testing.T) {
	for _, tool := range tools() {
		b, err := json.Marshal(tool.InputSchema)
		if err != nil {
			t.Fatal(err)
		}
		var s struct {
			Required []string `json:"required"`
		}
		if err := json.Unmarshal(b, &s); err != nil {
			t.Fatal(err)
		}
		if s.Required == nil {
			t.Errorf("%s: required is null, want an array", tool.Name)
		}
	}
}

// Anthropic rejects a strict schema whose enum sits beside a ["string","null"]
// type (400 "Enum value ... does not match declared type"), so a nullable enum
// carries null in its values and no type.
func TestEveryToolEnumHasNoTypeBesideIt(t *testing.T) {
	for _, tool := range tools() {
		for name, p := range tool.InputSchema["properties"].(map[string]any) {
			prop := p.(map[string]any)
			if _, ok := prop["enum"]; ok && prop["type"] != nil && prop["type"] != "string" {
				t.Errorf("%s.%s: enum beside type %v", tool.Name, name, prop["type"])
			}
		}
	}
}

// Without null the model has no way to refuse a day and clamps it into range (#1455).
func TestRecordCompletionCanSayTheDayIsNotANumber(t *testing.T) {
	for _, tool := range tools() {
		if tool.Name != toolRecord {
			continue
		}
		days := tool.InputSchema["properties"].(map[string]any)["days_ago"].(map[string]any)
		if b, _ := json.Marshal(days["type"]); string(b) != `["integer","null"]` {
			t.Fatalf("days_ago type = %s, want integer or null", b)
		}
		return
	}
	t.Fatal("no record_completion tool")
}
