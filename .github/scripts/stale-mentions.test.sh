#!/usr/bin/env bash
# Tests stale-mentions.sh against a throwaway git repository.
# Run: .github/scripts/stale-mentions.test.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT
cd "$repo"
git init -q -b main
git config user.email t@t && git config user.name t
failures=0

# put <path> <content>: writes a file, creating its folder
put() { mkdir -p "$(dirname "$1")"; printf '%s\n' "$2" >"$1"; }

# start: a fresh base commit with the files given as path=content pairs; sets $base
start() {
  git rm -rqf . >/dev/null 2>&1 || true
  local kv
  for kv in "$@"; do put "${kv%%=*}" "${kv#*=}"; done
  git add -A && git commit -qm base --allow-empty
  base=$(git rev-parse HEAD)
}
# change: one commit on top of base, with the files given as path=content (content DELETE removes the file)
change() {
  local kv
  for kv in "$@"; do
    if [ "${kv#*=}" = DELETE ]; then git rm -q "${kv%%=*}"; else put "${kv%%=*}" "${kv#*=}"; fi
  done
  git add -A && git commit -qm change
}

# expect <name> <exit code> <exact output> [flag]
expect() {
  local got code=0
  got=$("$here/stale-mentions.sh" "$base" ${4:-} 2>/dev/null) || code=$?
  if [[ "$code" == "$2" && "$got" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1: expected [$2] [$3], got [$code] [$got]"; failures=$((failures + 1)); fi
}

tab=$'\t'
nl=$'\n'
doc=$'a\nb\nuses fooBar here'

start "web/a.ts=const fooBar = 1;" "docs/x.md=$doc"
change "web/a.ts=const other = 1;"
expect "a removed name still mentioned" 1 "fooBar${tab}docs/x.md:3"

start "web/a.ts=const fooBar = 1;" "docs/x.md=$doc"
change "web/a.ts=const fooBaz = 1;"
expect "a renamed name is listed by its old name only" 1 "fooBar${tab}docs/x.md:3"

start "web/a.ts=const fooBar = 1;" "web/b.ts=fooBar();" "docs/x.md=$doc"
change "web/a.ts=const other = 1;"
expect "a name code still uses is not removed" 0 ""

start "web/a.ts=const fooBar = 1;" "web/b.ts=// uses fooBar" "docs/x.md=nothing here"
change "web/a.ts=const other = 1;"
expect "a code comment counts as a mention" 1 "fooBar${tab}web/b.ts:1"

start "web/a.ts=const fooBar = 1;" "docs/architecture/web.md=uses fooBar"
change "web/a.ts=const other = 1;"
expect "the epic exception lists docs/architecture and passes" 0 "fooBar${tab}docs/architecture/web.md:1" --epic
expect "without the epic flag docs/architecture fails" 1 "fooBar${tab}docs/architecture/web.md:1"

start "web/a.ts=const fooBar = 1;" "docs/architecture/web.md=uses fooBar" "README.md=still fooBar"
change "web/a.ts=const other = 1;"
expect "the epic exception stops at docs/architecture" 1 "fooBar${tab}README.md:1${nl}fooBar${tab}docs/architecture/web.md:1" --epic

start "web/a.ts=const fooBar = 1;" "docs/x.md=uses fooBar <!-- mention-ok: kept as history -->"
change "web/a.ts=const other = 1;"
expect "an allowed mention passes" 0 ""

start "web/a.ts=const fooBar = 1;" "docs/x.md=uses fooBar <!-- mention-ok: -->"
change "web/a.ts=const other = 1;"
expect "a marker without a reason does not count" 1 "fooBar${tab}docs/x.md:1"

start "web/a.ts=const fooBar = 1;" "docs/adr/0001-x.md=fooBar" "bedrock/CHANGELOG.md=fooBar"
change "web/a.ts=const other = 1;"
expect "ADRs and changelogs are history" 0 ""

start "web/src/x/intervalPresets.ts=export const a = 1;" "docs/x.md=see x/intervalPresets.ts"
change "web/src/x/intervalPresets.ts=DELETE"
expect "a deleted file name still mentioned" 1 "intervalPresets.ts${tab}docs/x.md:1"

# filler makes ls-files output exceed the 64 KB pipe buffer, so an early-exit reader would SIGPIPE it
filler=(); for i in $(seq 1 800); do filler+=("zz/$(printf 'f%.0s' $(seq 1 200))$i.txt=x"); done
start "a/api.ts=export const a = 1;" "b/api.ts=export const b = 1;" "docs/x.md=see api.ts" "${filler[@]}"
change "a/api.ts=DELETE"
expect "a deleted file whose name another file has is skipped" 0 ""

cat_old='  "finances.commit.plannedCurrent": "x",'
start "web/src/shared/i18n/catalogs/en.ts=$cat_old" "docs/x.md=uses finances.commit.plannedCurrent and finances.commit.plannedCurrentX"
change "web/src/shared/i18n/catalogs/en.ts=export {};"
expect "a removed i18n key still mentioned, but not a longer key" 1 "finances.commit.plannedCurrent${tab}docs/x.md:1"

if (( failures )); then echo "$failures failed"; exit 1; fi
echo "all passed"
