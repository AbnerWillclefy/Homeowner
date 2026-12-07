#!/usr/bin/env bash
# Decides what happens when ui-screenshots fails on an agent pull request (ui-screenshots-fix.yml).
#   guard <pr>                       review-addressed comes off if the head's newest ui-screenshots run failed
#   fix <pr> <run-id> <run-head-sha> takes the label off, then decides: engineer fixes (prints run=true) or needs-human
# Env: GITHUB_REPOSITORY, AGENT_LOGIN (default homeowner-agents), MAX_ROUNDS (default 2).
set -euo pipefail

mode=${1:?guard|fix}
pr=${2:?pull request number}
repo=${GITHUB_REPOSITORY:?}
agent=${AGENT_LOGIN:-homeowner-agents}
max_rounds=${MAX_ROUNDS:-2}

edit() { gh pr edit "$pr" -R "$repo" "$@" >&2; } # stdout of fix mode goes to $GITHUB_OUTPUT: only key=value lines
comment() { gh pr comment "$pr" -R "$repo" --body "**Frontend Engineer:** $1" >&2; }
needs_human() { # needs_human <reason> <run link>
  edit --add-label needs-human
  comment "$1 See $2"
}

view=$(gh pr view "$pr" -R "$repo" --json author,headRefOid,labels)
[[ $(jq -r .author.login <<<"$view") == "$agent" ]] || exit 0 # a /ticket pull request is the maintainer's
head=$(jq -r .headRefOid <<<"$view")

if [[ $mode == guard ]]; then
  # Several runs can exist for one SHA ("edited" re-runs it): the newest decides
  run=$(gh api -X GET "repos/$repo/commits/$head/check-runs" -f check_name=ui-screenshots \
    --jq '[.check_runs[]] | sort_by(.started_at) | last // empty | "\(.status) \(.conclusion)"')
  [[ $run == "completed failure" ]] && edit --remove-label review-addressed
  exit 0
fi

run_id=${3:?run id}
run_sha=${4:?run head sha}
link="https://github.com/$repo/actions/runs/$run_id"
[[ $run_sha == "$head" ]] || exit 0 # a stale commit's failure; the newer run decides
jq -e '.labels[].name | select(. == "needs-human")' <<<"$view" >/dev/null && exit 0 # a human owns it, and no second comment

# Whatever happens next, the label must not sit on a failed head
edit --remove-label review-addressed || true

step=$(gh api "repos/$repo/actions/runs/$run_id/jobs" --jq '[.jobs[].steps[] | select(.conclusion == "failure") | .name] | first // ""')
case $step in
  "Check the added spacing classes are on the 8px grid"* | "Screenshot the changed"*) ;;
  "Check the description has the screenshots it needs"*)
    needs_human "the description is missing screenshots under the headings its UI change needs." "$link"
    exit 0 ;;
  *)
    needs_human "the runner failed at ${step:-no step (a timeout)}, which no code change fixes." "$link"
    exit 0 ;;
esac

rounds=$(jq '[.labels[].name | select(startswith("ui-fix-round-"))] | length' <<<"$view")
if ((rounds >= max_rounds)); then
  needs_human "two fix rounds did not make ui-screenshots pass." "$link"
  exit 0
fi
# Not review-round-*: claude-code-review.yml reads that prefix as a re-review. Labelled before the fix pushes
for n in $(seq 1 "$max_rounds"); do gh label create "ui-fix-round-$n" -R "$repo" --force >/dev/null; done
edit --add-label "ui-fix-round-$((rounds + 1))"
echo "run=true"
