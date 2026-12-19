#!/usr/bin/env bash
# Tests merge-by-risk.sh (and claude-findings.sh, which it calls) with a stub gh that serves canned JSON and applies --jq itself,
# so the scripts' jq filters are tested too.
# Run: .github/scripts/merge-by-risk.test.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
fix=$(mktemp -d)
trap 'rm -rf "$fix"' EXIT
mkdir -p "$fix/bin"

cat >"$fix/bin/gh" <<'STUB'
#!/usr/bin/env bash
filter=.
args=("$@")
for ((i = 0; i < ${#args[@]}; i++)); do
  [[ "${args[i]}" == --jq ]] && filter="${args[i + 1]}"
done
serve() { jq -r "$filter" "$FIX/$1"; }
case "$*" in
  "pr merge"*) touch "$FIX/merged" ;;
  # A mergeable-only read serves the next answer from mergeable.txt (one per line), if present
  "pr view"*"--json mergeable "*) if [[ -s "$FIX/mergeable.txt" ]]; then head -n 1 "$FIX/mergeable.txt"; sed -i 1d "$FIX/mergeable.txt"; else serve pr.json; fi ;;
  "pr view"*) serve pr.json ;;
  "pr checks"*) serve checks.json ;;
  "api "*"/contents/backend/migrations"*) serve main-migrations.json ;;
  "api "*"/statuses/"*) touch "$FIX/status" ;;
  "api "*"/files"*) serve files.json ;;
  "api "*"/runs?"*) serve runs.json ;;
  "api "*"/comments"*) serve comments.json ;;
  "api "*"/reviews"*) serve reviews.json ;;
  "api graphql"*) serve threads.json ;;
  *) echo "stub gh: unexpected call: $*" >&2; exit 1 ;;
esac
STUB
chmod +x "$fix/bin/gh"

export PATH="$fix/bin:$PATH" MERGEABLE_WAIT=0 FIX="$fix" GITHUB_REPOSITORY=o/r AGENT_LOGIN=homeowner-agents MAINTAINER_LOGIN=maintainer
failures=0
head=abc123

body() { # body <tier>
  printf '## Why\nx\n## What changes\nx\n## Risk\n**Risk:** %s\nbecause\n### What can go wrong\nx\n## How it was tested\nx\n## How to revert\nx\n### Diagrams\nNo diagrams: a fixture\n' "$1"
}

# Defaults: a low-risk agent pull request, all green, clean review, no maintainer review
reset() {
  rm -f "$fix/merged" "$fix/mergeable.txt" "$fix/status"
  echo '[{"name":"0062_a.sql"},{"name":"0063_b.sql"},{"name":"migrations.go"}]' >"$fix/main-migrations.json"
  jq -n --arg b "$(body low)" --arg sha "$head" \
    '{state: "OPEN", author: {login: "homeowner-agents"}, baseRefName: "main", isDraft: false,
      labels: [{name: "review-addressed"}], headRefOid: $sha, mergeable: "MERGEABLE", title: "t", url: "u", body: $b}' >"$fix/pr.json"
  jq -n '[("backend-test", "web-typecheck", "web-e2e", "admin-typecheck", "infra-check", "bedrock-check", "revenue-check", "scripts-test", "ui-screenshots", "stale-mentions", "claude-review")
          | {name: ., bucket: "pass", startedAt: "2026-01-01T10:00:00Z"}]
        + [{name: "pr-risk", bucket: "cancel", startedAt: "2026-01-01T10:00:00Z"},
           {name: "pr-risk", bucket: "pass", startedAt: "2026-01-01T10:05:00Z"}]' >"$fix/checks.json"
  echo '[{"filename":"web/src/a.tsx","status":"modified"}]' >"$fix/files.json"
  echo '{"workflow_runs":[{"conclusion":"success","created_at":"2026-01-01T10:00:00Z"}]}' >"$fix/runs.json"
  echo '[{"user":{"login":"claude[bot]"},"in_reply_to_id":null,"created_at":"2026-01-01T09:00:00Z","id":1}]' >"$fix/comments.json"
  echo '[]' >"$fix/reviews.json"
  # One resolved Claude thread and one open thread started by the maintainer: neither blocks
  echo '{"data":{"repository":{"pullRequest":{"reviewThreads":{"nodes":[
    {"isResolved":true,"comments":{"nodes":[{"author":{"login":"claude"}}]}},
    {"isResolved":false,"comments":{"nodes":[{"author":{"login":"maintainer"}}]}}]}}}}}' >"$fix/threads.json"
}

