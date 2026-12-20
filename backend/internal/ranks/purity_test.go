package ranks

import (
	"go/parser"
	"go/token"
	"strconv"
	"strings"
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/puritytest"
)

// The rule file must have no database, HTTP or clock dependency. handler.go
// and store.go are the edges.
func TestPackageIsPure(t *testing.T) { puritytest.Check(t, "handler.go", "store.go") }

// ranks.go may import the standard library and allocation, nothing else.
func TestRuleImportsOnlyStdlibAndAllocation(t *testing.T) {
	f, err := parser.ParseFile(token.NewFileSet(), "ranks.go", nil, parser.ImportsOnly)
	if err != nil {
		t.Fatal(err)
	}
	if len(f.Imports) == 0 {
		t.Fatal("ranks.go imports nothing; the check cannot fail")
	}
	for _, imp := range f.Imports {
		path, _ := strconv.Unquote(imp.Path.Value)
		if strings.Contains(strings.SplitN(path, "/", 2)[0], ".") && path != allocationPath {
			t.Errorf("ranks.go imports %q", path)
		}
	}
}

const allocationPath = "github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
