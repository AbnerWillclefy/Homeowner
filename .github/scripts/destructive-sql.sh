# Whether SQL drops, renames or rewrites data. Sourced by pr-risk.sh and release-order.sh, so there is one definition.

# Matched against all added lines joined into one, so a statement split over lines still counts
destructive_sql='\b(drop|rename|truncate)\b|\bdelete[[:space:]]+from\b|\bupdate\b[^;]*\bset\b|\balter[[:space:]]+(column[[:space:]]+)?[a-z_"]+[[:space:]]+(set[[:space:]]+(data[[:space:]]+)?)?type\b|\bset[[:space:]]+not[[:space:]]+null\b'

# Whether a migration's patch adds SQL that drops, renames or rewrites data. Reads only the Up
# migration (goose's Down undoes it, so it always drops) and ignores SQL comments.
adds_destructive_sql() {
  sed -n 's/^+//p' <<<"$1" | sed '/^--[[:space:]]*+goose[[:space:]]\{1,\}Down/,$d' | sed 's/--.*//' \
    | tr '\n' ' ' | grep -iE "$destructive_sql" >/dev/null  # no grep -q: an early exit breaks the pipe
}
