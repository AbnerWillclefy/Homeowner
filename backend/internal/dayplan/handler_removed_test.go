package dayplan_test

import (
	"net/http"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

func wantConflict(t *testing.T, r apitest.Response, code string) {
	t.Helper()
	if r.Status != http.StatusConflict || r.Body["error"] != code {
		t.Fatalf("got %d %s, want 409 %s", r.Status, r.Raw, code)
	}
}

// The Check-in, Accept and Accept all are gone: an old installed PWA that still
// calls them gets a 404, and the Day Plan still reads.
func TestTheCheckInAndAcceptRoutesAreGone(t *testing.T) {
	t.Parallel()
	_, a, _ := apitest.TwoResidents(t)
	id := apitest.MineOf(t, a)[0]["id"].(string)
	tests := []struct {
		name string
		do   func() apitest.Response
	}{
		{"accept", func() apitest.Response { return a.Post("/home/tasks/"+id+"/accept", nil) }},
		{"accept all", func() apitest.Response { return a.Post("/home/day-plan/accept-all", nil) }},
		{"read the Check-in", func() apitest.Response { return a.Get("/home/check-in") }},
		{"put the Check-in", func() apitest.Response {
			return a.Put("/home/check-in", map[string]any{"level": "normal", "restrictions": []string{}})
		}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			if r := tc.do(); r.Status != http.StatusNotFound {
				t.Fatalf("status = %d %s, want 404", r.Status, r.Raw)
			}
		})
	}
	if got := len(apitest.MineOf(t, a)); got != 2 {
		t.Fatalf("the Day Plan lists %d Tasks of mine after the calls, want 2", got)
	}
}

// What a Task shows no longer carries a Commitment.
func TestATaskHasNoCommittedField(t *testing.T) {
	t.Parallel()
	_, a, _ := apitest.TwoResidents(t)
	if _, has := apitest.MineOf(t, a)[0]["committed"]; has {
		t.Fatal("a Task still has a committed field")
	}
}
