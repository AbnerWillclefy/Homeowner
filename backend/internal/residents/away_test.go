package residents_test

import (
	"net/http"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// A housemate sees nothing of an away period: the list and the detail of the
// away Resident read byte for byte as they did before it was set.
func TestAwayDatesAreNotReturnedToHousemates(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	a := apitest.HomeWithResident(t, app, "a@example.com")
	b := apitest.ExtraResident(t, app, a, "b@example.com")
	aID := apitest.ResidentID(t, a)

	paths := []string{"/home/residents", "/home/residents/" + aID, "/home", "/home/day-plan"}
	before := map[string]string{}
	for _, p := range paths {
		res := b.Get(p)
		if res.Status != http.StatusOK {
			t.Fatalf("GET %s = %d %s", p, res.Status, res.Raw)
		}
		before[p] = string(res.Raw)
	}
	if res := a.Put("/me/away", map[string]any{"startsOn": "2026-03-04", "endsOn": "2026-03-09"}); res.Status != http.StatusNoContent {
		t.Fatalf("PUT /me/away = %d %s", res.Status, res.Raw)
	}
	for _, p := range paths {
		if got := string(b.Get(p).Raw); got != before[p] {
			t.Errorf("GET %s changed when a housemate went away:\nbefore %s\nafter  %s", p, before[p], got)
		}
	}
}
