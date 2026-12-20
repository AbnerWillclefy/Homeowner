package users_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

func putNickname(c *apitest.Client, nickname any) apitest.Response {
	return c.Put("/me/nickname", map[string]any{"nickname": nickname})
}

func TestANewUserHasNoNicknameAndSettingOneShowsOnMe(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := app.SignInAs("a@example.com")
	if v, ok := me.Get("/me").Body["nickname"]; !ok || v != nil {
		t.Fatalf("nickname = %v (present %v), want null", v, ok)
	}
	res := putNickname(me, "  Pato  ")
	if res.Status != http.StatusOK || res.Body["nickname"] != "Pato" || len(res.Body) != 1 {
		t.Fatalf("PUT = %d %s, want 200 {nickname: Pato}", res.Status, res.Raw)
	}
	if got := me.Get("/me").Body["nickname"]; got != "Pato" {
		t.Errorf("GET /me nickname = %v, want Pato", got)
	}
	if res := me.Delete("/me/nickname"); res.Status != http.StatusNoContent {
		t.Fatalf("DELETE = %d %s", res.Status, res.Raw)
	}
	if got := me.Get("/me").Body["nickname"]; got != nil {
		t.Errorf("nickname after DELETE = %v, want null", got)
	}
	// Opting out again changes nothing.
	apitest.ExpectStatus(t, me.Delete("/me/nickname"), http.StatusNoContent)
}

func TestNicknameLengthAndCharactersAreChecked(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := app.SignInAs("a@example.com")
	cases := []struct {
		name string
		in   string
		want int
		code string
	}{
		{"2 is too short", "ab", http.StatusBadRequest, "nickname_too_short"},
		{"3 is accepted", "abc", http.StatusOK, ""},
		{"blank is too short", "   ", http.StatusBadRequest, "nickname_too_short"},
		{"20 is accepted", strings.Repeat("a", 20), http.StatusOK, ""},
		{"21 is too long", strings.Repeat("a", 21), http.StatusBadRequest, "nickname_too_long"},
		{"20 accented letters", strings.Repeat("é", 20), http.StatusOK, ""},
		{"21 emoji count as code points", strings.Repeat("😀", 21), http.StatusBadRequest, "nickname_too_long"},
		{"20 emoji", strings.Repeat("😀", 20), http.StatusOK, ""},
		{"control character", "Ab\x07ner", http.StatusBadRequest, "nickname_invalid"},
		{"bidi override", "Ab‮ner", http.StatusBadRequest, "nickname_invalid"},
		{"zero-width space", "Pa\u200bto", http.StatusBadRequest, "nickname_invalid"},
	}
	for _, c := range cases {
		res := putNickname(me, c.in)
		if res.Status != c.want {
			t.Errorf("%s: got %d %s, want %d", c.name, res.Status, res.Raw, c.want)
		}
		if c.code != "" && res.Body["error"] != c.code {
			t.Errorf("%s: body %s, want error %s", c.name, res.Raw, c.code)
		}
	}
	apitest.ExpectStatus(t, me.SendRaw(http.MethodPut, "/me/nickname", []byte(`{`)), http.StatusBadRequest)
}

func TestNicknamesAreUniqueIgnoringCaseAndRenamingFreesTheOldOne(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	a, b := app.SignInAs("a@example.com"), app.SignInAs("b@example.com")
	apitest.ExpectStatus(t, putNickname(a, "ABC"), http.StatusOK)

	res := putNickname(b, "abc")
	if res.Status != http.StatusConflict || res.Body["code"] != "nickname_taken" {
		t.Fatalf("taken: %d %s, want 409 nickname_taken", res.Status, res.Raw)
	}
	// Your own nickname in another case is a rename, not a clash.
	apitest.ExpectStatus(t, putNickname(a, "abc"), http.StatusOK)
	apitest.ExpectStatus(t, putNickname(a, "ABC"), http.StatusOK)

	apitest.ExpectStatus(t, putNickname(a, "Outro"), http.StatusOK)
	apitest.ExpectStatus(t, putNickname(b, "abc"), http.StatusOK)
}

func TestAReservedNicknameAnswersAsTaken(t *testing.T) {
	t.Parallel()
	me := apitest.Start(t).SignInAs("a@example.com")
	for _, in := range []string{"admin", "ADMIN", " Suporte "} {
		res := putNickname(me, in)
		if res.Status != http.StatusConflict || res.Body["code"] != "nickname_taken" {
			t.Errorf("%q: %d %s, want 409 nickname_taken", in, res.Status, res.Raw)
		}
	}
}
