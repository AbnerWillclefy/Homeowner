package insight_test

import (
	"testing"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/puritytest"
)

// The rules (insight.go) must have no database, HTTP or clock dependency; the
// edge files may.
func TestPackageIsPure(t *testing.T) { puritytest.Check(t, "store.go", "job.go", "handler.go") }
