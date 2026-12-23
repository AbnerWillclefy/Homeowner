# Architecture

Homeowner helps the people who look after their own home share the housework fairly. Each day it proposes which open **Tasks** each **Resident** does without exceeding anyone's **Energy** (see [GLOSSARY.md](../../GLOSSARY.md) for the domain terms, in bold here). The full v1 spec is issue #1. A second app, Revenue, shows a User on the finance allowlist their own money and keeps their Pantry, on the same backend.

These pages describe the system **as built**. Anything the spec calls for that does not exist yet is marked planned.

## Reading order

1. [System context and containers](system-context.md): the parts and how they talk.
2. [The Go backend](backend.md): packages, the two test seams, request flow.
3. [Daily Allocation](allocation.md): from the scheduled job to a Day Plan, and the referee.
4. [Data model](data-model.md): what the migrations contain.
5. [Infrastructure and delivery](infrastructure.md): AWS, Terraform, CI/CD, cost.
6. [The React PWA](web.md): its modules, end-to-end tests and design check, localization, UI layer and data layer (query keys and cache writes).
7. [The admin dashboard](admin.md): the maintainer's app per environment, its deploy, the super-admin guard and the `/admin/` routes.
8. [Bedrock](bedrock.md): the shared design system package, its Core, Finance and Home layers, the `data-slot` contract, the token flow, the showcase and its checks.
9. [Revenue](revenue.md): the finance app on Bedrock, how it is built and deployed, sign-up, sign-in and the `GET /me/finance` gate, Onboarding, language and theme, install and notifications (Bill reminders), its frame, its screens and the endpoints each calls, and the Pantry.

## Legend

