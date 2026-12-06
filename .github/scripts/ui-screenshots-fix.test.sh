#!/usr/bin/env bash
# Tests ui-screenshots-fix.sh with a stub gh that serves canned JSON, applies --jq itself and records each write.
# Run: .github/scripts/ui-screenshots-fix.test.sh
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
  "pr edit"*) echo "edit ${*:3}" >>"$FIX/calls"; echo https://github.com/o/r/pull/7 ;;
  "pr comment"*) echo "comment $*" >>"$FIX/calls"; echo https://github.com/o/r/pull/7#issuecomment-1 ;;
  "label create"*) echo "label ${*:3}" >>"$FIX/calls" ;;
  "pr view"*) serve pr.json ;;
  "api "*"/check-runs"*) serve checks.json ;;
  "api "*"/jobs"*) serve jobs.json ;;
  *) echo "stub gh: unexpected call: $*" >&2; exit 1 ;;
esac
STUB
chmod +x "$fix/bin/gh"

export PATH="$fix/bin:$PATH" FIX="$fix" GITHUB_REPOSITORY=o/r
failures=0
head=abc123

reset() { # reset [labels...]: an agent pull request, its spacing step failed
  : >"$fix/calls"
  local l; l=$(printf '%s\n' "$@" | jq -R '{name: .}' | jq -s .)
  jq -n --argjson l "$l" --arg sha "$head" '{author: {login: "homeowner-agents"}, headRefOid: $sha, labels: $l}' >"$fix/pr.json"
  failed "Check the added spacing classes are on the 8px grid"
  echo '{"check_runs":[]}' >"$fix/checks.json"
}
failed() { # failed <step name>, or nothing for a run with no failed step
  jq -n --arg n "${1:-}" '{jobs: [{steps: [{name: "ok", conclusion: "success"}] + (if $n == "" then [] else [{name: $n, conclusion: "failure"}] end)}]}' >"$fix/jobs.json"
}

check() { # check <name> <one regex per expected write, in order>; no regexes means no writes at all
  local name=$1; shift
  local got; got=$(grep -v '^label ' "$fix/calls" || true)
  local bad=0 i=0 n=0
  [[ -z $got ]] || n=$(wc -l <<<"$got")
  (( n == $# )) || bad=1
  for pat in "$@"; do
    i=$((i + 1))
    sed -n "${i}p" <<<"$got" | grep -Eq -- "$pat" || bad=1
  done
  if ((bad)); then echo "FAIL $name"; echo "--- calls:"; cat "$fix/calls"; echo "--- out: $out"; failures=$((failures + 1)); else echo "ok   $name"; fi
}
fixrun() { # stdout only: the workflow appends it to $GITHUB_OUTPUT, so every line must be key=value
  out=$("$here/ui-screenshots-fix.sh" fix 7 99 "${1:-$head}" 2>/dev/null) || true
  if grep -qvE '^[a-z_]+=|^$' <<<"$out"; then echo "FAIL fix prints a non key=value line: $out"; failures=$((failures + 1)); fi
}
guard() { out=$("$here/ui-screenshots-fix.sh" guard 7 2>&1) || true; }

reset; jq '.author.login = "maintainer"' "$fix/pr.json" >"$fix/t" && mv "$fix/t" "$fix/pr.json"
fixrun; check "not an agent pull request: no calls"

reset review-addressed; fixrun other; check "stale run sha: no calls"

reset needs-human review-addressed; fixrun; check "already needs-human: no calls"

reset review-addressed
fixrun
check "spacing failure, round 0: label off, round 1 on" "remove-label review-addressed" "add-label ui-fix-round-1"
[[ $out == *run=true* ]] || { echo "FAIL round 0 prints run=true"; failures=$((failures + 1)); }

reset review-addressed ui-fix-round-1
failed "Screenshot the changed Bedrock sections, Revenue screens or web screens"
fixrun
check "screenshot failure, round 1: round 2 on" "remove-label review-addressed" "add-label ui-fix-round-2"

reset review-addressed ui-fix-round-1 ui-fix-round-2
fixrun
check "two rounds used: needs-human" "remove-label review-addressed" "add-label needs-human" "two fix rounds"
[[ $out != *run=true* ]] || { echo "FAIL two rounds used must not print run=true"; failures=$((failures + 1)); }

reset review-addressed; failed "Check the description has the screenshots it needs"
fixrun
check "description failure: needs-human naming the description" "remove-label review-addressed" "add-label needs-human" "description"

reset review-addressed; failed "Find the UI change"
fixrun
check "unknown step: needs-human naming the runner" "remove-label review-addressed" "add-label needs-human" "runner failed at Find the UI change"

reset review-addressed; failed
fixrun
check "no failed step: needs-human naming the runner" "remove-label review-addressed" "add-label needs-human" "runner failed at no step"

reset review-addressed
echo '{"check_runs":[{"started_at":"2026-01-01T10:00:00Z","status":"completed","conclusion":"failure"}]}' >"$fix/checks.json"
guard; check "guard, head failed: label off" "remove-label review-addressed"

echo '{"check_runs":[{"started_at":"2026-01-01T10:00:00Z","status":"in_progress","conclusion":null}]}' >"$fix/checks.json"; : >"$fix/calls"
guard; check "guard, head pending: no calls"

echo '{"check_runs":[{"started_at":"2026-01-01T10:00:00Z","status":"completed","conclusion":"success"}]}' >"$fix/checks.json"; : >"$fix/calls"
guard; check "guard, head passed: no calls"

echo '{"check_runs":[{"started_at":"2026-01-01T10:00:00Z","status":"completed","conclusion":"failure"},{"started_at":"2026-01-01T10:05:00Z","status":"completed","conclusion":"success"}]}' >"$fix/checks.json"; : >"$fix/calls"
guard; check "guard, newest run passed: no calls"

reset review-addressed; jq '.author.login = "maintainer"' "$fix/pr.json" >"$fix/t" && mv "$fix/t" "$fix/pr.json"
echo '{"check_runs":[{"started_at":"2026-01-01T10:00:00Z","status":"completed","conclusion":"failure"}]}' >"$fix/checks.json"
guard; check "guard, not an agent pull request: no calls"

((failures == 0)) || { echo "$failures failed"; exit 1; }
