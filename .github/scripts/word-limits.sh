#!/usr/bin/env bash
# Keeps the files every agent reads, and the docs/architecture pages, from growing: each row of the table is a
# limit in words for a group of paths, so adding a sentence past the limit means removing one. A pull request that
# trims a page lowers its row. Words are counted outside fenced code blocks (a Mermaid diagram costs nothing) and a
# missing path counts 0. A row whose limit is "-" is only printed. Every docs/architecture page needs a row with a
# limit. The rule files and REVIEW.md also may not cite a pull request ("#" and three or more digits): the evidence
# belongs in the lessons pull request.
#
# Usage: word-limits.sh [root] [table file]
set -euo pipefail

rules="AGENTS.md backend/CLAUDE.md web/CLAUDE.md admin/CLAUDE.md infra/CLAUDE.md revenue/CLAUDE.md"
# <limit in words> <path>...
table="3294 $rules
1250 docs/architecture/README.md
3000 docs/architecture/admin.md
3000 docs/architecture/allocation.md
32056 docs/architecture/backend.md
2769 docs/architecture/bedrock.md
2340 docs/architecture/data-model.md
3000 docs/architecture/infrastructure.md
3000 docs/architecture/revenue.md
3000 docs/architecture/system-context.md
29220 docs/architecture/web.md
- REVIEW.md .claude/agents/*.md docs/design/method.md docs/agents/domain.md"

[ -z "${2:-}" ] || table=$(cat "$2")
cd "${1:-.}"
failed=0
limited=" "

while read -r limit paths; do
  total=0
  for path in $paths; do
    words=0
    [ ! -f "$path" ] || words=$(awk '/^[[:space:]]*(```|~~~)/ { fenced = !fenced; next } !fenced { words += NF } END { print words + 0 }' "$path")
    echo "$words $path"
    total=$((total + words))
  done
  if [ "$limit" = - ]; then
    echo "total $total, no limit: $paths"
    continue
  fi
  limited+="$paths "
  echo "total $total of $limit: $paths"
  if ((total > limit)); then
    echo "over its limit of $limit words by $((total - limit)), so a trim is due (a limit only goes down): $paths"
    failed=1
  fi
done <<<"$table"

for path in docs/architecture/*.md; do
  [[ -f "$path" && "$limited" != *" $path "* ]] || continue
  echo "$path: no word limit; add a row with its count to the table in .github/scripts/word-limits.sh"
  failed=1
done

for path in $rules REVIEW.md; do
  [ -f "$path" ] || continue
  while IFS=: read -r line _; do
    echo "$path:$line: a pull request reference; keep the reason, not the number"
    failed=1
  done < <(grep -nE '#[0-9]{3,}' "$path" || true)
done

exit $failed
