#!/usr/bin/env bash
# What became of Claude's review comments on recently merged pull requests, for the weekly
# review-lessons job. Only pr-review comments count: their title starts with a kind and a category,
# "**[Finding] (correctness) ...". No reply is accepted. A reply (after its
# "**Role:**" prefix) starting "Fixed" is accepted, one starting "Returned to the epic's refinement" is
# deferred, and any other reply, from anyone but Claude, is a rejection.
#
# Usage:
#   review-outcomes.sh threads <since YYYY-MM-DD>   JSON array, one entry per comment
#   review-outcomes.sh prs <since YYYY-MM-DD>       JSON array, every merged pull request with the ISO week of its merge
#   review-outcomes.sh summary prs.json < threads.json   first-round outcomes per merge week and category, with the pull requests merged
# (threads and prs need GH_TOKEN and GITHUB_REPOSITORY)
set -euo pipefail

# shortcut: reads at most 1000 pull requests, GitHub's search cap; shorten the window past that
merged_since() {
  gh pr list -R "$GITHUB_REPOSITORY" --state merged --search "merged:>=$1" --limit 1000 --json number,mergedAt --jq "$2"
}

prs() {
  merged_since "$1" '[.[] | {pr: .number, week: (.mergedAt | fromdateiso8601 | strftime("%G-W%V"))}]'
}

threads() {
  local since="$1" pr merged
  merged_since "$since" '.[] | "\(.number) \(.mergedAt)"' |
  while read -r pr merged; do
    # shortcut: reads the first 100 threads and 20 comments each, enough for one review's comments
    gh api graphql -F owner="${GITHUB_REPOSITORY%%/*}" -F name="${GITHUB_REPOSITORY#*/}" -F pr="$pr" -f query='
      query($owner: String!, $name: String!, $pr: Int!) {
        repository(owner: $owner, name: $name) {
          pullRequest(number: $pr) {
            reviewThreads(first: 100) {
              nodes { path comments(first: 20) { nodes { author { login } body createdAt originalCommit { oid } } } }
            }
          }
        }
      }' --jq '.data.repository.pullRequest.reviewThreads.nodes' |
    jq --argjson pr "$pr" --arg merged "$merged" '
      def claude: test("^claude(\\[bot\\])?$");
      [.[] | .comments.nodes as $c
       | select($c[0].author.login | claude)
       | ($c[0].body | capture("^\\*\\*\\[(?<kind>Finding|Suggestion|Question)\\] \\((?<category>[a-z-]+)\\) (?<title>[^*]+)\\*\\*")) as $t
       | {pr: $pr, merged: $merged, path, created: $c[0].createdAt, commit: $c[0].originalCommit.oid,
          kind: $t.kind, category: $t.category, title: $t.title,
          reply: ([$c[1:][] | select(.author.login | claude | not) | .body] | first)}]
      | sort_by(.created)
      | (.[0].commit) as $first
      | map(. + {
          outcome: (if .reply == null then "accepted"
                    else (.reply | sub("^\\*\\*[^*]+:\\*\\*\\s*"; "")) as $r
                    | if ($r | test("^fixed\\b"; "i")) then "accepted"
                      elif ($r | test("^returned to the epic.?s refinement"; "i")) then "deferred"
                      else "rejected" end end),
          first_round: (.commit == $first),
          area: (.path | split("/")[0] | if IN("backend", "web", "admin", "infra", "revenue") then . else "other" end)})
      | .[]'
  done | jq -s .
}

# Every merge week gets a row for every category, zeros included, so a week without findings still counts
summary() {
  jq --slurpfile prs "$1" '
    map(select(.first_round)) as $found
    | ($found | map(.category) | unique) as $categories
    | [$prs[0] | group_by(.week)[] | map(.pr) as $merged | .[0].week as $week
       | $categories[] as $category
       | ($found | map(select(.category == $category and (.pr | IN($merged[]))))) as $f
       | {week: $week, category: $category, merged: ($merged | length),
          accepted: $f | map(select(.outcome == "accepted")) | length,
          rejected: $f | map(select(.outcome == "rejected")) | length,
          deferred: $f | map(select(.outcome == "deferred")) | length}]'
}

case "${1:-}" in
  threads) threads "$2" ;;
  prs) prs "$2" ;;
  summary) summary "$2" ;;
  *) sed -n '9,12p' "$0" >&2; exit 2 ;;
esac
