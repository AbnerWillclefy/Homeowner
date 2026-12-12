# Homeowner

The v1 spec is issue #1; each ticket is a child issue linking back to it. Domain terms live in `GLOSSARY.md`, decisions in `docs/adr/`. Local setup is under "Run everything locally" in `README.md`; test, migration, build and configuration commands are in `docs/development.md`.

Every session and subagent writes code by the Ponytail ruleset (v5.1.0, from DietrichGebert/ponytail):

@AGENTS.md

## The team

Each role is a subagent in `.claude/agents/`. Every comment or issue posted on GitHub starts with the role speaking, for example `**Senior Engineer:**`, because all of them post from the same account. In GitHub Actions runs, run subagents in the foreground and wait for them: the run ends when the main session stops.

| Role | Owns |
|---|---|
| `product-manager` | What gets built: user stories, acceptance criteria, tickets |
| `software-architect` | How the system is shaped: design overviews, ADRs |
| `senior-engineer` | Technical refinement of tickets and technical explanations |
| `backend-engineer` | Go, migrations, Terraform |
| `frontend-engineer` | The React PWA |
| `designer` | The artboards in `docs/design/homeowner/` and `docs/design/revenue/` (`docs/design/method.md`); no app code |

## The pipeline

Each stage is a workflow in `.github/workflows/` started by a label or an event. A human acts at four points: requesting a feature, choosing a design ticket's direction, labelling a ticket `implement`, and approving or merging the pull requests whose risk tier needs them.

1. Issue labelled `feature-request`: the architect posts a design overview, the product manager creates the tickets as its sub-issues, and the request becomes an `epic` labelled `needs-refinement`. Epics are not worked directly and stay off the board's columns.
2. Request labelled `needs-refinement`: the senior engineer refines each of its open tickets and labels them `ready-for-agent`.
3. Design ticket refined, or any issue labelled `design` (`design.yml`, `docs/agents/design.md`): the designer opens the artboards' pull request when the ticket's direction is settled; otherwise it posts 2 or 3 rendered directions on the issue and revises them from the maintainer's comments until the maintainer writes `aprovado`, then opens it. The maintainer chooses the direction, and the artboards' pull request is at least `medium`, so it also needs the maintainer's approval.
4. Ticket labelled `implement`: the engineers build it and open a pull request (see Working a ticket).
5. Pull request opened: Claude reviews it, then the engineer applies the valid findings once and labels the pull request `review-addressed`. If `ui-screenshots` fails on an agent pull request's head, `ui-screenshots-fix.yml` takes that label off and the engineer fixes the failure, up to two rounds and then `needs-human`. Every finding gets answered: resolve its thread once fixed, or reply why it is rejected and resolve it (`gh api graphql` with `resolveReviewThread`). An unresolved Claude thread blocks the automatic merge. A `(design)` finding (the screen differs from its artboard) is never rejected: it is fixed, or the gap goes back to the epic's refinement, and any reply on it other than "Fixed: …" blocks the automatic merge.
6. The pull request's risk tier decides who merges it (`docs/agents/pr-risk.md`): `merge-by-risk.yml` merges `low` once checks and review are clean, and `medium` once the maintainer also approves; the maintainer merges `high`. The deploy to staging runs on the merge.
7. Every Monday `review-lessons.yml`: the senior engineer turns recurring accepted findings into rules in the area's `CLAUDE.md` (`backend/`, `web/`, `admin/`, `infra/`, `revenue/`) and recurring rejected ones into suppressions in `REVIEW.md`, in a pull request the maintainer merges (`.claude/skills/review-lessons/SKILL.md`). Reply on a finding's thread only to reject it: a reply counts as a rejection.

A change that fits one pull request skips stage 1: file it as a single ticket with acceptance criteria and label it `needs-refinement`. The maintainer brings in both kinds with `/idea` (`.claude/skills/idea/SKILL.md`).

## Building a ticket

