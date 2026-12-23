#!/usr/bin/env bash
# Tests review-outcomes.sh with a stub gh that serves canned JSON and applies --jq itself.
# Run: .github/scripts/review-outcomes.test.sh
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
  "pr list"*) jq -r "$filter" "$FIX/prs.json" ;;
  "api graphql"*"pr=7"*) jq -r "$filter" "$FIX/threads-7.json" ;;
  "api graphql"*"pr="[89]*) echo '[]' ;;
  *) echo "stub gh: unexpected call: $*" >&2; exit 1 ;;
esac
STUB
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" FIX="$tmp" GITHUB_REPOSITORY=o/r
failures=0

# comment <author> <body> <createdAt> <commit>
comment() { jq -n --arg a "$1" --arg b "$2" --arg t "$3" --arg c "$4" \
  '{author: {login: $a}, body: $b, createdAt: $t, originalCommit: {oid: $c}}'; }
# thread <path> <comment-json>...
thread() { local path="$1"; shift; jq -n --arg p "$path" '{path: $p, comments: {nodes: $ARGS.positional}}' --jsonargs "$@"; }

# 7 is reviewed in W45 and merged in W46; 8 (W46) and 9 (W45) merged with no comments
jq -n '[{number: 7, mergedAt: "2026-11-09T10:00:00Z"}, {number: 8, mergedAt: "2026-11-10T10:00:00Z"},
        {number: 9, mergedAt: "2026-11-05T10:00:00Z"}]' >"$tmp/prs.json"
jq -n '{data: {repository: {pullRequest: {reviewThreads: {pageInfo: {hasNextPage: false}, nodes: $ARGS.positional}}}}}' --jsonargs \
  "$(thread backend/a.go "$(comment claude '**[Finding] (correctness) Nil map write**' 2026-11-02T10:00:00Z c1)")" \
  "$(thread web/src/b.tsx "$(comment claude '**[Suggestion] (tests) No test for the empty list**' 2026-11-02T10:01:00Z c1)" \
     "$(comment homeowner-agents 'Rejected: the empty list is covered by b.test.tsx.' 2026-11-02T11:00:00Z c1)")" \
  "$(thread backend/c.go "$(comment claude '**[Finding] (security) Token logged**' 2026-11-03T10:00:00Z c2)")" \
  "$(thread revenue/src/domains/plan/e.tsx "$(comment claude '**[Finding] (tests) Branch without a test**' 2026-11-03T10:01:00Z c2)")" \
  "$(thread docs/x.md "$(comment claude 'Old thermo-nuclear comment without a kind' 2026-11-02T10:02:00Z c1)")" \
  "$(thread docs/r.md "$(comment claude '**[Finding] (docs) README is stale**' 2026-11-02T10:04:00Z c1)" \
     "$(comment homeowner-agents '**Backend Engineer:** Fixed: the README now says so.' 2026-11-02T11:00:00Z c1)")" \
  "$(thread web/f.tsx "$(comment claude '**[Finding] (naming) Name is vague**' 2026-11-02T10:05:00Z c1)" \
     "$(comment homeowner-agents '**Backend Engineer:** Fixedness is a non-goal here; keeping the name.' 2026-11-02T11:00:00Z c1)")" \
  "$(thread web/g.tsx "$(comment claude '**[Finding] (design) Toggle differs from artboard**' 2026-11-02T10:06:00Z c1)" \
     "$(comment homeowner-agents "**Frontend Engineer:** Returned to the epic's refinement: the toggle needs an endpoint." 2026-11-02T11:00:00Z c1)")" \
  "$(thread web/h.tsx "$(comment claude '**[Finding] (lint) Unused import**' 2026-11-02T10:07:00Z c1)" \
     "$(comment homeowner-agents 'fixed in abc123' 2026-11-02T11:00:00Z c1)")" \
  "$(thread web/d.ts "$(comment maintainer 'A human thread' 2026-11-02T10:03:00Z c1)")" \
  >"$tmp/threads-7.json"

out=$("$here/review-outcomes.sh" threads 2026-10-08)

check() { # check <name> <jq expression that must be true>
  if jq -e "$2" <<<"$out" >/dev/null; then echo "ok   $1"; else echo "FAIL $1"; echo "$out"; failures=$((failures + 1)); fi
}
check "keeps only pr-review comments by Claude" 'length == 8'
check "a comment with no reply is accepted" '.[0] | .outcome == "accepted" and .kind == "Finding" and .category == "correctness"'
check "a reply from anyone but Claude is a rejection, with its reason" '.[1] | .outcome == "rejected" and (.reply | startswith("Rejected:"))'
check "the area is the top folder" '[.[].area] == ["backend", "web", "other", "web", "web", "web", "backend", "revenue"]'
check "only the first review commit is the first round" '[.[].first_round] == [true, true, true, true, true, true, false, false]'
check "a Fixed reply after a role prefix is accepted" '.[] | select(.category == "docs") | .outcome == "accepted"'
check "a lowercase fixed reply is accepted" '.[] | select(.category == "lint") | .outcome == "accepted"'
check "a reply returning to refinement is deferred" '.[] | select(.category == "design") | .outcome == "deferred"'
check "a word that only starts with Fixed is rejected" '.[] | select(.category == "naming") | .outcome == "rejected"'

prs=$("$here/review-outcomes.sh" prs 2026-10-08)
out=$prs
check "prs lists every merged pull request with the ISO week of its merge" \
  '. == [{pr: 7, week: "2026-W46"}, {pr: 8, week: "2026-W46"}, {pr: 9, week: "2026-W45"}]'

"$here/review-outcomes.sh" threads 2026-10-08 >"$tmp/out.json"
echo "$prs" >"$tmp/merged.json"
out=$("$here/review-outcomes.sh" summary "$tmp/merged.json" <"$tmp/out.json")
check "the summary counts first-round outcomes in the week of the merge, not of the comment" \
  '[.[] | select(.week == "2026-W46") | [.category, .accepted, .rejected, .deferred]]
   == [["correctness", 1, 0, 0], ["design", 0, 0, 1], ["docs", 1, 0, 0], ["lint", 1, 0, 0], ["naming", 0, 1, 0], ["tests", 0, 1, 0]]'
check "a pull request with no findings counts in merged" '[.[] | select(.week == "2026-W46") | .merged] == [2, 2, 2, 2, 2, 2]'
check "a week with merges and no findings has a zero row per category" \
  '[.[] | select(.week == "2026-W45") | [.merged, .accepted, .rejected, .deferred]] == [range(6) | [1, 0, 0, 0]]'

[[ $failures -eq 0 ]] && echo "all passed" || { echo "$failures failed"; exit 1; }
