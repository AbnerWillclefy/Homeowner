package homes_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/apitest"
)

func homeNamed(name any) map[string]any {
	b := apitest.HomeBody("UTC", "07:00")
	b["name"] = name
	return b
}

func TestAHomeHasAnOptionalTrimmedName(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := app.SignInAs("a@example.com")

	created := me.Post("/home", homeNamed("  Nosso lar  "))
	if created.Status != http.StatusCreated || created.Body["name"] != "Nosso lar" {
		t.Fatalf("POST /home = %d %s, want 201 with the trimmed name", created.Status, created.Raw)
	}
	if got := me.Get("/home"); got.Body["name"] != "Nosso lar" {
		t.Fatalf("GET /home = %s, want the name", got.Raw)
	}
	boot := me.Get("/boot")
	sec, _ := boot.Body["sections"].(map[string]any)["/home"].(map[string]any)
	if body, _ := sec["body"].(map[string]any); body["name"] != "Nosso lar" {
		t.Fatalf("GET /boot /home = %v, want the name", sec)
	}

	for name, want := range map[string]string{"edit": "Casa", "blank clears": "   ", "max length": strings.Repeat("ã", 40)} {
		put := me.Put("/home", homeNamed(want))
		wantName := strings.TrimSpace(want)
		if put.Status != http.StatusOK || put.Body["name"] != wantName || me.Get("/home").Body["name"] != wantName {
			t.Errorf("%s: PUT /home = %d %s, want name %q", name, put.Status, put.Raw, wantName)
		}
	}
}

func TestAHomeWithoutANameReadsEmptyAndSettingsKeepIt(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := app.SignInAs("a@example.com")
	created := me.Post("/home", apitest.HomeBody("UTC", "07:00"))
	if created.Body["name"] != "" || me.Get("/home").Body["name"] != "" {
		t.Fatalf("POST /home = %s, want name \"\"", created.Raw)
	}
	if n := len(created.Body); n != 4 {
		t.Fatalf("POST /home = %s, want id, name, timezone, allocationTime", created.Raw)
	}
}

func TestAHomeNameOver40CodePointsOrWithControlsIsRefused(t *testing.T) {
	t.Parallel()
	app := apitest.Start(t)
	me := app.SignInAs("a@example.com")
	me.Post("/home", homeNamed("Casa"))

	cases := []struct{ name, value, code string }{
		{"41 code points", strings.Repeat("ã", 41), "too_long"},
		{"41 code points after trimming ends", " " + strings.Repeat("a", 41) + " ", "too_long"},
		{"control character", "Ca\x00sa", "invalid"},
	}
	for _, tc := range cases {
		for _, method := range []string{http.MethodPost, http.MethodPut} {
			res := me.Do(method, "/home", homeNamed(tc.value), nil)
			fields, _ := res.Body["fields"].(map[string]any)
			if res.Status != http.StatusBadRequest || len(fields) != 1 || fields["name"] != tc.code {
				t.Errorf("%s %s = %d %s, want 400 name %s", tc.name, method, res.Status, res.Raw, tc.code)
			}
		}
	}
	if res := me.Put("/home", homeNamed(5)); res.Status != http.StatusBadRequest {
		t.Errorf("non-string name = %d, want 400", res.Status)
	}
	if got := me.Get("/home"); got.Body["name"] != "Casa" {
		t.Fatalf("GET /home = %s, want the name unchanged", got.Raw)
	}
}