| Mark | Meaning |
|---|---|
| **Built** | Exists in the code on `main`. |
| **Planned** | In the spec (issue #1) or an ADR, not in the code yet. |

In diagrams, solid boxes and lines are built; dashed boxes and lines are planned.

## Decisions

| ADR | Decision |
|---|---|
| [0001](../adr/0001-chores-come-due-in-flexible-windows.md) | Chores come due in flexible windows |
| [0002](../adr/0002-mirror-the-work-stack.md) | Go, React, Terraform on AWS serverless, under $20 a month |
| [0003](../adr/0003-only-broken-commitments-break-a-streak.md) | Only broken commitments break a Streak (superseded by 0038) |
| [0004](../adr/0004-ai-allocates-behind-a-deterministic-referee.md) | AI allocates behind a deterministic referee (its allocation part superseded by 0040) |
| [0005](../adr/0005-ship-a-react-pwa-not-a-native-app.md) | React PWA, not a native app |
| [0006](../adr/0006-localize-with-a-small-typed-module.md) | Localize with a small typed module, not a library |
| [0007](../adr/0007-tailwind-and-radix-for-an-accessible-calm-ui.md) | Tailwind and Radix for an accessible, calm UI (superseded for `web/` by 0022, except the rules 0022 keeps) |
| [0008](../adr/0008-scheduled-jobs-run-as-a-second-lambda-from-the-api-image.md) | Scheduled jobs run as a second Lambda from the API image |
| [0009](../adr/0009-navigate-with-a-bottom-tab-router-and-amend-the-look.md) | Navigate with a bottom-tab router and amend the look of ADR 0007 (its Look half superseded for `web/` by 0022) |
| [0010](../adr/0010-organise-the-pwa-by-domain-module.md) | Organise the PWA by domain module, with a shared folder for the rest (amended by 0011) |
| [0011](../adr/0011-split-each-domain-into-layer-folders.md) | Split each domain into the same layers, in the PWA and the backend |
| [0012](../adr/0012-serve-resident-photos-from-a-private-bucket-through-the-web-cloudfront.md) | Serve Resident photos from a private bucket through the web CloudFront under unguessable keys |
| [0013](../adr/0013-own-server-state-with-tanstack-query-over-one-axios-client.md) | Own server state with TanStack Query over one Axios client |
| [0014](../adr/0014-a-day-with-any-completion-keeps-the-streak.md) | A day with any Completion keeps the Streak (superseded by 0038) |
| [0015](../adr/0015-merge-agent-pull-requests-by-risk-tier.md) | Merge agent pull requests by risk tier |
| [0016](../adr/0016-start-todays-reads-at-launch-not-in-route-loaders.md) | Start Today's reads at launch, not in route loaders |
| [0017](../adr/0017-operate-through-a-separate-admin-app-per-environment.md) | Operate through a separate admin app per environment, gated by a Cognito group, fed by a per-call LLM record |
| [0018](../adr/0018-a-resident-can-re-date-a-completion-up-to-30-days-back.md) | A Resident can re-date a Completion up to 30 days back (amends 0014; amended by 0031 and 0038) |
| [0019](../adr/0019-take-bank-data-from-pluggy-with-per-user-credentials-encrypted-by-the-app.md) | Take bank data from Pluggy with per-User credentials encrypted by the app |
| [0020](../adr/0020-voice-commands-send-chore-titles-and-the-residents-words-behind-a-confirmation.md) | Voice commands send Chore titles and the Resident's words to the LLM, behind a confirmation (amended by 0035) |
| [0021](../adr/0021-a-closed-card-bill-takes-the-banks-total.md) | A closed card bill takes the bank's total; the app computes only the open bill |
| [0022](../adr/0022-a-shared-bedrock-design-system-amends-0007-and-0009-for-adopting-apps.md) | A shared Bedrock design system amends 0007 and 0009 for apps that adopt it |
| [0023](../adr/0023-move-finances-into-a-second-installable-app-named-revenue.md) | Move Finances into a second installable app named Revenue (amended by 0034) |
| [0024](../adr/0024-the-current-month-counts-the-card-bill-still-to-pay.md) | The current month counts the card bill still to pay: the closed one until paid, then the open one |
| [0025](../adr/0025-responsibility-binds-allocation-not-residents.md) | Responsibility binds Allocation, not Residents |
| [0026](../adr/0026-read-grocery-receipts-from-sefaz-with-an-ai-read-photo-as-a-confirmed-fallback.md) | Read grocery receipts from SEFAZ, with an AI-read photo as a confirmed fallback |
| [0027](../adr/0027-the-finance-chat-sends-a-users-own-finances-to-the-model-through-read-only-tools.md) | The finance chat sends a User's own Finances to the model through read-only tools |
| [0028](../adr/0028-render-design-artboards-in-ci-with-a-stand-in-for-the-canvas-runtime.md) | Render design artboards in CI with a stand-in for the canvas runtime (amended by 0030 and 0036) |
| [0029](../adr/0029-undoable-task-and-chore-actions-are-sent-when-their-toast-closes.md) | Undoable Task and Chore actions are sent when their Toast closes (amended by 0035) |
| [0030](../adr/0030-measure-design-pairs-by-element-box-matched-through-bedrocks-data-slot.md) | Measure design pairs by element box, matched through Bedrock's `data-slot` (amended by 0037) |
| [0031](../adr/0031-any-resident-can-correct-a-completions-time-and-residents.md) | Any Resident of the Home can correct a Completion's time and Residents (amends 0018; amended by 0035 and 0038) |
| [0032](../adr/0032-the-projection-follows-the-bank-balance.md) | The Projection follows the bank balance |
| [0033](../adr/0033-a-pantry-items-duration-is-days-per-amount-over-whole-cycles.md) | A Pantry item's duration is days per amount over whole cycles |
| [0034](../adr/0034-revenue-offers-sign-up-into-the-shared-pool-amends-0023.md) | Revenue offers sign-up into the shared pool (amends 0023) |
| [0035](../adr/0035-voice-actions-may-apply-after-a-visible-timer-amends-0020.md) | Voice actions may apply after a visible timer; names and earlier turns reach the model (amends 0020, 0029 and 0031) |
| [0036](../adr/0036-a-designer-agent-owns-the-artboards-in-the-repo-amends-0028.md) | A designer agent owns the Homeowner and Revenue artboards in the repo (amends 0028) |
| [0037](../adr/0037-ui-screenshots-fails-on-a-new-or-worse-measured-difference-amends-0030.md) | `ui-screenshots` fails on a new or worse measured difference (amends 0030) |
| [0038](../adr/0038-points-follow-the-day-plan-and-settle-after-the-correction-window.md) | Points follow the Day Plan and settle after the correction window (supersedes 0003 and 0014; amends 0018 and 0031) |
| [0039](../adr/0039-the-global-ranking-is-opt-in-under-a-nickname.md) | The global Ranking is opt-in under a Nickname |
| [0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md) | Plan from what Residents do, with the baseline as the only allocator (supersedes the allocation part of 0004; amends 0003 and 0014) |
| [0041](../adr/0041-the-weekly-insight-sends-names-chore-titles-and-the-readers-own-week-to-the-model.md) | The weekly insight sends names, Chore titles and the reader's own week to the model |

## Keeping this current

A pull request that adds a module, entry point, AWS resource, data table or external service updates these pages in the same pull request, and flips "planned" to "built" where it applies. On an epic, its last ticket does this for all of them.

The pages hold flows, boundaries between modules, invariants, decisions and diagrams. Signatures, route bodies, per-function behaviour and test lists stay in the code, and what the code cannot say goes in a doc comment there. Each page has a [word limit](../development.md#word-limits) that only goes down.
