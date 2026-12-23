#!/usr/bin/env bash
# Tests doc-rows.sh against a throwaway tree, then against this repository.
# Run: .github/scripts/doc-rows.test.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
tree=$(mktemp -d)
trap 'rm -rf "$tree"' EXIT
failures=0

# start: a tree where every ADR and migration has its row
start() {
  rm -rf "${tree:?}"/*
  cd "$tree"
  mkdir -p docs/adr docs/architecture backend/migrations
  touch docs/adr/0001-a.md docs/adr/0002-b.md backend/migrations/0001_init.sql backend/migrations/0069_a.sql backend/migrations/migrations.go
  printf '%s\n' '| ADR | Decision |' '|---|---|' '| [0001](../adr/0001-a.md) | A |' '| [0002](../adr/0002-b.md) | B, see [0009](../adr/0009-other.md) |' >docs/architecture/README.md
  printf '%s\n' '| Migration | Creates |' '|---|---|' '| `0001_init.sql` | Nothing |' '| `0069_a.sql` | `a`, unlike `0009_other.sql` |' >docs/architecture/data-model.md
}

# expect <name> <exit code> <exact output> [flag]
expect() {
  local got code=0
  got=$("$here/doc-rows.sh" ${4:-} 2>/dev/null) || code=$?
  if [[ "$code" == "$2" && "$got" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1: expected [$2] [$3], got [$code] [$got]"; failures=$((failures + 1)); fi
}

start
expect "every file has its row; migrations.go is not a migration" 0 ""

start
echo '| `0001_init.sql` | Listed again in another table |' >>docs/architecture/data-model.md
expect "a file with two rows" 0 ""

start
touch docs/adr/0003-c.md
expect "an ADR with no row" 1 "docs/adr/0003-c.md has no row in docs/architecture/README.md"

start
rm docs/adr/0002-b.md
expect "a row whose ADR is gone" 1 "docs/architecture/README.md has a row for 0002-b.md, which does not exist"

start
touch backend/migrations/0070_b.sql
expect "a migration with no row" 1 "backend/migrations/0070_b.sql has no row in docs/architecture/data-model.md"

start
rm backend/migrations/0069_a.sql
expect "a row for a missing migration" 1 "docs/architecture/data-model.md has a row for 0069_a.sql, which does not exist"

start
mv backend/migrations/0069_a.sql backend/migrations/0070_a.sql
expect "a renumbered migration" 1 "backend/migrations/0070_a.sql has no row in docs/architecture/data-model.md
docs/architecture/data-model.md has a row for 0069_a.sql, which does not exist"

start
touch docs/adr/0003-c.md
expect "an epic's ticket only warns" 0 "::warning::docs/adr/0003-c.md has no row in docs/architecture/README.md" --epic

start
rm docs/architecture/data-model.md
expect "a missing page fails, even on an epic's ticket" 1 "docs/architecture/data-model.md does not exist" --epic

cd "$here/../.."
expect "this repository has every row" 0 ""

exit $((failures > 0))
