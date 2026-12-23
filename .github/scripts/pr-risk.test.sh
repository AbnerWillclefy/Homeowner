#!/usr/bin/env bash
# Tests pr-risk.sh with a stub gh that serves fixture JSON and applies --jq itself.
# Run: .github/scripts/pr-risk.test.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin"
cat >"$tmp/bin/gh" <<'STUB'
#!/usr/bin/env bash
filter=.
args=("$@")
for ((i = 0; i < ${#args[@]}; i++)); do [[ "${args[i]}" == --jq ]] && filter="${args[i + 1]}"; done
case "$*" in
  "pr view"*) jq -r "$filter" "$FIX/pr.json" ;;
  "api "*"/files"*) jq -r "$filter" "$FIX/files.json" ;;
  *) echo "stub gh: unexpected call: $*" >&2; exit 1 ;;
esac
STUB
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" FIX="$tmp" GITHUB_REPOSITORY=o/r
failures=0

complete_body() { # complete_body <tier>
  cat <<MD
Closes #1

## Why
Residents asked for it.

## What changes
A new screen.

## Risk

**Risk:** $1 <!-- low, medium or high -->

Only copy changes.

### What can go wrong
A label is wrong.

## How it was tested
npm test

## How to revert
Revert the merge commit.
MD
}

# with_diagrams <body> <content>: the body plus a ### Diagrams section holding the content
with_diagrams() { printf '%s\n\n### Diagrams\n%s\n' "$1" "$2"; }
mermaid=$'```mermaid\nflowchart LR\n  A --> B\n```'

# run_case <name> <files-json> <body> <expected line>...
run_case() {
  local name="$1" files="$2" body="$3"; shift 3
  printf '%s' "$files" >"$tmp/files.json"
  jq -n --arg b "$body" '{body: $b}' >"$tmp/pr.json"
  local out before=$failures
  out=$("$here/pr-risk.sh" 7)
  for want in "$@"; do
    if [[ "$want" == !* ]]; then
      if grep -qF -- "${want#!}" <<<"$out"; then echo "FAIL $name: did not expect '${want#!}'"; echo "$out"; failures=$((failures + 1)); fi
    elif ! grep -qF -- "$want" <<<"$out"; then
      echo "FAIL $name: expected '$want'"; echo "$out"; failures=$((failures + 1))
    fi
  done
  (( failures > before )) || echo "ok   $name"
}

file() { jq -n --arg f "$1" --arg s "$2" --arg p "${3:-}" '{filename: $f, status: $s} + (if $p == "" then {} else {patch: $p} end)'; }
files() { jq -s . <<<"$*"; }

run_case "web change declared low stays low" \
  "$(files "$(file web/src/domains/today/ui/Today.tsx modified)")" "$(complete_body low)" \
  "floor=low" "effective=low" "!problem="

run_case "test-only change sets no floor" \
  "$(files "$(file backend/internal/platform/db/db_test.go modified)" "$(file web/e2e/today.spec.ts added)" "$(file web/src/sw/payload.test.ts modified)")" "$(with_diagrams "$(complete_body low)" "No diagrams: tests only.")" \
  "floor=low" "!problem="

for f in revenue/src/sw.ts revenue/src/sw/payload.ts revenue/vite.config.ts; do
  run_case "the Revenue service worker file $f is medium" \
    "$(files "$(file "$f" modified)")" "$(complete_body low)" \
    "floor=medium" "problem="
done

run_case "a test file under a protected path is still high" \
  "$(files "$(file .github/x.test.ts added)")" "$(complete_body high)" \
  "floor=high"

run_case "a sign-in test is still high" \
  "$(files "$(file backend/internal/platform/auth/auth_test.go modified)")" "$(complete_body high)" \
  "floor=high"

for f in web/CLAUDE.md backend/CLAUDE.md REVIEW.md AGENTS.md; do
  run_case "the agents' instructions in $f are high" \
    "$(files "$(file "$f" modified)")" "$(complete_body high)" \
    "floor=high"
done

