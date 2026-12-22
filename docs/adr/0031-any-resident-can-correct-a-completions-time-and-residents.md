# Any Resident of the Home can correct a Completion's time and Residents

> Amended by [ADR 0038](0038-points-follow-the-day-plan-and-settle-after-the-correction-window.md): ranks replace the Streak, so a corrected Completion can move another Resident's Points for 30 days.

Amends [ADR 0018](0018-a-resident-can-re-date-a-completion-up-to-30-days-back.md). [ADR 0025](0025-responsibility-binds-allocation-not-residents.md)'s "Take, Complete or Swap" goes stale with Swap's removal.

## Context

ADR 0018 let only a Resident named on a Completion re-date it. With Swap gone, the Home history is where a household fixes its record: "I did the litter box, not Ana". Limiting it to the named Residents fails exactly when the wrong person was named.

## Decision

- `PATCH /home/completions/{id}` takes `completedAt`, `residentIds`, or both. Any Resident of the Home may send it. A body with neither is `400 nothing_to_change`.
- `residentIds` are distinct current Residents of the Home, as many as the Chore's `people`. They replace the Completion's Residents in the transaction that already re-dates it. Restrictions and Responsible are not checked: a correction records what happened. A wrong count or a duplicate is `400 wrong_resident_count`; a Resident not in the Home is `400 not_a_resident`. Amended by [ADR 0035](0035-voice-actions-may-apply-after-a-visible-timer-amends-0020.md): a Completion names at least the Chore's `people`, not exactly that many.
- Only Completions dated `today-29` or later can be edited, and the new time keeps ADR 0018's limits.
- The Streak and turn-taking read the new Residents. Nothing records the old ones.

ADR 0018 is amended: "a Resident named on the Completion may move it" becomes "any Resident of the Home may". Its other rules stand. ADR 0025's "Take, Complete or Swap" loses Swap with the feature.

## Considered Options

- **Keep the named-only rule.** It cannot fix a Completion credited to the wrong person.
- **Store an audit of the previous names.** It is honest, but it is a table and a screen nobody asked for. It is out of scope and can be added later.
- **Ask the named Resident to confirm.** Swap was this kind of handshake and is being removed for its friction.

## Consequences

- One Resident can break or extend another's Streak. This is trust, as in 0018.
- Turn-taking moves with the names, so a correction changes who Allocation proposes the Chore to next.
- Completions older than 30 days are read-only history.
