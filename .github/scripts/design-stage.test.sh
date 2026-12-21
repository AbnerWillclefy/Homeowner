#!/usr/bin/env bash
# Tests design-stage.sh with a stub gh that serves a fixture issue and its open blockers.
# Run: .github/scripts/design-stage.test.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin"
cat >"$tmp/bin/gh" <<'STUB'
#!/usr/bin/env bash
case "$*" in
  "issue view"*) cat "$FIX/issue.json" ;;
  "api "*"/dependencies/blocked_by"*) echo "${BLOCKERS:-0}" ;;
  *) echo "stub gh: unexpected call: $*" >&2; exit 1 ;;
esac
STUB
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" FIX="$tmp" GITHUB_REPOSITORY=o/r OWNER=maintainer
failures=0

owned=$'## Technical notes\n**Owner:** designer\n**Direction:** open'
settled=$'## Technical notes\n**Owner:** designer\n**Direction:** settled (Bedrock Sheet)'
plain=$'## Technical notes\n**Owner:** frontend-engineer'

# case <name> <issue body> <labels, comma separated> <state> <event> <added label> <comment author> <comment body> <expected mode>
case_() {
  local name="$1" body="$2" labels="$3" state="$4" ev="$5" label="$6" author="$7" text="$8" want="$9"
  local l; l=$(tr ',' '\n' <<<"$labels" | jq -R 'select(. != "") | {name: .}' | jq -s .)
  jq -n --arg b "$body" --argjson l "$l" --arg s "$state" '{body: $b, labels: $l, state: $s}' >"$tmp/issue.json"
  local got
  got=$(EVENT="$ev" LABEL="$label" COMMENT_AUTHOR="$author" COMMENT_BODY="$text" "$here/design-stage.sh" 5 | grep '^mode=')
  if [[ "$got" == "mode=$want" ]]; then echo "ok   $name"; else echo "FAIL $name: wanted mode=$want, got $got"; failures=$((failures + 1)); fi
}

case_ "refined without the designer owner does not start" "$plain" ready-for-agent OPEN issues ready-for-agent "" "" none
case_ "refined design ticket with an open direction gets directions" "$owned" ready-for-agent OPEN issues ready-for-agent "" "" directions
case_ "refined design ticket with a settled direction goes to final" "$settled" ready-for-agent OPEN issues ready-for-agent "" "" final
case_ "refined design ticket already labelled design does not start twice" "$owned" ready-for-agent,design OPEN issues ready-for-agent "" "" none
case_ "refined design ticket for a human does not start" "$owned" ready-for-agent,ready-for-human OPEN issues ready-for-agent "" "" none
case_ "a ticket with no Direction line counts as open" $'**Owner:** designer' ready-for-agent OPEN issues ready-for-agent "" "" directions
case_ "design added to a plain ticket gets directions" "$plain" design OPEN issues design "" "" directions
case_ "design added to a settled ticket goes to final" "$settled" design OPEN issues design "" "" final
case_ "design added to a closed ticket does nothing" "$plain" design CLOSED issues design "" "" none
case_ "another label does nothing" "$owned" ready-for-agent OPEN issues bug "" "" none
case_ "the agents' account does not steer" "$owned" design OPEN issue_comment "" homeowner-agents "ok" none
case_ "a stranger does not steer" "$owned" design OPEN issue_comment "" stranger "aprovado" none
case_ "the owner with @claude goes to claude.yml only" "$owned" design OPEN issue_comment "" maintainer "@claude aprovado" none
case_ "the owner on an issue without design starts nothing" "$owned" ready-for-agent OPEN issue_comment "" maintainer "aprovado" none
case_ "the owner on a closed issue starts nothing" "$owned" design CLOSED issue_comment "" maintainer "aprovado" none
case_ "Aprovado! approves" "$owned" design OPEN issue_comment "" maintainer $'  Aprovado!\n' final
case_ "a multi-line comment with an aprovado line is a revision" "$owned" design OPEN issue_comment "" maintainer $'ok\naprovado' revise
case_ "aprovado with a change is a revision" "$owned" design OPEN issue_comment "" maintainer "aprovado, mas troque o ícone" revise
case_ "free text is a revision" "$owned" design OPEN issue_comment "" maintainer "ok" revise
case_ "aprovado B approves" "$owned" design OPEN issue_comment "" maintainer "aprovado B" final
case_ "aprovado D is a revision: there are at most 3 directions" "$owned" design OPEN issue_comment "" maintainer "aprovado D" revise
case_ "aprovado B with a change is a revision" "$owned" design OPEN issue_comment "" maintainer "aprovado B, mas troque o ícone" revise

# The approved direction, upper-cased; empty when the comment names none
direction() { jq -n --arg b "$owned" '{body: $b, labels: [{name: "design"}], state: "OPEN"}' >"$tmp/issue.json"; EVENT=issue_comment COMMENT_AUTHOR=maintainer COMMENT_BODY="$1" "$here/design-stage.sh" 5 | grep '^direction='; }
[[ "$(direction 'Aprovado c!')" == direction=C ]] && echo "ok   aprovado c! approves direction C" || { echo "FAIL direction C"; failures=$((failures + 1)); }
[[ "$(direction 'aprovado')" == direction= ]] && echo "ok   a bare aprovado names no direction" || { echo "FAIL bare aprovado"; failures=$((failures + 1)); }
[[ "$(direction 'aprovado B, mas troque')" == direction= ]] && echo "ok   a revision names no direction" || { echo "FAIL revision direction"; failures=$((failures + 1)); }

# A blocker is open: only the automatic start waits, the maintainer's label does not
BLOCKERS=1 case_ "a blocked refined ticket does not start" "$owned" ready-for-agent OPEN issues ready-for-agent "" "" none
BLOCKERS=1 case_ "design by hand starts despite a blocker" "$owned" design OPEN issues design "" "" directions

app() { jq -n --arg b "$1" '{body: $b, labels: [], state: "OPEN"}' >"$tmp/issue.json"; EVENT=issues LABEL=design "$here/design-stage.sh" 5 | grep '^app='; }
[[ "$(app $'Files: docs/design/revenue/Plan.dc.html')" == app=revenue ]] && echo "ok   revenue artboards pick the revenue app" || { echo "FAIL revenue app"; failures=$((failures + 1)); }
[[ "$(app 'nothing named')" == app=homeowner ]] && echo "ok   homeowner is the default app" || { echo "FAIL default app"; failures=$((failures + 1)); }

if (( failures )); then echo "$failures failed"; exit 1; fi
echo "all passed"
