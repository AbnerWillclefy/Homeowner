package finance

import (
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"strings"
	"testing"
)

// Every "error" value a log call writes goes through httpx.SafeErr, so a
// database error reaches the logs as its code only.
func TestLogCallsRedactErrors(t *testing.T) {
	fset := token.NewFileSet()
	names, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	checked := 0
	for _, name := range names {
		file, err := parser.ParseFile(fset, name, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		if strings.HasSuffix(name, "_test.go") {
			continue
		}
		ast.Inspect(file, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if !ok || len(call.Args) == 0 {
				return true
			}
			sel, ok := call.Fun.(*ast.SelectorExpr)
			if !ok || !map[string]bool{"Debug": true, "Info": true, "Warn": true, "Error": true}[sel.Sel.Name] {
				return true
			}
			// The message may be a literal or a concatenation; the key/value pairs follow it.
			for i := 1; i+1 < len(call.Args); i++ {
				if k, ok := call.Args[i].(*ast.BasicLit); !ok || k.Value != `"error"` {
					continue
				}
				checked++
				if !isSafeErr(call.Args[i+1]) {
					t.Errorf("%s: log %q writes an error not wrapped in httpx.SafeErr", fset.Position(call.Pos()), sel.Sel.Name)
				}
			}
			return true
		})
	}
	if checked == 0 {
		t.Fatal("no log call with an error value found")
	}
}

func isSafeErr(e ast.Expr) bool {
	call, ok := e.(*ast.CallExpr)
	if !ok {
		return false
	}
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok {
		return false
	}
	id, ok := sel.X.(*ast.Ident)
	return ok && id.Name == "httpx" && sel.Sel.Name == "SafeErr"
}