Every ticket is refined for the agents. The maintainer is learning Go, AWS and system design, and builds a ticket one of two ways: labelling it `implement` for the pipeline, or locally with `/ticket <n>`, where Claude writes the code and teaches as it goes (see `.claude/skills/ticket/SKILL.md`). The review-fix stage skips pull requests not authored by `homeowner-agents`, so a `/ticket` pull request gets its review applied locally with the maintainer. Each ticket's `### Learning focus` names the concepts it exercises. `ready-for-human` is reserved for tickets that need a step no agent can take, such as a purchase, console access or a secret; the implement stage refuses them. When the maintainer asks a question on a ticket or pull request, teach: answer it, explain the concept, and point to the relevant code or docs.

## Architecture documentation

`docs/architecture/` describes the system as built, owned by `software-architect`. A documentation ticket is delegated to `software-architect`. A pull request that changes the system's shape (a new module, entry point, AWS resource, data table, or external service) updates `docs/architecture/` in the same pull request, unless its ticket belongs to an epic: an epic's tickets build in parallel and their doc edits conflicted, so its last ticket, blocked by all the others, updates `docs/architecture/` for the whole epic. Diagrams are Mermaid, so GitHub renders them.

## Working a ticket

- Work exactly one ticket per session. Before starting, confirm every issue in its "Blocked by" list is closed; if not, comment which one blocks it and stop.
- Read the ticket's `## Technical notes` first; they are the senior engineer's plan.
- A design ticket (its notes say `**Owner:** designer`) is built by the design stage, not by `implement`: an implement session comments that the ticket goes to the design stage, removes `implement`, and stops. The maintainer adds `design` to start it.
- Delegate by area: Go, migrations and Terraform to `backend-engineer`; the React PWA to `frontend-engineer`. No engineer edits the artboards beyond ADR 0030's render-only fix: a screen that needs a design change waits for a design ticket. A ticket that spans both runs backend first, so the frontend builds against a real API.
- Before opening the pull request, check every acceptance criterion yourself and point to the test or code that meets it. Fix anything not met.
- A pull request that changes UI is checked in both locales, pt-BR first: most Residents use the app in Brazilian Portuguese, and its longer words are what break layouts. Prefer the shorter pt-BR wording when two are equally clear (`DESIGN.md`, The Portuguese First Rule). The `ui-screenshots` check takes the screenshots itself and puts them in the description, so leave `### pt-BR` and `### English` empty: web screens in pt-BR and dark mode at phone width, each state as Before (main), After (this pull request) and its artboard with a caption, the changed elements outlined in red (`web/e2e/pairs/`), under `### pt-BR`; a new screen shows only After and its artboard; a `bedrock/`-only change gets its changed showcase sections under both headings. A pull request that changes `revenue/` shows the whole screen in pt-BR and dark mode instead, at phone width under `### Mobile` and at desktop width under `### Desktop`; the check takes them itself against `.github/scripts/revenue-fake-api.mjs`, each as Before (main), After and its artboard with the changed elements outlined in red and the width as caption (a new route shows only After and its artboard), so leave both headings empty. A pull request that changes only artboards in `docs/design/homeowner/` or `docs/design/revenue/` gets Before and After of each changed artboard in each state its props declare, outlined the same way, under `### pt-BR`, which you also leave empty.
- Small commits, imperative and lowercase after a conventional prefix, for example `feat(allocation): honour restrictions on demands`.
- Write the pull request description from `.github/pull_request_template.md` (pass it with `gh pr create --body-file`). It is for the human who merges, not the AI reviewer: why the change exists, what changes, its risk tier and what can go wrong, how it was tested, how to revert it, and each acceptance criterion with how it is met. It starts with `Closes #<issue-number>`.
- Pick the risk tier from `docs/agents/pr-risk.md`: at least the floor its paths set, and the higher tier when unsure. A `high` pull request says why it is high and gives exact revert steps. The `pr-risk` check fails if a section is empty or the tier is under the floor. If a later push changes what the pull request does, update the description to match.
- Never merge. `merge-by-risk.yml` or a human merges, by risk tier.
- You may add new workflows under `.github/workflows/`, but never modify `agent-*.yml`, `claude.yml` or `claude-code-review.yml`. Changes to the pipeline itself are made by a human.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `AbnerWillclefy/Homeowner`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one root `GLOSSARY.md` plus `docs/adr/`. See `docs/agents/domain.md`.
