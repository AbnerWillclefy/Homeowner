#!/usr/bin/env bash
# Tests word-limits.sh in a throwaway folder with its own table.
# Run: .github/scripts/word-limits.test.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
failures=0
fence='```'

# start <table row>...: an empty tree with that table
start() { rm -rf "$tmp/root"; mkdir -p "$tmp/root/web"; printf '%s\n' "$@" >"$tmp/table"; }
put() { printf '%s\n' "$2" >"$tmp/root/$1"; }

# expect <name> <exit code> <line the output must hold>
expect() {
  local got code=0
  got=$("$here/word-limits.sh" "$tmp/root" "$tmp/table" 2>&1) || code=$?
  if [[ "$code" == "$2" ]] && grep -qxF -- "$3" <<<"$got"; then echo "ok   $1"
  else echo "FAIL $1: expected [$2] with line [$3], got [$code] [$got]"; failures=$((failures + 1)); fi
}

start '5 AGENTS.md web/CLAUDE.md'
put AGENTS.md 'one two three'
put web/CLAUDE.md 'four five'
expect "a group at its limit passes" 0 'total 5 of 5: AGENTS.md web/CLAUDE.md'
expect "each file's count is printed" 0 '3 AGENTS.md'

put web/CLAUDE.md 'four five six'
expect "one word over fails and names the group" 1 'over its limit of 5 words by 1, so a trim is due (a limit only goes down): AGENTS.md web/CLAUDE.md'

start '1 AGENTS.md' '1 web/CLAUDE.md'
put AGENTS.md 'one two'
put web/CLAUDE.md 'one two'
expect "every group over is named, the first" 1 'over its limit of 1 words by 1, so a trim is due (a limit only goes down): AGENTS.md'
expect "every group over is named, the second" 1 'over its limit of 1 words by 1, so a trim is due (a limit only goes down): web/CLAUDE.md'

start '2 AGENTS.md'
put AGENTS.md "one two
  ${fence}mermaid
three four five
  ${fence}"
expect "words inside a fenced block are not counted" 0 '2 AGENTS.md'
put AGENTS.md "one two
  ${fence}mermaid
  ${fence}
three four five"
expect "the same words outside the block are" 1 '5 AGENTS.md'

start '2 AGENTS.md'
put AGENTS.md $'a\xc2\xa0b c'
export LC_ALL=C.UTF-8
expect "a no-break space splits no word, whatever the locale" 0 '2 AGENTS.md'
unset LC_ALL

start '2 AGENTS.md admin/CLAUDE.md'
put AGENTS.md 'one two'
expect "a missing path counts 0" 0 '0 admin/CLAUDE.md'

start '- agents/*.md'
mkdir "$tmp/root/agents"
put agents/a.md 'one two'
put agents/b.md 'three'
expect "a '-' row has no limit and prints each file of a glob" 0 '2 agents/a.md'
expect "a '-' row prints its total" 0 'total 3, no limit: agents/*.md'

page=docs/architecture/web.md
mkdir -p "$tmp/root/docs/architecture"
put "$page" 'one two'
no_row="$page: no word limit; add a row with its count to the table in .github/scripts/word-limits.sh"
expect "an architecture page with no row fails" 1 "$no_row"
echo "- $page" >"$tmp/table"
expect "a '-' row is not a limit for an architecture page" 1 "$no_row"
echo "9 docs/architecture/web.md.old" >"$tmp/table"
expect "a row for a longer path is not this page's row" 1 "$no_row"
echo "2 $page" >"$tmp/table"
expect "an architecture page at its limit passes" 0 "total 2 of 2: $page"
put "$page" 'one two three'
expect "an architecture page over its limit fails" 1 "over its limit of 2 words by 1, so a trim is due (a limit only goes down): $page"

start '9 AGENTS.md'
put AGENTS.md 'see ADR 0004 and #12'
expect "an ADR number or a two digit number is no pull request reference" 0 'total 5 of 9: AGENTS.md'
put web/CLAUDE.md 'a rule (#1234).'
expect "a reference in a rule file fails, in the table or not" 1 'web/CLAUDE.md:1: a pull request reference; keep the reason, not the number'
rm "$tmp/root/web/CLAUDE.md"
put REVIEW.md 'do not flag it (#452).'
expect "a reference in REVIEW.md fails" 1 'REVIEW.md:1: a pull request reference; keep the reason, not the number'

[[ $failures -eq 0 ]] && echo "all passed" || { echo "$failures failed"; exit 1; }
