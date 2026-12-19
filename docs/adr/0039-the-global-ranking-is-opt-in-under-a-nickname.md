# 0039: The global Ranking is opt-in under a Nickname

[ADR 0038](0038-points-follow-the-day-plan-and-settle-after-the-correction-window.md) gives every User Points and a Tier. The ranks epic (#1158) also shows them in one Ranking across Homes. `GET /ranking` is the first endpoint that returns data about people outside the caller's Home, so this ADR records who appears in it and what it shows.

## Decision

- A User appears in the Ranking only after choosing a **Nickname**: `users.nickname`, `NULL` meaning not ranked. Removing the Nickname opts out at once, with no cached snapshot to wait for.
- A Nickname is 3 to 20 characters after trimming, with no control characters, and changeable. Go validates it, as `users.NormalizeName` does for names; a database CHECK backs the length.
- It is unique regardless of case, through a unique index on Postgres `lower(nickname)`. There is no Unicode normalisation, so confusable Nicknames are possible.
- A short reserved list is refused with the same `409 nickname_taken` as a Nickname already in use, so the list cannot be probed.
- `GET /ranking` returns the top rows and the caller's own row. Each row is `position`, `nickname`, `tier`, `points` and `you`, nothing else: no user or Resident id, Home, name, photo, email, Away dates or breakdown of activity. The rows are built by a dedicated response type, and a test asserts the exact key set of the body and of each row.
- No Nickname history is kept and there is no moderation.

## Considered Options

- **The display name.** Not unique, and it identifies people to strangers.
- **Opt-out by default.** Publishes a User's activity without their consent.
- **Per-Home or regional Rankings.** Out of scope for the epic.

## Consequences

- Offensive or impersonating Nicknames are possible until moderation exists.
- A Nickname a housemate recognises reveals that person's activity level.
- Changing a Nickname frees the old one for anyone.
- Corrections of Completions (ADRs 0018 and 0031) can now move a stranger's Ranking. The Day Plan rule of ADR 0038 limits it: adding yourself to a Completion earns nothing unless the plan proposed that Task to you.
