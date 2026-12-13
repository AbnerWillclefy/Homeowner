// Package httpx holds the helpers every handler shares: writing a body or an
// error, reading a bounded body, and logging an error without its data.
package httpx

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"
)

// WriteJSON writes v as the JSON body with status.
func WriteJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// WriteError writes {"error": msg} with status.
func WriteError(w http.ResponseWriter, status int, msg string) {
	WriteJSON(w, status, map[string]string{"error": msg})
}

// SafeErr is err's text fit for the logs: a database message can quote a
// Resident's value, so a Postgres error, wrapped or joined, becomes its code
// and the names of its table, column and constraint, and the rest of the text
// is dropped.
func SafeErr(err error) string {
	var pg *pgconn.PgError
	if !errors.As(err, &pg) {
		return err.Error()
	}
	parts := []string{"database error " + pg.Code}
	for _, f := range [][2]string{{"table", pg.TableName}, {"column", pg.ColumnName}, {"constraint", pg.ConstraintName}} {
		if f[1] != "" {
			parts = append(parts, f[0]+"="+f[1])
		}
	}
	return strings.Join(parts, " ")
}

// InternalError logs err, redacted by SafeErr, under what and answers a bare
// 500, so no detail reaches the caller.
func InternalError(w http.ResponseWriter, log *slog.Logger, what string, err error) {
	log.Error(what, "error", SafeErr(err))
	WriteError(w, http.StatusInternalServerError, "internal error")
}

// DecodeBody reads a JSON body of at most maxBytes into v and writes the
// error response itself when it fails. With strict set, a field v does not
// declare is an error, so a typo is not silently ignored.
func DecodeBody(w http.ResponseWriter, r *http.Request, v any, maxBytes int64, strict bool) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	dec := json.NewDecoder(r.Body)
	if strict {
		dec.DisallowUnknownFields()
	}
	if err := dec.Decode(v); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			WriteError(w, http.StatusRequestEntityTooLarge, "request body too large")
			return false
		}
		WriteError(w, http.StatusBadRequest, "invalid JSON body")
		return false
	}
	return true
}
