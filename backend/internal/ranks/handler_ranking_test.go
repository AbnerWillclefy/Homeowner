package ranks_test

import (
	"context"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"sort"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

// settle gives the User of email a settled rank_days row with points.
func settle(t *testing.T, app *apitest.App, email string, points int) {
	t.Helper()
	if _, err := app.DB.Exec(context.Background(), `
		INSERT INTO rank_days (user_id, day, amount, points, tier, empty_run)
		SELECT id, '2026-01-01', $2, $2, 0, 0 FROM users WHERE email = $1`, email, points); err != nil {
		t.Fatal(err)
	}
}

func optIn(t *testing.T, c *apitest.Client, nickname string) {
	t.Helper()
	apitest.ExpectStatus(t, c.Put("/me/nickname", map[string]any{"nickname": nickname}), http.StatusOK)
}

func keys(m map[string]any) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func rows(t *testing.T, r apitest.Response) []map[string]any {
	t.Helper()
	list, _ := r.Body["rows"].([]any)
	out := make([]map[string]any, len(list))
	for i, v := range list {
		out[i] = v.(map[string]any)
	}
	return out
}

func TestRankingBodyAndRowsCarryOnlyTheDocumentedKeys(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := app.SignInAs("a@example.com")
	optIn(t, me, "Pato")
	settle(t, app, "a@example.com", 120)

	res := me.Get("/ranking")
	apitest.ExpectStatus(t, res, http.StatusOK)
	if got, want := keys(res.Body), []string{"me", "rows"}; !reflect.DeepEqual(got, want) {
		t.Errorf("body keys = %v, want %v", got, want)
	}
	rs := rows(t, res)
	if len(rs) != 1 {
		t.Fatalf("rows = %s", res.Raw)
	}
	want := []string{"nickname", "points", "position", "tier", "you"}
	if got := keys(rs[0]); !reflect.DeepEqual(got, want) {
		t.Errorf("row keys = %v, want %v", got, want)
	}
	if got := keys(res.Body["me"].(map[string]any)); !reflect.DeepEqual(got, want) {
		t.Errorf("me keys = %v, want %v", got, want)
	}
	if rs[0]["nickname"] != "Pato" || rs[0]["points"] != 120.0 || rs[0]["position"] != 1.0 || rs[0]["tier"] != "bronze" || rs[0]["you"] != true {
		t.Errorf("row = %v", rs[0])
	}
}

func TestOnlyOptedInUsersAppearAcrossHomesAndOptingOutRemovesThemOnTheNextRead(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	a := apitest.HomeWithResident(t, app, "a@example.com")
	b := apitest.HomeWithResident(t, app, "b@example.com")
	c := apitest.HomeWithResident(t, app, "c@example.com")
	optIn(t, a, "Ana")
	optIn(t, b, "Bia")
	for i, e := range []string{"a@example.com", "b@example.com", "c@example.com"} {
		settle(t, app, e, 100-i*10)
	}

	names := func(cl *apitest.Client) []string {
		var out []string
		for _, r := range rows(t, cl.Get("/ranking")) {
			out = append(out, r["nickname"].(string))
		}
		return out
	}
	if got := names(c); !slices.Equal(got, []string{"Ana", "Bia"}) {
		t.Fatalf("rows = %v, want [Ana Bia] from two Homes, without the un-named User", got)
	}
	if res := c.Get("/ranking"); res.Body["me"] != nil {
		t.Errorf("me = %v, want null for a User not opted in", res.Body["me"])
	}
	apitest.ExpectStatus(t, a.Delete("/me/nickname"), http.StatusNoContent)
	if got := names(c); !slices.Equal(got, []string{"Bia"}) {
		t.Errorf("rows after opting out = %v, want [Bia]", got)
	}
}

func TestTiesShareAPositionAndTheNextSkips(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	people := []struct {
		email, nick string
		points      int
	}{{"a@x.com", "Zed", 50}, {"b@x.com", "Bia", 50}, {"c@x.com", "Ana", 90}, {"d@x.com", "Dino", 10}}
	var last *apitest.Client
	for _, p := range people {
		last = app.SignInAs(p.email)
		optIn(t, last, p.nick)
		settle(t, app, p.email, p.points)
	}
	var got []string
	for _, r := range rows(t, last.Get("/ranking")) {
		got = append(got, fmt.Sprintf("%v:%v", r["position"], r["nickname"]))
	}
	if want := []string{"1:Ana", "2:Bia", "2:Zed", "4:Dino"}; !slices.Equal(got, want) {
		t.Errorf("rows = %v, want %v", got, want)
	}
}

func TestTheCallerOutsideTheTopRowsStillGetsTheirOwnRow(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	for i := 0; i < 51; i++ {
		email := fmt.Sprintf("u%d@x.com", i)
		optIn(t, app.SignInAs(email), fmt.Sprintf("Rival%02d", i))
		settle(t, app, email, 1000+i)
	}
	me := app.SignInAs("me@x.com")
	optIn(t, me, "Eusou")
	settle(t, app, "me@x.com", 10)

	res := me.Get("/ranking")
	if n := len(rows(t, res)); n != 50 {
		t.Fatalf("rows = %d, want 50", n)
	}
	for _, r := range rows(t, res) {
		if r["you"] != false {
			t.Fatalf("a top row says you: %v", r)
		}
	}
	own := res.Body["me"].(map[string]any)
	if own["you"] != true || own["position"] != 52.0 || own["nickname"] != "Eusou" {
		t.Errorf("me = %v, want you at position 52", own)
	}
}

func TestRankingNeedsASession(t *testing.T) {
	t.Parallel()
	apitest.ExpectStatus(t, apitest.Start(t).Do(http.MethodGet, "/ranking", nil), http.StatusUnauthorized)
}
