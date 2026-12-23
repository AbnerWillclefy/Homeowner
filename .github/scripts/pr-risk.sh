#!/usr/bin/env bash
# Reads a pull request's declared risk tier and checks its description.
# Usage: pr-risk.sh <pr-number>   (needs GH_TOKEN and GITHUB_REPOSITORY; tested in pr-risk.test.sh)
#
# Prints key=value lines:
#   declared=low|medium|high|none   the tier the description states
#   floor=low|medium|high           the lowest tier the changed paths allow
#   effective=low|medium|high       the higher of the two
#   reason=<text>                   why the floor is what it is (one line each)
#   problem=<text>                  what the description is missing (one line each)
# A pull request that changes backend/ or infra/ also needs a Mermaid block, or the line "No diagrams: <why>",
# under ### Diagrams.
# Every "- [ ]" line under ## Acceptance criteria needs "not checked: <why>".
# The tiers are explained in docs/agents/pr-risk.md; floor_for below is the only list of path floors.
set -euo pipefail

pr="$1"
repo="${GITHUB_REPOSITORY:?}"

rank() { case "$1" in low) echo 1 ;; medium) echo 2 ;; high) echo 3 ;; *) echo 0 ;; esac; }
max_tier() { if (( $(rank "$1") >= $(rank "$2") )); then echo "$1"; else echo "$2"; fi; }

# --- Floor: the changed paths set the lowest allowed tier -------------------

# Matched against all added lines joined into one, so a statement split over lines still counts
destructive_sql='\b(drop|rename|truncate)\b|\bdelete[[:space:]]+from\b|\bupdate\b[^;]*\bset\b|\balter[[:space:]]+(column[[:space:]]+)?[a-z_"]+[[:space:]]+(set[[:space:]]+(data[[:space:]]+)?)?type\b|\bset[[:space:]]+not[[:space:]]+null\b'

# Whether a migration's patch adds SQL that drops, renames or rewrites data. Reads only the Up
# migration (goose's Down undoes it, so it always drops) and ignores SQL comments.
adds_destructive_sql() {
  sed -n 's/^+//p' <<<"$1" | sed '/^--[[:space:]]*+goose[[:space:]]\{1,\}Down/,$d' | sed 's/--.*//' \
    | tr '\n' ' ' | grep -iE "$destructive_sql" >/dev/null  # no grep -q: an early exit breaks the pipe
}

# Whether a patch of screens.ts touches an exemption bound in any way but one number replacing a larger or equal one.
# Comment lines may name it.
raises_bound() {
  local name lines old new
  for name in MAX_EXEMPT MAX_AXE_EXEMPT; do
    lines=$(grep -E '^[-+]' <<<"$1" | grep -vE '^[-+][[:space:]]*(//|\*[[:space:]])' | grep -w "$name" || true)
    [[ -n "$lines" ]] || continue
    old=$(sed -nE "s/^-export const $name = ([0-9]+);$/\1/p" <<<"$lines")
    new=$(sed -nE "s/^\+export const $name = ([0-9]+);$/\1/p" <<<"$lines")
    [[ "$old" =~ ^[0-9]+$ && "$new" =~ ^[0-9]+$ ]] && (( $(grep -c . <<<"$lines") == 2 && new <= old )) || return 0
  done
  return 1
}

