#!/usr/bin/env bash
# Fails when an ADR or a migration has no row in its docs/architecture page, or a row names a file that does not exist.
# Usage, from the repository root: doc-rows.sh [--epic]
# With --epic (the ticket belongs to an epic, see docs/agents/pr-risk.md) problems are only warnings: the epic's last
# ticket updates docs/architecture/.
# Tested by doc-rows.test.sh. Docs: docs/development.md, "Stale mentions".
set -euo pipefail
export LC_ALL=C # one sort order for sort and comm

prefix= status=1
[ "${1:-}" = "--epic" ] && prefix=::warning:: status=0
failed=0

report() { echo "$prefix$1"; failed=$status; }

# check <folder> <file glob> <page> <sed script that prints the file name each row is about>
check() {
  local files rows name
  [ -f "$3" ] || { echo "$3 does not exist"; exit 1; }
  files=$(find "$1" -maxdepth 1 -name "$2" | sed 's|.*/||' | sort)
  rows=$(sed -nE "$4" "$3" | sort -u)
  for name in $(comm -23 <(echo "$files") <(echo "$rows")); do report "$1/$name has no row in $3"; done
  for name in $(comm -13 <(echo "$files") <(echo "$rows")); do report "$3 has a row for $name, which does not exist"; done
}

check docs/adr '[0-9][0-9][0-9][0-9]-*.md' docs/architecture/README.md 's#^\| \[[0-9]+\]\(\.\./adr/([^)]+)\).*#\1#p'
check backend/migrations '*.sql' docs/architecture/data-model.md 's#^\| `([0-9]+_[^`]+\.sql)` \|.*#\1#p'
exit "$failed"
