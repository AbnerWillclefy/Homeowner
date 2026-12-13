#!/usr/bin/env bash
# Lists names a pull request removes from code that Markdown, artboards or code comments still mention.
# Usage: stale-mentions.sh <base-sha> [--epic]   (diffs base against HEAD, in a full clone)
# Names: camelCase and PascalCase identifiers on removed code lines that no code line uses any more,
# basenames of deleted files that no other file has, and i18n keys removed from the catalogs.
# Output: one `<name>\t<file>:<line>` per mention; exit 1 if any mention fails the check.
# With --epic (the ticket belongs to an epic, see docs/agents/pr-risk.md) mentions under docs/architecture/
# are only listed: the epic's last ticket updates that folder.
# History is skipped (docs/adr/, CHANGELOG.md). Allow one mention on purpose with `mention-ok: <reason>` on its line.
# Tested by stale-mentions.test.sh. Docs: docs/development.md, "Stale mentions".
set -euo pipefail
export LC_ALL=C # byte-order sort: the same output whatever the caller's locale

base="${1:?usage: stale-mentions.sh <base-sha> [--epic]}"
epic=false
[ "${2:-}" = "--epic" ] && epic=true
cd "$(git rev-parse --show-toplevel)"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

code=(. ':(exclude)*.md' ':(exclude)docs' ':(exclude)package-lock.json' ':(exclude)go.sum')
docs=('*.md' docs/design ':(exclude)docs/adr' ':(exclude)*CHANGELOG.md')

# Reads `file:line:content` lines (git grep -n) and prints `<name>\t<file>:<line>\t<comment|code>` for every
# name from the names file (`kind\tname`, kind id|key|file) found in a line with word boundaries.
# shortcut: a hit counts as a comment when // # /* or <!-- comes before it on the line (a # or // inside a
# string misreads) and only the first occurrence per line counts; upgrade when a parser is worth it.
scan() {
  awk -v names="$1" -v docs="${2:-}" '
    BEGIN { while ((getline l < names) > 0) { split(l, a, "\t"); n++; kind[n] = a[1]; nm[n] = a[2] } }
    function find(line, name, key,   s, p, pre, post, rest) {
      s = 1
      while ((p = index(substr(line, s), name)) > 0) {
        p += s - 1
        pre = p > 1 ? substr(line, p - 1, 1) : ""
        post = substr(line, p + length(name), 1)
        rest = substr(line, p + length(name) + 1, 1)
        if (key) {
          if ((pre == "" || pre !~ /[A-Za-z0-9_.]/) && (post == "" || post !~ /[A-Za-z0-9_.]/ || (post == "." && rest !~ /[A-Za-z0-9_]/))) return p
        } else if ((pre == "" || pre !~ /[A-Za-z0-9_]/) && (post == "" || post !~ /[A-Za-z0-9_]/)) return p
        s = p + 1
      }
      return 0
    }
    {
      i = index($0, ":"); file = substr($0, 1, i - 1); rest = substr($0, i + 1)
      i = index(rest, ":"); ln = substr(rest, 1, i - 1); content = substr(rest, i + 1)
      for (k = 1; k <= n; k++) {
        p = find(content, nm[k], kind[k] == "key")
        if (!p) continue
        c = substr(content, 1, p - 1) ~ /\/\/|#|\/\*|<!--/ || content ~ /^[ \t]*(\*|--)/
        if ((c || docs) && content ~ /mention-ok:[ \t]*[A-Za-z0-9]/) continue
        print nm[k] "\t" file ":" ln "\t" (c ? "comment" : "code")
      }
    }' | sort -u
}

# 1. Removed names
git diff -U0 --no-renames "$base" HEAD -- "${code[@]}" | awk '
  /^diff --git/ { hdr = 1; next }
  hdr && /^--- / { f = substr($0, 7); next }
  /^@@/ { hdr = 0; next }
  hdr || !/^-/ { next }
  {
    line = substr($0, 2)
    if (line ~ /^[ \t]*(\/\/|#|\*|\/\*|--|<!--)/) next
    if (f ~ /i18n\/catalogs(\/|\.ts)/) {
      while (match(line, /"[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+"[ \t]*:/)) {
        k = substr(line, RSTART + 1, RLENGTH - 1); sub(/".*/, "", k); print "key\t" k
        line = substr(line, RSTART + RLENGTH)
      }
      next
    }
    while (match(line, /[A-Za-z0-9]+/)) {
      t = substr(line, RSTART, RLENGTH); line = substr(line, RSTART + RLENGTH)
      if (length(t) >= 4 && (t ~ /^[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*$/ || t ~ /^[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*$/)) print "id\t" t
    }
  }' >"$tmp/names"
# shortcut: a basename another tracked file still has (api.ts, store.go) is skipped, since a doc cannot be told apart
git diff --diff-filter=D --name-only --no-renames "$base" HEAD -- "${code[@]}" | while IFS= read -r f; do
  b=${f##*/}
  # a pathspec, not `ls-files | grep -q`: grep exiting early SIGPIPEs ls-files and pipefail reports a miss
  [ -n "$(git ls-files -- "$b" "*/$b")" ] || printf 'file\t%s\n' "$b"
done >>"$tmp/names"
sort -u -o "$tmp/names" "$tmp/names"
[ -s "$tmp/names" ] || exit 0
cut -f2 "$tmp/names" >"$tmp/patterns"

# 2. Names code still uses (not in a comment) are not removed; the comment hits are mentions
git grep -nIF -f "$tmp/patterns" -- "${code[@]}" 2>/dev/null | scan "$tmp/names" >"$tmp/code-hits" || true
awk -F'\t' '$3 == "code" { print $1 }' "$tmp/code-hits" | sort -u >"$tmp/used"
awk -F'\t' 'FILENAME == ARGV[1] { used[$1]; next } $1 == "file" || !($2 in used)' "$tmp/used" "$tmp/names" >"$tmp/gone"
[ -s "$tmp/gone" ] || exit 0
cut -f2 "$tmp/gone" >"$tmp/patterns"

# 3. Mentions: docs, artboards and comments in code
{
  git grep -nIF -f "$tmp/patterns" -- "${docs[@]}" 2>/dev/null | scan "$tmp/gone" docs || true
  awk -F'\t' 'FILENAME == ARGV[1] { gone[$2]; next } $3 == "comment" && ($1 in gone) { print $1 "\t" $2 "\tcomment" }' "$tmp/gone" "$tmp/code-hits"
} | cut -f1,2 | sort -u >"$tmp/mentions"

fail=0
while IFS=$'\t' read -r name loc; do
  [ -n "$name" ] || continue
  printf '%s\t%s\n' "$name" "$loc"
  if $epic && [[ "$loc" == docs/architecture/* ]]; then level=notice; else level=error; fail=1; fi
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    echo "::$level file=${loc%:*},line=${loc##*:}::$name was removed by this pull request but is still mentioned here. Fix it, or add 'mention-ok: <reason>' on the line." >&2
  fi
done <"$tmp/mentions"
exit $fail