# floor_for <status> <path> <patch>: prints "<tier><TAB><reason>" when the path sets a floor
floor_for() {
  local status="$1" file="$2" patch="$3"
  case "$file" in
    .github/*)           printf 'high\t%s changes CI, deploys or the pipeline\n' "$file" ;;
    .claude/*|CLAUDE.md|*/CLAUDE.md|AGENTS.md|REVIEW.md)
                         printf 'high\t%s changes how the agents work\n' "$file" ;;
    infra/*)             printf 'high\t%s changes AWS infrastructure\n' "$file" ;;
    scripts/*)           printf 'high\t%s changes an operations script\n' "$file" ;;
    backend/internal/platform/auth/*|backend/internal/identity/*|backend/internal/users/*|backend/internal/invites/*|\
    backend/internal/server/auth.go|backend/internal/server/cors.go|web/src/domains/auth/*|revenue/src/auth/*|shared/auth/*|\
    web/src/app/components/AuthProvider.tsx|web/src/app/components/SessionProvider.tsx|web/src/shared/api/http.ts)
                         printf 'high\t%s changes sign-in, accounts, invites or who may do what\n' "$file" ;;
    # The screen checks' exemption lists only shrink (#1322), so these two sit above the test exemption
    web/e2e/pairs/screens.ts|web/e2e/pairs/screens.test.ts)
      if [[ -z "$patch" ]]; then
        printf 'high\t%s holds an exemption bound and GitHub did not return its diff, so it cannot be checked\n' "$file"
      # shortcut: a .skip or .todo on the exemption tests is not caught, catch it if a list ever grows that way
      elif [[ "$file" == *.test.ts ]]; then
        if grep -E '^-.*MAX_(AXE_)?EXEMPT' <<<"$patch" >/dev/null; then
          printf 'high\t%s removes a line that holds an exemption bound\n' "$file"
        fi
      elif raises_bound "$patch"; then
        printf 'high\t%s raises an exemption bound (OVERFLOW_EXEMPT and AXE_EXEMPT only shrink)\n' "$file"
      fi ;;
    # Tests change no behaviour a Resident sees; below the protected paths, which have no exemption
    *_test.go|*.test.ts|*.test.tsx|web/e2e/*) ;;
    backend/migrations/*.sql)
      if [[ "$status" != added ]]; then
        printf 'high\t%s edits a migration that may already have run\n' "$file"
      elif [[ -z "$patch" ]]; then
        # GitHub leaves out the patch of a large diff: fail closed
        printf 'high\t%s is a migration whose diff GitHub did not return, so it cannot be checked\n' "$file"
      elif adds_destructive_sql "$patch"; then
        printf 'high\t%s drops, renames or rewrites existing data\n' "$file"
      else
        printf 'medium\t%s adds a migration\n' "$file"
      fi ;;
    backend/migrations/*) printf 'high\t%s changes which migrations run or how\n' "$file" ;;
    backend/internal/allocation/*|backend/internal/llmalloc/*)
                         printf 'medium\t%s changes the allocator or its referee (ADR 0004)\n' "$file" ;;
    backend/cmd/*|backend/internal/platform/*|backend/internal/server/*|backend/Dockerfile|docker-compose.yml)
                         printf 'medium\t%s changes how the API starts or is wired\n' "$file" ;;
    package.json|package-lock.json|*/go.mod|*/go.sum|*/package.json|*/package-lock.json)
                         printf 'medium\t%s changes dependencies\n' "$file" ;;
    docs/design/homeowner/*|docs/design/revenue/*)
                         printf 'medium\t%s changes an artboard, which the maintainer approves\n' "$file" ;;
    web/src/sw.ts|web/src/sw/*|web/vite.config.ts|revenue/src/sw.ts|revenue/src/sw/*|revenue/vite.config.ts)
                         printf 'medium\t%s changes the service worker or build, which stay cached on phones\n' "$file" ;;
  esac
}

floor=low
touches_backend=false
reasons=()
files=$(gh api "repos/$repo/pulls/$pr/files" --paginate --jq '.[]' | jq -s .)

# A rename is judged by both names, so moving a protected file out of its folder still counts
while IFS=$'\t' read -r status file; do
  patch=''
  [[ "$file" == backend/* || "$file" == infra/* ]] && touches_backend=true
  [[ "$file" == backend/migrations/* || "$file" == web/e2e/pairs/screens*.ts ]] && patch=$(jq -r --arg f "$file" '.[] | select(.filename == $f) | .patch // ""' <<<"$files")
  while IFS=$'\t' read -r tier reason; do
    floor=$(max_tier "$floor" "$tier")
    reasons+=("$tier: $reason")
  done < <(floor_for "$status" "$file" "$patch")
done < <(jq -r '.[] | [.status, .filename], (select(.previous_filename) | [.status, .previous_filename]) | @tsv' <<<"$files")

# --- Declared tier and description -----------------------------------------

# HTML comments are the template's hints, not content
body=$(gh pr view "$pr" -R "$repo" --json body --jq .body | tr -d '\r' | perl -0pe 's/<!--.*?-->//gs')

declared=$(grep -m1 -oiE '^\*\*Risk:\*\*[[:space:]]*(low|medium|high)\b' <<<"$body" \
  | grep -oiE '(low|medium|high)$' | tr '[:upper:]' '[:lower:]' || true)
declared="${declared:-none}"

# Prints the text under "## <name>" or "### <name>", up to the next heading.
# Stops at headings of level 1 to 3 only, so #### Before / #### After can sit inside a section
section() { awk -v h="$1" '/^(#|##|###)([^#]|$)/ { inside = ($0 ~ "^###? *" h " *$"); next } inside' <<<"$body"; }
filled() { grep -q '[^[:space:]]' <<<"$1"; }

problems=()
[[ "$declared" == none ]] && problems+=("state the tier on its own line under ## Risk, as **Risk:** low, medium or high")
for name in "Why" "What changes" "What can go wrong" "How it was tested" "How to revert"; do
  filled "$(section "$name")" || problems+=("fill in the \"$name\" section")
done
filled "$(section "Risk" | grep -viE '^\*\*Risk:\*\*')" \
  || problems+=("explain under ## Risk why the change is this tier")

# Back-end and infrastructure changes show what they change. The exemption is a fixed phrase, or any text would pass.
if [[ "$touches_backend" == true ]]; then
  diagrams=$(section "Diagrams")
  if ! grep -iE '^ *```mermaid' <<<"$diagrams" >/dev/null && ! grep -E '^No diagrams:[[:space:]]*[^[:space:]]' <<<"$diagrams" >/dev/null; then
    problems+=("add a Mermaid diagram under ### Diagrams, or one line \"No diagrams: <why>\" (docs/agents/pr-risk.md)")
  fi
fi

# The app matches its artboard; a gap is decided in the epic's refinement, never left "partly" in a pull request (#939).
# No grep -q: it exits at the first match, and the SIGPIPE of the grep before it would fail the pipe under pipefail.
if section "Acceptance criteria" | grep -iE 'artboard' | grep -iE '\b(partly|partially|not built|not met|differs?)\b' >/dev/null; then
  problems+=("meet every artboard criterion in full: match the artboard, or take the gap to the epic's refinement and change the ticket")
fi

# An unticked criterion says why in one fixed phrase, or any text would pass (#1320)
while IFS= read -r criterion; do
  problems+=("check or explain the acceptance criterion \"${criterion:0:80}\": tick it, or end the line with \"not checked: <why>\"")
done < <(section "Acceptance criteria" | grep -E '^[[:space:]]*[-*][[:space:]]+\[ \]' \
  | grep -viE 'not checked:[[:space:]]*[^[:space:]]' | sed -E 's/^[^]]*\][[:space:]]*//')

effective=$(max_tier "${declared/none/low}" "$floor")
if [[ "$declared" != none ]] && (( $(rank "$declared") < $(rank "$floor") )); then
  problems+=("the changed paths make this at least $floor risk, but the description says $declared")
fi

echo "declared=$declared"
echo "floor=$floor"
echo "effective=$effective"
for r in "${reasons[@]+"${reasons[@]}"}"; do echo "reason=$r"; done
for p in "${problems[@]+"${problems[@]}"}"; do echo "problem=$p"; done
