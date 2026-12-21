#!/usr/bin/env bash
# Decides what the designer stage does on an issue event. Usage: design-stage.sh <issue>
# (needs GH_TOKEN and GITHUB_REPOSITORY; tested in design-stage.test.sh). The event comes from the environment:
#   EVENT=issues|issue_comment  LABEL=<added label>  COMMENT_AUTHOR=<login>  COMMENT_BODY=<text>  OWNER=<maintainer login>
# Prints mode=directions|revise|final|none, direction=A|B|C or empty (the one `aprovado <letter>` approved) and
# app=homeowner|revenue. The workflow's `if:` is only the cheap filter: the rules are repeated here so they are tested. Rules are explained in docs/agents/design.md.
set -euo pipefail

issue="$1"
repo="${GITHUB_REPOSITORY:?}"
: "${EVENT:?}" "${OWNER:?}"

view=$(gh issue view "$issue" -R "$repo" --json body,labels,state)
body=$(jq -r .body <<<"$view" | tr -d '\r')
has_label() { jq -e --arg l "$1" 'any(.labels[]; .name == $l)' <<<"$view" >/dev/null; }

# An unmarked direction is open: a directions round is the safe default over a pull request nobody chose
settled() { grep -qiE '^\*\*Direction:\*\*[[:space:]]*settled' <<<"$body" && echo final || echo directions; }

mode=none
direction=
if [[ "$(jq -r .state <<<"$view")" == OPEN ]] && ! has_label ready-for-human; then
  case "$EVENT:${LABEL:-}" in
    issues:ready-for-agent)
      if grep -qE '^\*\*Owner:\*\*[[:space:]]*designer\b' <<<"$body" && ! has_label design \
        && [[ "$(gh api "repos/$repo/issues/$issue/dependencies/blocked_by" --jq '[.[] | select(.state == "open")] | length')" == 0 ]]; then
        mode=$(settled)
      fi ;;
    issues:design) mode=$(settled) ;;
    issue_comment:*)
      # The login, not author_association: the agents' account is a collaborator too
      if [[ "${COMMENT_AUTHOR:-}" == "$OWNER" ]] && has_label design && [[ "${COMMENT_BODY:-}" != *@claude* ]]; then
        reply=$(printf '%s' "${COMMENT_BODY:-}" | tr -d '\r' | sed -e :a -e '/./,$!d' | sed -e :b -e '/^[[:space:]]*$/{$d;N;bb}')
        shopt -s nocasematch
        if [[ $reply =~ ^[[:space:]]*aprovado([[:space:]]+([abc]))?[.!]?[[:space:]]*$ ]]; then
          mode=final
          direction=$(tr '[:lower:]' '[:upper:]' <<<"${BASH_REMATCH[2]}")
        else mode=revise; fi
      fi ;;
  esac
fi

app=homeowner
if grep -q 'docs/design/revenue/' <<<"$body" && ! grep -q 'docs/design/homeowner/' <<<"$body"; then app=revenue; fi
echo "mode=$mode"
echo "direction=$direction"
echo "app=$app"