set_tier() { jq --arg b "$(body "$1")" '.body = $b' "$fix/pr.json" >"$fix/t" && mv "$fix/t" "$fix/pr.json"; }
review() { # review <state> <sha>...
  local r='[]'
  while (( $# )); do r=$(jq --arg s "$1" --arg c "$2" '. + [{user: {login: "maintainer"}, state: $s, commit_id: $c}]' <<<"$r"); shift 2; done
  echo "$r" >"$fix/reviews.json"
}

expect() { # expect merged|kept <name>
  local out; out=$("$here/merge-by-risk.sh" 7 2>&1) || true
  local got=kept; [[ -e "$fix/merged" ]] && got=merged
  if [[ "$got" == "$1" ]]; then echo "ok   $2${VERBOSE:+ ($(tail -n 1 <<<"$out"))}"; else echo "FAIL $2: expected $1, got $got"; echo "$out"; failures=$((failures + 1)); fi
}

reset; expect merged "low, all green, clean review merges (a superseded cancelled run does not block)"
reset; set_tier medium; expect kept "medium without an approval"
reset; set_tier medium; review APPROVED old; expect kept "medium approved on an older commit"
reset; set_tier medium; review APPROVED "$head"; expect merged "medium approved on the head commit"
reset; review APPROVED "$head" CHANGES_REQUESTED "$head"; expect kept "changes requested after an approval"
reset; set_tier medium; review APPROVED "$head" DISMISSED "$head"; expect kept "medium whose approval was dismissed"
reset; jq 'map(select(.name == "pr-risk"))' "$fix/checks.json" >"$fix/t" && mv "$fix/t" "$fix/checks.json"; expect kept "only pr-risk has run so far"
reset; echo '[{"name":"web-e2e","bucket":"fail","startedAt":"2026-01-01T10:00:00Z"}]' >"$fix/checks.json"; expect kept "one failing check"
reset; echo '[{"name":"web-e2e","bucket":"pending","startedAt":"2026-01-01T10:00:00Z"}]' >"$fix/checks.json"; expect kept "one pending check"
reset; echo '[{"name":"web-e2e","bucket":"pass","startedAt":"2026-01-01T10:00:00Z"},{"name":"web-e2e","bucket":"pending","startedAt":"0001-01-01T00:00:00Z"}]' >"$fix/checks.json"; expect kept "a queued re-run of a passing check"
reset; echo '[{"user":{"login":"claude[bot]"},"in_reply_to_id":null,"created_at":"2026-01-01T10:01:00Z","id":2}]' >"$fix/comments.json"; expect kept "a Claude finding after the review started"
reset; echo '[{"user":{"login":"claude[bot]"},"in_reply_to_id":1,"created_at":"2026-01-01T10:01:00Z","id":2},{"user":{"login":"maintainer"},"in_reply_to_id":null,"created_at":"2026-01-01T10:01:00Z","id":3}]' >"$fix/comments.json"; expect merged "replies and the maintainer's comments are not findings"
reset; echo '{"workflow_runs":[]}' >"$fix/runs.json"; expect kept "no review of the head commit"
reset; jq '.data.repository.pullRequest.reviewThreads.nodes += [{isResolved: false, comments: {nodes: [{author: {login: "claude"}}]}}]' "$fix/threads.json" >"$fix/t" && mv "$fix/t" "$fix/threads.json"
expect kept "an older Claude finding is still unresolved, though the latest run is clean"
reset; jq '.data.repository.pullRequest.reviewThreads.pageInfo = {hasNextPage: true}' "$fix/threads.json" >"$fix/t" && mv "$fix/t" "$fix/threads.json"
expect kept "more than 100 review threads fails closed"
reset; jq '.data.repository.pullRequest.reviewThreads.pageInfo = {hasNextPage: true}' "$fix/threads.json" >"$fix/t" && mv "$fix/t" "$fix/threads.json"
if "$here/merge-by-risk.sh" 7 >"$fix/out" 2>&1 || ! grep "review threads could not be read" "$fix/out" >/dev/null; then
  echo "FAIL more than 100 review threads is an error, not a count"; cat "$fix/out"; failures=$((failures + 1))
else echo "ok   more than 100 review threads is an error, not a count"; fi
reset; set_tier high; expect kept "high"
reset; jq '.mergeable = "UNKNOWN"' "$fix/pr.json" >"$fix/t" && mv "$fix/t" "$fix/pr.json"; printf 'UNKNOWN\nMERGEABLE\n' >"$fix/mergeable.txt"
expect merged "mergeable is UNKNOWN at first, then MERGEABLE"
reset; jq '.mergeable = "UNKNOWN"' "$fix/pr.json" >"$fix/t" && mv "$fix/t" "$fix/pr.json"; printf 'UNKNOWN\n%.0s' 1 2 3 4 5 >"$fix/mergeable.txt"
expect kept "mergeable stays UNKNOWN"
reset; jq '.mergeable = "CONFLICTING"' "$fix/pr.json" >"$fix/t" && mv "$fix/t" "$fix/pr.json"; expect kept "a conflict"
reset; echo '[{"filename":".github/workflows/x.yml","status":"modified"}]' >"$fix/files.json"; expect kept "pr-risk reports a problem (low on a workflow)"
reset; jq '.author.login = "maintainer"' "$fix/pr.json" >"$fix/t" && mv "$fix/t" "$fix/pr.json"; expect kept "the maintainer's own pull request"
reset; jq '.labels += [{name: "needs-human"}]' "$fix/pr.json" >"$fix/t" && mv "$fix/t" "$fix/pr.json"; expect kept "labelled needs-human"

# A new migration must be numbered above main's newest (0063 here)
# A new migration is at least medium, so the merging rows are approved
addmig() { echo "[{\"filename\":\"backend/migrations/$1\",\"status\":\"added\",\"patch\":\"+CREATE TABLE t (id int);\"}]" >"$fix/files.json"; }
reset; set_tier medium; review APPROVED "$head"; addmig 0063_x.sql; expect kept "a migration numbered equal to main's newest"
reset; addmig 0063_x.sql; "$here/merge-by-risk.sh" 7 2>&1 | grep -q 'migration 0063' && echo "ok   the clash message names the number" || { echo "FAIL the clash message should name 0063"; failures=$((failures + 1)); }
reset; set_tier medium; review APPROVED "$head"; addmig 0061_x.sql; expect kept "a migration numbered below main's newest"
reset; set_tier medium; review APPROVED "$head"; addmig 0064_x.sql; expect merged "a migration numbered above main's newest"
reset; echo '[{"filename":"backend/internal/x.go","status":"modified"}]' >"$fix/files.json"; expect merged "a pull request with no migration"
mig() { reset; set_tier high; echo "[{\"filename\":\"backend/migrations/$1\",\"status\":\"$2\"}]" >"$fix/files.json"; "$here/merge-by-risk.sh" 7 2>&1 | grep -q "not above" && echo clash || echo clear; }
# high tier keeps both rows unmerged, so they read the clash message instead of the outcome
[ "$(mig 0063_y.sql renamed)" = clash ] && echo "ok   a renamed migration equal to main's newest" || { echo "FAIL a renamed migration should clash"; failures=$((failures + 1)); }
[ "$(mig 0050_x.sql modified)" = clear ] && echo "ok   a modified old migration is not a new number" || { echo "FAIL a modified migration should not clash"; failures=$((failures + 1)); }
reset; echo '[{"name":"0009_a.sql"}]' >"$fix/main-migrations.json"; set_tier medium; review APPROVED "$head"; addmig 0010_x.sql; expect merged "leading zeros compare as base 10"
reset; echo 'not json' >"$fix/main-migrations.json"; addmig 0064_x.sql; expect kept "main's migrations unreadable"
reset; echo 'not json' >"$fix/main-migrations.json"; addmig 0064_x.sql
if "$here/merge-by-risk.sh" 7 >/dev/null 2>&1; then echo "FAIL unreadable main should fail the run"; failures=$((failures + 1)); else echo "ok   unreadable main fails the run"; fi
reset; set_tier high; addmig 0063_x.sql; expect kept "high with a clash"
[[ -e "$fix/status" ]] && echo "ok   a clash posts the migration-order status" || { echo "FAIL a clash should post the migration-order status"; failures=$((failures + 1)); }
reset; set_tier medium; review APPROVED "$head"; addmig 0064_x.sql; expect merged "no clash"
[[ ! -e "$fix/status" ]] && echo "ok   no clash posts no status" || { echo "FAIL no status without a clash"; failures=$((failures + 1)); }

# A required check whose paths did not change reports as skipped, which counts as passed
setb() { # setb <check> <bucket>: change one check's bucket
  jq --arg n "$1" --arg b "$2" 'map(if .name == $n then .bucket = $b else . end)' "$fix/checks.json" >"$fix/t" && mv "$fix/t" "$fix/checks.json"
}
reset; setb backend-test skipping; expect merged "a required check skipped counts as passed"
reset; for c in backend-test web-typecheck web-e2e admin-typecheck infra-check bedrock-check revenue-check scripts-test; do setb "$c" skipping; done; expect merged "every path-gated required check skipped"
reset; setb backend-test skipping; setb web-e2e fail; expect kept "a skipped required check beside a failed one"
reset; setb backend-test skipping; setb web-e2e pending; expect kept "a skipped required check beside a pending one"
reset; setb backend-test skipping; jq '. + [{name: "backend-test-changes", bucket: "fail", startedAt: "2026-01-01T10:00:00Z"}]' "$fix/checks.json" >"$fix/t" && mv "$fix/t" "$fix/checks.json"
expect kept "its changes job failed while the check shows skipped"
reset; jq 'map(select(.name != "revenue-check"))' "$fix/checks.json" >"$fix/t" && mv "$fix/t" "$fix/checks.json"; expect kept "a required check that never reported"

reset; echo 'not json' >"$fix/runs.json"; expect kept "an API error skips the pull request instead of stopping"
reset; echo 'not json' >"$fix/runs.json"
if "$here/merge-by-risk.sh" 7 7 >"$fix/out" 2>&1; then
  echo "FAIL an API error should fail the run"; failures=$((failures + 1))
elif [[ $(grep -c '::warning::#7' "$fix/out") -ne 2 ]]; then
  echo "FAIL the sweep should go on after an error"; cat "$fix/out"; failures=$((failures + 1))
else echo "ok   an API error fails the run after sweeping every pull request"; fi
reset; if "$here/merge-by-risk.sh" 7 >/dev/null 2>&1; then echo "ok   a merge exits 0"; else echo "FAIL a merge should exit 0"; failures=$((failures + 1)); fi
reset; set_tier high; if "$here/merge-by-risk.sh" 7 >/dev/null 2>&1; then echo "ok   a gate not met exits 0"; else echo "FAIL a gate not met should exit 0"; failures=$((failures + 1)); fi

# The names merge-by-risk depends on must exist, or it waits forever or never wakes, and the
# workflow of every required check must wake it
workflows="$here/../workflows"
triggers=$(sed -n 's/^ *workflows: \[\(.*\)\]$/\1/p' "$workflows/merge-by-risk.yml" | tr ',' '\n' | sed 's/^ *"//; s/" *$//')
for name in $(sed -n 's/^required_checks=(\(.*\))$/\1/p' "$here/merge-by-risk.sh"); do
  file=$(grep -lE "^  $name:\$|^    name: $name\$" "$workflows"/*.yml | head -n 1 || true)
  if [[ -z "$file" ]]; then echo "FAIL required check $name is not a job in .github/workflows"; failures=$((failures + 1)); continue; fi
  wf=$(sed -n 's/^name: *//p' "$file" | head -n 1)
  if grep -qxF "$wf" <<<"$triggers"; then echo "ok   required check $name runs in \"$wf\", which wakes the merger"
  else echo "FAIL required check $name runs in \"$wf\", which is missing from merge-by-risk.yml's workflows list"; failures=$((failures + 1)); fi
done
while read -r wf; do
  if grep -qxF "name: $wf" "$workflows"/*.yml; then echo "ok   trigger workflow \"$wf\" exists"
  else echo "FAIL merge-by-risk.yml waits on a workflow named \"$wf\" that does not exist"; failures=$((failures + 1)); fi
done <<<"$triggers"

# A required check behind a workflow-level path filter never reports on a pull request that misses
# its paths, so it would wait forever: required checks skip with a changes job instead
visited=0
for name in $(sed -n 's/^required_checks=(\(.*\))$/\1/p' "$here/merge-by-risk.sh"); do
  file=$(grep -lE "^  $name:\$|^    name: $name\$" "$workflows"/*.yml | head -n 1 || true)
  [[ -n "$file" ]] || continue
  visited=$((visited + 1))
  if sed -n '/^on:/,/^[a-z]/p' "$file" | grep -qE '^ +paths(-ignore)?:'; then
    echo "FAIL required check $name is behind a paths filter in $(basename "$file")"; failures=$((failures + 1))
  else echo "ok   required check $name has no paths filter"; fi
done
if (( visited < 7 )); then echo "FAIL the paths-filter loop visited only $visited workflows"; failures=$((failures + 1)); fi

if (( failures )); then echo "$failures failed"; exit 1; fi
echo "all passed"