for f in package.json package-lock.json bedrock/package.json; do
  run_case "a dependency change in $f is medium" \
    "$(files "$(file "$f" modified)")" "$(complete_body medium)" \
    "floor=medium" "!problem="
done

run_case "the API's authentication middleware is high" \
  "$(files "$(file backend/internal/server/auth.go modified)")" "$(complete_body high)" \
  "floor=high"

run_case "Revenue's sign-in code is high" \
  "$(files "$(file revenue/src/auth/cognito.ts modified)")" "$(complete_body high)" \
  "floor=high"

run_case "the sign-in code shared by Revenue and admin is high" \
  "$(files "$(file shared/auth/client.ts modified)")" "$(complete_body high)" \
  "floor=high"

run_case "Revenue's sign-in tests stay below the protected paths: still high" \
  "$(files "$(file revenue/src/auth/cognito.test.ts modified)")" "$(complete_body high)" \
  "floor=high"

run_case "the CORS policy is high" \
  "$(files "$(file backend/internal/server/cors.go modified)")" "$(complete_body high)" \
  "floor=high"

run_case "the API's route wiring is medium" \
  "$(files "$(file backend/internal/server/server.go modified)")" "$(with_diagrams "$(complete_body medium)" "$mermaid")" \
  "floor=medium" "!problem="

run_case "the migrations embed is high" \
  "$(files "$(file backend/migrations/migrations.go modified)")" "$(complete_body high)" \
  "floor=high"

run_case "additive migration is medium" \
  "$(files "$(file backend/migrations/0016_x.sql added $'+CREATE TABLE x (id int);')")" "$(with_diagrams "$(complete_body medium)" "$mermaid")" \
  "floor=medium" "effective=medium" "!problem="

run_case "migration that drops a column is high" \
  "$(files "$(file backend/migrations/0016_x.sql added $'+ALTER TABLE x DROP COLUMN y;')")" "$(with_diagrams "$(complete_body high)" "$mermaid")" \
  "floor=high" "!problem="

for sql in $'+ALTER TABLE x\n+  ALTER COLUMN y\n+  TYPE text;' $'+ALTER TABLE x ALTER y TYPE int;' $'+ALTER TABLE x ALTER COLUMN y SET DATA TYPE int;' \
           $'+ALTER TABLE x ALTER COLUMN y\n+  SET NOT NULL;' $'+UPDATE chores SET name = lower(name);' $'+UPDATE ONLY public.chores AS c\n+  SET name = lower(c.name);' $'+DELETE FROM x;'; do
  run_case "rewriting data is high: ${sql//$'\n'/ }" \
    "$(files "$(file backend/migrations/0016_x.sql added "$sql")")" "$(complete_body high)" "floor=high"
done

run_case "adding a nullable column is medium" \
  "$(files "$(file backend/migrations/0016_x.sql added $'+ALTER TABLE x ADD COLUMN y text;\n+CREATE INDEX x_y ON x (y);')")" "$(complete_body medium)" \
  "floor=medium"

run_case "the Down section's drop does not count" \
  "$(files "$(file backend/migrations/0016_x.sql added $'+-- +goose Up\n+CREATE TABLE x (id int);\n+-- +goose Down\n+DROP TABLE x;')")" "$(complete_body medium)" \
  "floor=medium"

run_case "a drop in an SQL comment does not count" \
  "$(files "$(file backend/migrations/0016_x.sql added $'+-- nothing is dropped here\n+CREATE TABLE x (id int);')")" "$(complete_body medium)" \
  "floor=medium"

run_case "edited migration is high" \
  "$(files "$(file backend/migrations/0003_users.sql modified $'+-- typo')")" "$(complete_body high)" \
  "floor=high"

run_case "added migration without a patch is high" \
  "$(files "$(file backend/migrations/0016_x.sql added)")" "$(complete_body high)" \
  "floor=high"

run_case "workflow change declared low is a problem" \
  "$(files "$(file .github/workflows/x.yml modified)")" "$(complete_body low)" \
  "floor=high" "effective=high" "problem=the changed paths make this at least high risk, but the description says low"

