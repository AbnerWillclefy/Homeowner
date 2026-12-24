# The PWA's use wins over WCAG, amending 0007 and 0022

On 2026-12-24 the maintainer, who is Homeowner's target user, decided that accessibility is no longer a driving goal of the PWA (`web/` and `docs/design/homeowner/`): when a WCAG rule conflicts with how they want the app to work, their use wins. The case that raised it was the Desfazer Toast, which had no time limit because of WCAG 2.2.1 (timing); the maintainer wants it to close after 3 seconds (#1488).

## Decision

- **Stops, for the PWA:** WCAG 2.2 AA as a requirement or as a reason to block a change, and the manual VoiceOver, TalkBack and keyboard-only checks. Reviewers and agents do not raise findings for them.
- **Stays required**, because it affects the maintainer's own use on a phone: text contrast (4.5:1, and 3:1 for large text and controls) in both themes, touch targets of Bedrock's 48px (0022, rule 3), `rem` sizes, and layouts that hold at the largest text size (0007, 0022). Meaning is still never carried by colour alone (0022's Look rule).
- **CI:** for the PWA's screens and Homeowner artboards, an axe violation fails `ui-screenshots` only for `color-contrast` and `target-size` (`PWA_AXE_RULES` in `.github/scripts/artboards.mjs`). `target-size` is kept because screens have no 48px measure; it does nothing if axe leaves it off. The artboards' 48px measure, the overflow check and the one-`h1` check do not change. The capture still records every violation.
- **What does not change:** Revenue, the admin and Bedrock's own components and tests keep WCAG 2.2 AA, and Revenue's artboards still fail on any serious or critical axe violation. Existing accessible code in `web/` and its tests stay; nothing is removed.
- **Amends** the "WCAG 2.2 AA" and manual screen reader parts of [0007](0007-tailwind-and-radix-for-an-accessible-calm-ui.md) and of what [0022](0022-a-shared-bedrock-design-system-amends-0007-and-0009-for-adopting-apps.md) keeps of them, for `web/` only. Their other decisions (Tailwind, Radix, Bedrock) stand.

## Considered options

- **Keep AA and allow per-case exceptions.** Each conflict would need its own decision and a check exemption, and reviewers would keep raising the findings meanwhile.
- **Drop every check.** Contrast, touch size and large text decide whether the maintainer can read and tap the app on a phone, so these stay.

## Consequences

- Reviewers stop raising non-contrast accessibility findings on the PWA, and new PWA code may skip ARIA or focus work. `REVIEW.md` says so.
- Screens lose axe's other rules as a CI gate. The component tests that run axe stay as they are.
- `A11Y_EXEMPT` entries for Homeowner artboards that fail only on other rules leave the list.
