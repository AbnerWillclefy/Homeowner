# Pull request risk tiers

Every pull request into `main` states how risky it is to merge, and the tier decides who merges it. Merging to `main` deploys staging, never production: production still goes out only through a release pull request the maintainer merges.

The change sets the tier, not who wrote it. The engineer who opens the pull request picks the tier in its description; the changed paths set a floor it cannot go under ([ADR 0015](../adr/0015-merge-agent-pull-requests-by-risk-tier.md)).

## The tiers

| Tier | Typical changes | Who merges |
|---|---|---|
| `low` | Docs, copy and translations, tests, styling, refactors with no change in behaviour, a small fix with a test that shows it, new behaviour behind a flag that is off | `merge-by-risk.yml`, once every check has passed or been skipped (its paths did not change), Claude's latest review of the head commit raised nothing, and every Claude review thread is resolved |
| `medium` | Ordinary product changes: a new screen or endpoint, a changed rule a Resident sees, an additive migration, dependency updates, the API's wiring, the service worker | `merge-by-risk.yml`, under the same conditions plus the maintainer's approval of the head commit |
| `high` | CI and deploy workflows, the agents' instructions, Terraform, sign-in, operations scripts, a migration that drops, renames or rewrites data or edits an old migration, anything that could lose a Resident's data or lock them out | The maintainer, by hand |

When unsure between two tiers, pick the higher one. A pull request labelled `needs-human` or `do-not-merge`, or where the maintainer's latest review requests changes, is never merged automatically. The maintainer's own pull requests (from `/ticket`) are always merged by hand.

## Path floors

Some changes are risky whatever the description says, so the changed paths set a floor the tier cannot go under. The exact list is `floor_for` in `.github/scripts/pr-risk.sh`, the one place the rules live; its test for SQL that drops, renames or rewrites data is in `.github/scripts/destructive-sql.sh`, which `release-order.sh` reads too; each `pr-risk` run prints the floor it found and why. In short:

- **high**: CI and the pipeline (`.github/`, `.claude/`), the agents' instructions (any `CLAUDE.md`, `AGENTS.md`, `REVIEW.md`), Terraform (`infra/`), operations scripts, sign-in (`web/src/domains/auth/`, `revenue/src/auth/`, `shared/auth/`), accounts and invites, the API's authentication middleware and CORS policy, a non-SQL file in `backend/migrations/`, a migration that edits an old one or drops, renames or rewrites data, and raising a screen check's exemption bound in `web/e2e/pairs/screens.ts` or removing its assertion in `screens.test.ts`. Test files there count too.
- **medium**: a new migration, the allocator and its referee (ADR 0004), how the API starts or is wired, dependencies, the service worker, and an artboard in `docs/design/homeowner/` or `docs/design/revenue/` (the whole folder: the maintainer approves the design, [ADR 0036](../adr/0036-a-designer-agent-owns-the-artboards-in-the-repo-amends-0028.md)).
- Anything else has no floor. A renamed file counts under its old and new paths, and a migration, `screens.ts` or `screens.test.ts` that GitHub returns no diff for counts as high.

A path with no floor can still be medium or high: the engineer judges it against the tiers above. Change `floor_for` and `.github/scripts/pr-risk.test.sh` together, and for `destructive-sql.sh` run `release-order.test.sh` too.

## The description

The template is `.github/pull_request_template.md`. It is written for the human who merges, because the AI reviewers already read the diff and the ticket. The `pr-risk` check fails until it has:

- **Risk:** on its own line under `## Risk`, as `**Risk:** low`, `medium` or `high`, at least the path floor, with a sentence on why.
- **Why**, **What changes**, **What can go wrong**, **How it was tested** and **How to revert** filled in.
- **Diagrams**, when the pull request changes `backend/` or `infra/`: a Mermaid block under `### Diagrams`, or the one line `No diagrams: <why>` (tests only, docs only, or a refactor with no change in behaviour). Other pull requests leave it out.

- Every `- [ ]` line under `## Acceptance criteria` is ticked, or ends with `not checked: <why>`.
- No acceptance criterion about an artboard says `partly`, `partially`, `not built`, `not met`, `differ` or `differs`: the app matches its artboard, and a gap is decided in the epic's refinement (#939).

For `high`, the Risk section says why it is high and why it cannot be made smaller, and How to revert gives exact steps, including what a revert leaves behind (a migration, Terraform resources, data written meanwhile, a service worker cached on phones).

The check then labels the pull request `risk:low`, `risk:medium` or `risk:high`. The label is the higher of the stated tier and the floor, so it can be raised by editing the description, never lowered under the floor.

## How a merge happens

`merge-by-risk.yml` runs when CI, Claude's review, the review fix or the `pr-risk` check finishes (the last one also runs on the maintainer's reviews), and each run checks every open agent pull request. It runs from `main`, so a pull request cannot change the rules that merge it, and it reads the tier again from scratch. It merges with the agents' token, so the push to `main` starts **Deploy staging**, and with `--match-head-commit`, so a push after the checks stops the merge. If Slack is set up, it posts each merge.

`review-addressed` is taken off while `ui-screenshots` fails on the head (`ui-screenshots-fix.yml`), so an agent pull request waits for the fix. A measured difference over 4px that is new or worse than on main fails `ui-screenshots` too (ADR 0037).

To run it by hand: Actions, **Merge by risk**, Run workflow, optionally with a pull request number.

A Claude thread blocks the merge while it is unresolved, and a `(design)` finding (a screen that differs from its artboard) also blocks once anyone but Claude replied to it with anything but "Fixed: …", resolved or not: a design finding is fixed, never rejected, so a reply hands the merge to the maintainer (`claude-open-threads.sh`).

A new migration whose number is not above `main`'s newest at that moment blocks the merge (`check_migration_order` in `merge-by-risk.sh`), and on a `high` pull request it shows as a failing `migration-order` commit status.

What counts as a Claude finding is defined twice: in `.github/scripts/claude-findings.sh` and in the gate of `agent-review-fix.yml`, which only a human may edit. Keep the two the same; when that workflow is next edited, it should call the script instead.

A new CI workflow on pull requests must be registered in two places, or low-risk pull requests either merge without it or wait for another wake-up: its workflow name in the `workflows:` list of `merge-by-risk.yml`, and its check name in `required_checks` in `merge-by-risk.sh`. Every pull request workflow runs on every pull request and has no workflow-level `paths:` (a filtered workflow reports no check at all, so a required one would wait forever). `release-order` is the one pull request workflow with a `branches:` filter, because it is for `production` only, and it is in neither list. A first job `<check>-changes` runs `.github/scripts/changed-apps.sh` and the check job runs only when its app changed, so a check whose paths did not change shows as skipped. A skipped required check counts as passed; a failed or pending one, or one that never reported, blocks. Name the changes job `<check>-changes`, never just `changes`: `merge-by-risk.sh` keeps only the latest check per name, and a shared name would let one workflow's passing job hide another's failed one. `merge-by-risk.test.sh` fails when a required check's workflow has a `paths:` filter. `mutation` is only in the first list while it just warns (#1307): the merge still waits for it when it is running, and stops if a run breaks.

## Reverting

Revert the merge commit from the pull request page (Revert button) or with `git revert -m 1 <merge-sha>`, and merge the revert pull request: staging redeploys. Migrations are expand-only, so a reverted feature leaves its new tables in place; that is expected. Follow the pull request's own How to revert for anything else.