run_case "moving a workflow out of .github is high" \
  "$(files "$(jq -n '{filename: "docs/x.yml", previous_filename: ".github/workflows/x.yml", status: "renamed"}')")" "$(complete_body high)" \
  "floor=high"

run_case "renaming sign-in code to a test name is still high" \
  "$(files "$(jq -n '{filename: "backend/internal/platform/auth/auth_test.go", previous_filename: "backend/internal/platform/auth/auth.go", status: "renamed"}')")" "$(complete_body high)" \
  "floor=high"

# The case arms in floor_for are ordered: protected paths, then the test exemption, then medium.
# These pin that order, so a reorder fails here.
run_case "a test under identity stays high (above the exemption)" \
  "$(files "$(file backend/internal/identity/identity_test.go modified)")" "$(complete_body high)" "floor=high"
run_case "a test under the allocator is exempt (below the exemption)" \
  "$(files "$(file backend/internal/allocation/plan_test.go modified)")" "$(complete_body low)" "floor=low"

run_case "the allocator is medium" \
  "$(files "$(file backend/internal/allocation/check.go modified)" "$(file backend/internal/llmalloc/llmalloc.go modified)")" "$(with_diagrams "$(complete_body medium)" "$mermaid")" \
  "floor=medium" "!problem="

for f in backend/internal/identity/identity.go backend/internal/users/store.go backend/internal/invites/invites.go web/src/app/components/AuthProvider.tsx web/src/app/components/SessionProvider.tsx web/src/shared/api/http.ts; do
  run_case "$f is sign-in, so high" "$(files "$(file "$f" modified)")" "$(complete_body high)" "floor=high"
done

run_case "a file name with quotes is read safely" \
  "$(files "$(file 'docs/a "b".md' added)")" "$(complete_body low)" \
  "floor=low" "!problem="

run_case "a missing tier is a problem and counts as the floor" \
  "$(files "$(file backend/go.mod modified)")" "$(complete_body '')" \
  "declared=none" "effective=medium" "problem=state the tier"

for section in "Why" "What changes" "What can go wrong" "How it was tested" "How to revert"; do
  body=$(complete_body low | awk -v h="$section" '/^#/ { skip = ($0 ~ "^###? *" h " *$") } !skip || /^#/')
  run_case "an empty \"$section\" is a problem" "$(files "$(file docs/a.md added)")" "$body" \
    "problem=fill in the \"$section\" section"
done

run_case "a tier without a reason is a problem" \
  "$(files "$(file docs/a.md added)")" "$(complete_body low | grep -v '^Only copy changes.$')" \
  "problem=explain under ## Risk"

web="$(files "$(file web/src/domains/onboarding/components/Onboarding.tsx modified)")"
run_case "an artboard criterion met only partly is a problem" \
  "$web" "$(complete_body medium; printf '\n## Acceptance criteria\n- [ ] Matches the Entrada and Partes artboards: partly. See the differences above.\n')" \
  "problem=meet every artboard criterion in full"

run_case "an artboard criterion that is met, and an unrelated partial one, are no problem" \
  "$web" "$(complete_body medium; printf '\n## Acceptance criteria\n- [x] Matches the Entrada artboard: pairs below.\n- [x] Two PUTs: partly, one is enough.\n')" \
  "!problem="

# Every criterion is ticked or says why not, in one fixed form (#1320). Each case fails without that block.
criteria() { complete_body low; printf '\n## Acceptance criteria\n\n%s\n' "$1"; }
docs="$(files "$(file docs/a.md added)")"
unticked="problem=check or explain the acceptance criterion"
run_case "an unchecked criterion is a problem naming it" "$docs" "$(criteria '- [ ] Two PUTs write one row.')" \
  "$unticked \"Two PUTs write one row.\": tick it, or end the line with \"not checked: <why>\""
run_case "ticked criteria, either case, are no problem" "$docs" "$(criteria $'- [x] One.\n- [X] Two.')" "!problem="
run_case "an unchecked criterion with its reason passes" "$docs" \
  "$(criteria '- [ ] VoiceOver on iPhone: not checked: needs a real phone')" "!problem="
