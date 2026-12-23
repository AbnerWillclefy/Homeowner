#!/usr/bin/env bash
# Fails a promotion to production that would run a destructive migration before the code main held just
# before it is live: migrations run before the new code does (infra/README.md, expand then contract).
# Usage: release-order.sh <base> <head> <live-sha>   (in a clone with full history; tested in release-order.test.sh)
# Prints one line per problem and exits non-zero when there is any.
set -euo pipefail

# shellcheck source=destructive-sql.sh
source "$(dirname "$0")/destructive-sql.sh"
base="$1" head="$2" live="${3:-}"
status=0

if [[ -z "$live" ]] || ! git cat-file -e "$live^{commit}" 2>/dev/null; then
  echo "cannot tell what production runs; promote by hand after checking"
  exit 1
fi

# --no-renames: a renumbered migration runs as a new one
added=$(git diff --no-renames --diff-filter=A --name-only "$base...$head" -- ':(top)backend/migrations/*.sql')
while IFS= read -r file; do
  [[ -n "$file" ]] || continue
  # Assigned on its own line, so a failed read stops the script instead of reading as harmless SQL
  sql=$(git show "$head:$file" | sed 's/^/+/')
  adds_destructive_sql "$sql" || continue
  # The merge that brought it to main; its first parent is main just before
  merge=$(git log --first-parent --no-renames --diff-filter=A --format=%H "$head" -- ":(top)$file" | tail -n1)
  before=$(git rev-parse --verify "$merge^1")
  git merge-base --is-ancestor "$before" "$live" && continue
  echo "${file##*/} drops, renames or rewrites data. Promote $(git log -1 --format='%h ("%s")' "$before") first and let Deploy production finish, then promote this."
  status=1
done <<<"$added"
exit "$status"
