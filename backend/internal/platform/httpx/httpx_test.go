package httpx

import (
	"bytes"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
)

func TestInternalErrorRedactsDatabaseErrors(t *testing.T) {
	pg := &pgconn.PgError{
		Code: "22P02", Message: `invalid input syntax for type numeric: "4321-secret"`,
		Detail: "Key (x)=(detail-secret)", TableName: "finance_bills",
		ColumnName: "amount_cents", ConstraintName: "finance_bills_amount_check",
	}
	rows := []struct {
		name string
		err  error
		pg   bool
		want string
	}{
		{"wrapped", fmt.Errorf("finance: set income: %w", pg), true, ""},
		{"joined", errors.Join(errors.New("push: gone"), fmt.Errorf("delete push subscription: %w", pg)), true, ""},
		{"plain", errors.New("pluggy: list accounts: status 500"), false, "pluggy: list accounts: status 500"},
	}
	for _, tc := range rows {
		t.Run(tc.name, func(t *testing.T) {
			var buf bytes.Buffer
			w := httptest.NewRecorder()
			InternalError(w, slog.New(slog.NewTextHandler(&buf, nil)), "what", tc.err)
			if w.Code != http.StatusInternalServerError || !strings.Contains(w.Body.String(), "internal error") {
				t.Fatalf("response = %d %s", w.Code, w.Body)
			}
			log := buf.String()
			if !tc.pg {
				if !strings.Contains(log, tc.want) {
					t.Fatalf("log %q lacks %q", log, tc.want)
				}
				return
			}
			for _, want := range []string{"22P02", "finance_bills", "amount_cents", "finance_bills_amount_check"} {
				if !strings.Contains(log, want) {
					t.Errorf("log %q lacks %q", log, want)
				}
			}
			for _, leak := range []string{"4321-secret", pg.Message, "detail-secret"} {
				if strings.Contains(log, leak) {
					t.Errorf("log %q leaks %q", log, leak)
				}
			}
		})
	}
}