run_case "the reason phrase counts in any case" "$docs" "$(criteria '* [ ] TalkBack. Not checked: no Android phone')" "!problem="
run_case "a bare not checked is a problem" "$docs" "$(criteria '- [ ] VoiceOver: not checked:')" "$unticked"
run_case "an indented box and a * bullet count" "$docs" "$(criteria $'  * [ ] Nested.')" "$unticked \"Nested.\""
run_case "each unchecked criterion is named" "$docs" "$(criteria $'- [ ] One.\n- [x] Two.\n- [ ] Three.')" \
  "\"One.\"" "\"Three.\"" "!\"Two.\""
run_case "a long criterion is cut at 80 characters" "$docs" "$(criteria "- [ ] $(printf 'a%.0s' {1..80})TAIL")" \
  "$unticked \"$(printf 'a%.0s' {1..80})\"" "!TAIL"
run_case "an unchecked box under another heading is no problem" "$docs" \
  "$(complete_body low; printf '\n- [ ] Try it on a phone.\n\n## Acceptance criteria\n- [x] One.\n')" "!problem="
run_case "the template's empty placeholder is a problem" "$docs" "$(criteria '- [ ] ')" "$unticked \"\""
run_case "a box in the template's hint comment does not count" "$docs" "$(criteria $'<!--\n- [ ] example\n-->\n- [x] One.')" "!problem="

# The screen checks' exemption bounds only go up with the maintainer (#1322). Without their arms in floor_for these files set no floor.
screens_ts=web/e2e/pairs/screens.ts
screens_test=web/e2e/pairs/screens.test.ts
screens() { files "$(file "$1" modified "$2")"; }
bound() { printf -- '-export const %s = %s;\n+export const %s = %s;' "$1" "$2" "$1" "$3"; }
for name in MAX_EXEMPT MAX_AXE_EXEMPT; do
  run_case "raising $name is high" "$(screens $screens_ts "$(bound $name 0 1)")" "$(complete_body low)" \
    "floor=high" "raises an exemption bound" "problem=the changed paths make this at least high"
  run_case "lowering $name sets no floor" "$(screens $screens_ts "$(bound $name 1 0)")" "$(complete_body low)" "floor=low" "!problem="
done
run_case "10 is above 9, compared as numbers" "$(screens $screens_ts "$(bound MAX_EXEMPT 9 10)")" "$(complete_body high)" "floor=high"
run_case "a bound added with none removed is high" "$(screens $screens_ts '+export const MAX_EXEMPT = 0;')" "$(complete_body high)" "floor=high"
run_case "a bound that is not a plain number is high" \
  "$(screens $screens_ts $'-export const MAX_EXEMPT = 0;\n+export const MAX_EXEMPT = Infinity;')" "$(complete_body high)" "floor=high"
run_case "a second assignment beside an unchanged number is high" \
  "$(screens $screens_ts "$(bound MAX_EXEMPT 0 0)"$'\n+MAX_EXEMPT = 5;')" "$(complete_body high)" "floor=high"
for opener in '/**/' '*/'; do
  run_case "a bound raised behind $opener is code, not a comment" \
    "$(screens $screens_ts $'+/*\n+'"$opener export const MAX_EXEMPT = 1;")" "$(complete_body high)" "floor=high"
done
run_case "a new SCREENS entry and a comment naming the bound set no floor" \
  "$(screens $screens_ts $'+  Bills: { path: "/bills", domains: ["bills"] },\n+ * Lowering MAX_EXEMPT proves it.')" "$(complete_body low)" "floor=low" "!problem="
for name in MAX_EXEMPT MAX_AXE_EXEMPT; do
  run_case "removing the assertion on $name is high" "$(screens $screens_test "-    expect(X.size).toBeLessThanOrEqual($name);")" "$(complete_body low)" \
    "floor=high" "removes a line that holds an exemption bound" "problem="
done
run_case "another edit to screens.test.ts sets no floor" \
  "$(screens $screens_test $'-  expect(a).toBe(1);\n+  expect(OVERFLOW_EXEMPT.size).toBeLessThanOrEqual(MAX_EXEMPT);')" "$(complete_body low)" "floor=low" "!problem="
