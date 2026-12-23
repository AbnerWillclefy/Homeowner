#!/usr/bin/env bash
# Tests release-order.sh on a temporary repository holding the real 0060 and 0064 migrations.
# Run: .github/scripts/release-order.test.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
migrations="$here/../../backend/migrations"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t GIT_CONFIG_GLOBAL=/dev/null
git init -q -b main "$tmp/repo"
cd "$tmp/repo"
mkdir -p backend/migrations
failures=0

commit() { git add -A && git commit -q --allow-empty -m "$1" && git rev-parse HEAD; }
# merge_migration <file>: a branch with a code commit and the migration, merged into main; prints the merge
merge_migration() {
  git checkout -q -b "b-$1"
  commit "code on the branch of $1" >/dev/null
  cp "$migrations/$1" backend/migrations/ 2>/dev/null || printf -- '-- +goose Up\nALTER TABLE x ADD COLUMN y text;\n' >"backend/migrations/$1"
  commit "add $1" >/dev/null
  git checkout -q main
  git merge -q --no-ff -m "Merge $1" "b-$1"
  git rev-parse HEAD
}

cp "$migrations/0059_completion_home.sql" backend/migrations/
base=$(commit base)
c60=$(commit "stop reading swaps")
m60=$(merge_migration 0060_completion_home_contract.sql)
c64=$(commit "stop reading check-ins")
m64=$(merge_migration 0064_drop_checkins_commitments.sql)
m65=$(merge_migration 0065_additive.sql)
c66=$(commit "stop reading demands")
git mv backend/migrations/0064_drop_checkins_commitments.sql backend/migrations/0066_drop_checkins_commitments.sql
m66=$(commit "renumber 0064")
# A release as GitHub merges it: a commit on production that is not on main
released() { git commit-tree -p "$base" -p "$1" -m "release $1" "$1^{tree}"; }

# run_case <name> <base> <head> <live> <exit> <expected text>...
run_case() {
  local name="$1" from="$2" to="$3" live="$4" code="$5"; shift 5
  local out got=0 before=$failures
  out=$("$here/release-order.sh" "$from" "$to" "$live" 2>&1) || got=$?
  [[ "$got" == "$code" ]] || { echo "FAIL $name: exit $got, expected $code"; echo "$out"; failures=$((failures + 1)); }
  for want in "$@"; do
    if [[ "$want" == !* ]]; then
      if grep -qF -- "${want#!}" <<<"$out"; then echo "FAIL $name: did not expect '${want#!}'"; echo "$out"; failures=$((failures + 1)); fi
    elif ! grep -qF -- "$want" <<<"$out"; then
      echo "FAIL $name: expected '$want'"; echo "$out"; failures=$((failures + 1))
    fi
  done
  (( failures > before )) || echo "ok   $name"
}
promote() { echo "Promote $(git rev-parse --short "$1") (\"$2\") first and let Deploy production finish"; }

run_case "0060 with its code change in one promotion fails" "$base" "$m60" "$base" 1 \
  "0060_completion_home_contract.sql drops, renames or rewrites data. $(promote "$c60" "stop reading swaps"), then promote this."
run_case "0060 after its code change is released passes" "$base" "$m60" "$(released "$c60")" 0 "!0060"
run_case "0064 with its code change in one promotion fails" "$m60" "$m64" "$(released "$m60")" 1 \
  "0064_drop_checkins_commitments.sql drops" "$(promote "$c64" "stop reading check-ins")" "!0060"
run_case "0064 after its code change is released passes" "$m60" "$m64" "$(released "$c64")" 0 "!0064"
run_case "one promotion of both names both" "$base" "$m65" "$base" 1 "0060_" "0064_"
run_case "a release merged but not deployed is not live" "$(released "$c64")" "$m64" "$(released "$c60")" 1 "0064_"
run_case "an additive migration passes with any live commit" "$m64" "$m65" "$base" 0 "!drops"
run_case "a renumbered migration counts as a new one" "$m65" "$m66" "$(released "$m65")" 1 \
  "0066_drop_checkins_commitments.sql drops" "$(promote "$c66" "stop reading demands")"
run_case "no live commit fails closed" "$m64" "$m65" "" 1 "cannot tell what production runs"
run_case "a live commit this clone lacks fails closed" "$m64" "$m65" 0123456789012345678901234567890123456789 1 \
  "cannot tell what production runs"
run_case "a head that cannot be read fails" "$base" nothing "$base" 128

if (( failures )); then echo "$failures failed"; exit 1; fi
echo "all passed"
