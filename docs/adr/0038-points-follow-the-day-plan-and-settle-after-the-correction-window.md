# 0038: Points follow the Day Plan and settle after the correction window (supersedes 0003 and 0014)

Supersedes [ADR 0003](0003-only-broken-commitments-break-a-streak.md) and [ADR 0014](0014-a-day-with-any-completion-keeps-the-streak.md). Amends [ADR 0018](0018-a-resident-can-re-date-a-completion-up-to-30-days-back.md) and [ADR 0031](0031-any-resident-can-correct-a-completions-time-and-residents.md), whose consequences about the Streak no longer apply.

The Streak rewarded any day with a Completion, so it said nothing about following the Day Plan, and it could only grow, pause or break. The ranks epic (#1158) replaces it with Points and a Tier: an incentive on top of a clean home, for Residents who enjoy competing, shown to strangers in an opt-in Ranking ([ADR 0039](0039-the-global-ranking-is-opt-in-under-a-nickname.md)). This ADR records how Points are scored and where they are kept. It assumes the Day Plan of #1157: no Commitments, a refused Task leaves `day_plan_assignments`, Take writes a `taken` assignment, and a rescue day is an assignment with its own reason.

## Decision

**Scoring a day.** For one User on day D (Home-local):

- A Task is **followed** when D's Day Plan proposed it to the Resident (a `day_plan_assignments` row in D's run with a reason other than `taken`) and the Resident is named on a Completion of that Task dated D. Each followed Task earns Points weighted by Effort.
- **Effort for Points** is the smaller of the Task's `current_effort` and its Chore's `base_effort`. Effort build-up grows `current_effort` with lateness, so using it alone would make letting a Task lapse pay; using `base_effort` alone would let anyone raise a Chore's Effort and inflate every Resident's Points inside the correction window.
- A **rescue-day** Task (the rescue reason) earns its Effort Points by the same rule plus a fixed bonus. Neither grows with lateness or refusals.
- A Task taken from the pool (`taken`) earns nothing.
- **Two-person Tasks**: each partner has their own assignment row, so each partner named on the Completion earns in full by the same rule. A partner the Completion does not name earns nothing.
- **Losing Points**: from the third day in a row without a Completion, the Resident loses a fixed amount each day. A day with any Completion, pool Tasks included, resets the run. Refusing never costs Points.
- **Days not judged**: today, a day inside the User's Away period, and a day on which no Task was proposed to the Resident neither count towards nor reset the run of days without a Completion.

**Points and Tier are replayed.** The rule takes one User's daily facts in date order and replays them:

- Points never go below 0. The floor is applied day by day during the replay; stored day amounts are the raw signed amounts.
- The **Tier** (Bronze, Silver, Gold, Platinum, Diamond) comes from absolute Point thresholds. After a promotion the Tier is held for a protection length even if Points fall. After protection ends the Tier follows the Points and can drop more than one Tier at once. Reaching a Tier again after a drop is a new promotion with new protection. Because protection depends on the path the Points took, not only their total, the Tier is replayed rather than looked up.

**Computed on read inside the window, settled after it.** A day can change until it is older than `today-29` (ADR 0018). The last 30 days are computed on read from the live tables. The Allocator job settles each older day into a ledger, `rank_days`, one row per User and day (`user_id`, `day`, the Points amount, and the counts the days-without-a-Completion rule needs), idempotent on `(user_id, day)`. A settled day is never recomputed.

**Keyed to the User.** Points, Tier and the ledger belong to `user_id`, not to a Resident, so they follow the User across Homes.

**Values are named constants.** Points per Effort, the rescue bonus, the daily loss, the Tier thresholds and the protection length are constants in `backend/internal/ranks`, owned by the product manager. This ADR fixes the rule, not the numbers.

## Considered Options

- **Everything on read from all history.** No ledger to keep in step, but deleting a Chore deletes its Tasks and Completions, and leaving a Home deletes `completion_residents`: either would silently take earned Points away, on a public Ranking. Read cost also grows with all history, for every ranked User on every Ranking read.
- **A ledger written at each Completion.** Cheap to read, but re-dating and re-naming a Completion (ADRs 0018 and 0031) would have to repeat the scoring rule in every write path, and a refusal or a plan change would have to undo it.
- **Points on the Resident.** Simpler joins, but a `residents` row is deleted on leaving a Home, so a User would lose their rank by moving.
- **Points by the Task's `current_effort` or base Effort alone.** Rejected for the reasons in the Decision; the smaller of the two shuts both.

## Consequences

- A corrected Completion can move Points, the Resident's or another's, for 30 days; after that they are fixed. A Completion re-dated onto a plan day earns Points, and that is now visible in a public Ranking.
- Deleting a Chore removes at most 30 days' Points: settled days stay.
- A Resident who leaves a Home keeps settled days only. Days still inside the window are lost, because their Completions and assignments cascade with the Resident row. Settling them on leave is not built; the product manager decides whether it should be.
- Retuning a constant changes unsettled days only: settled days keep the amounts they were stored with.
- The ledger holds one row per User and day.
- The first deploy computes ranks from the existing history: Day Plans from before #1157 still have their assignments, so that history counts.
- The Streak's rules in ADRs 0003, 0014, 0018 and 0031 no longer describe the product once the Streak is removed (#1171).
