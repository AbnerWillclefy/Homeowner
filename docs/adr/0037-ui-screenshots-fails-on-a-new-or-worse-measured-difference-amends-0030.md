# 0037: `ui-screenshots` fails on a new or worse measured difference (amends 0030)

Amends [ADR 0030](0030-measure-design-pairs-by-element-box-matched-through-bedrocks-data-slot.md).

## Context

ADR 0030 measures each pair and reports differences over 4px, "never enforced", and has the reviewer write one finding per difference. Of 847 review comments on 171 merged pull requests, 364 (43%) were `(design)` findings, and about 199 of those quoted a measurement. The comparison is arithmetic, a model re-reading JSON is slow and inconsistent, and engineers answered several with "the same gap is on main" (#934, #961, #980). ADR 0030 rejected failing the check because "sample data and fonts would block merges on noise".

## Decision

- **The check measures main too.** Before already opens main's build against the same fakes (web: the pull request's `pairsHome` and `OPENERS`; Revenue: the same `revenue-fake-api.mjs`), the same fonts and the same browser. Both captures now measure main's elements and compare them with this pull request's artboard. That removes the noise ADR 0030 feared: what is left is the pull request's own change. A pull request that changes both the artboard and the screen owns the new gap.
- **A difference over 4px fails `ui-screenshots` when it is new or worse than on main** (`measureFailures` in `.github/scripts/artboards.mjs`, matched by role, index and property; a count mismatch is worse when `|app - design|` grew; 0.5px of rounding allowed). One already on main, as large or larger, is listed in the description's table with main's value and does not fail. A pair with no Before (a new screen, a state main cannot open, no main build) is held to the full 4px rule. The message names the route, width, element, property and both values.
- **The description is written first, then the step fails.** The scripts append the messages to `$MEASURE_FAILURES`; `ui-screenshots.yml` prints them as errors after the description is patched. The screenshots commit then carries a `measure: failed` line, and `find` shoots again when it sees it, so an `edited` run cannot turn a failing head green. Overflow, axe, a state without one `h1` and a fake without an answer still throw early. The failure stays in the step `ui-screenshots-fix.sh` already routes to the engineer.
- **Exemptions name a ticket and only shrink.** `MEASURE_EXEMPT` maps `<app> <pair> <role> <prop>` (pair `*` for a gap every pair of the app shows) to a ticket; `MAX_MEASURE_EXEMPT` bounds its size and a test asserts it, like `OVERFLOW_EXEMPT`. An entry for a concrete pair that now measures clean fails with "remove it". The seed entries are web's page-header inset (#1128), web's dialog, bottom-bar and card not yet rendered through Bedrock (#1129), and Revenue's list (#1130), removed once its lists moved to Bedrock `List`. Nobody adds to the list to get a pull request through.
- **The reviewer no longer raises measured differences.** `design-pairs.sh` stops downloading `-measure.json`, and `REVIEW.md` keeps only visible differences (a missing control, a wrong icon, colour, order or wording). The rule that a `(design)` finding is never rejected is unchanged.

## Considered

- **Reporting without failing:** what ADR 0030 did; the follow-up stayed with a model's findings and people's replies.
- **Failing on every difference, with no comparison to main:** every new screen would fail on gaps it did not cause, and the first pull request after a design change would too.

## Consequences

- While the check is red on anything but a measured difference `design-pairs.sh` gives the reviewer no pairs. When the only failure is a measured one (the screenshots commit says `measure: failed`) the reviewer still gets them, so the first review compares the screens by eye.
- A pull request that changes only fakes changes both sides, so it cannot fail on data alone.
- Index-keyed matching: a row added above others shifts the later ones, which then compare as new. That is the pull request's doing. The table is capped at 20 rows; the failure lines list them all.
- A gap that needs the artboard changed cannot be fixed by the fix stage: it pushes nothing and the pull request goes to `needs-human`.