for f in $screens_ts $screens_test; do
  run_case "$f with no patch is high" "$(files "$(file $f modified)")" "$(complete_body high)" "floor=high" "GitHub did not return"
done
run_case "moving screens.ts away is high" \
  "$(files "$(jq -n '{filename: "web/e2e/pairs/list.ts", previous_filename: "web/e2e/pairs/screens.ts", status: "renamed"}')")" "$(complete_body high)" "floor=high"

# Artboards: the maintainer approves them (ADR on the designer agent). Each case fails without the docs/design arm in floor_for.
run_case "a changed artboard declared low is a problem" \
  "$(files "$(file docs/design/homeowner/VoiceSheet.dc.html modified)")" "$(complete_body low)" \
  "floor=medium" "problem=the changed paths make this at least medium"

run_case "a new Revenue artboard declared medium is allowed" \
  "$(files "$(file docs/design/revenue/Plan.dc.html added)")" "$(complete_body medium)" \
  "floor=medium" "!problem="

run_case "the whole artboard folders count, README and CSS too" \
  "$(files "$(file docs/design/homeowner/README.md modified)")" "$(complete_body medium)" "floor=medium"
run_case "a Revenue stylesheet counts" \
  "$(files "$(file docs/design/revenue/revenue.css modified)")" "$(complete_body medium)" "floor=medium"

run_case "an artboard renamed out of its folder counts by its old name" \
  "$(files "$(jq -n '{filename: "docs/x.dc.html", previous_filename: "docs/design/homeowner/X.dc.html", status: "renamed"}')")" "$(complete_body medium)" \
  "floor=medium"

run_case "Bedrock's copy and a doc named design set no floor" \
  "$(files "$(file docs/design/bedrock/README.md modified)" "$(file docs/design.md modified)")" "$(complete_body low)" \
  "floor=low" "!problem="

# ### Diagrams: back-end and infrastructure pull requests draw what they change. Each case fails if the check is removed or loosened.
be="$(files "$(file backend/internal/chores/store.go modified)")"
need="problem=add a Mermaid diagram under ### Diagrams"
run_case "a backend change with no Diagrams section is a problem" "$be" "$(complete_body medium)" "$need"
run_case "an empty Diagrams section is a problem" "$be" "$(with_diagrams "$(complete_body medium)" "")" "$need"
run_case "a Diagrams section with only a hint comment is a problem" "$be" "$(with_diagrams "$(complete_body medium)" "<!-- draw it -->")" "$need"
run_case "an infra change with an empty Diagrams section is a problem" \
  "$(files "$(file infra/main.tf modified)")" "$(with_diagrams "$(complete_body high)" "")" "$need"
run_case "a Mermaid block passes" "$be" "$(with_diagrams "$(complete_body medium)" "$mermaid")" "!problem="
run_case "a Mermaid block under #### sub-headings passes" "$be" \
  "$(with_diagrams "$(complete_body medium)" "#### Before"$'\n'"$mermaid"$'\n#### After\n'"$mermaid")" "!problem="
run_case "No diagrams with a reason passes" "$be" "$(with_diagrams "$(complete_body medium)" "No diagrams: tests only.")" "!problem="
run_case "a bare No diagrams is a problem" "$be" "$(with_diagrams "$(complete_body medium)" "No diagrams:")" "$need"
run_case "prose with no fence and no phrase is a problem" "$be" "$(with_diagrams "$(complete_body medium)" "See the code.")" "$need"
run_case "a backend file renamed out of backend/ still needs Diagrams" \
  "$(files "$(jq -n '{filename: "docs/x.go", previous_filename: "backend/x.go", status: "renamed"}')")" "$(complete_body medium)" "$need"
run_case "a web-only change needs no Diagrams" "$web" "$(complete_body medium)" "!problem="
run_case "a docs-only change needs no Diagrams" "$(files "$(file docs/a.md added)")" "$(complete_body low)" "!problem="

if (( failures )); then echo "$failures failed"; exit 1; fi
echo "all passed"
