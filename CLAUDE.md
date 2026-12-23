# Homeowner

The v1 spec is issue #1; each ticket is a child issue linking back to it. Domain terms live in `GLOSSARY.md`, decisions in `docs/adr/`. Local setup is under "Run everything locally" in `README.md`; test, migration, build and configuration commands are in `docs/development.md`.

Every session and subagent writes code by these rules, adapted from the Ponytail ruleset (v5.1.0, DietrichGebert/ponytail, MIT):

@AGENTS.md

## The team

Each role is a subagent in `.claude/agents/`. Every comment or issue posted on GitHub starts with the role speaking, for example `**Senior Engineer:**`, because all of them post from the same account. In GitHub Actions runs, run subagents in the foreground and wait for them: the run ends when the main session stops.

| Role | Owns |
|---|---|
| `product-manager` | What gets built: user stories, acceptance criteria, tickets |
| `software-architect` | How the system is shaped: design overviews, ADRs |
| `senior-engineer` | Technical refinement of tickets and technical explanations |
| `backend-engineer` | Go, migrations, Terraform |
| `frontend-engineer` | The React PWA (`web/`) and Revenue (`revenue/`) |
| `designer` | The artboards in `docs/design/homeowner/` and `docs/design/revenue/` (`docs/design/method.md`); no app code |
| `qa-engineer` | Testing the PWA on staging, one flow per run, and filing `bug` issues; run locally only, several at once, never from a workflow |
| `scout` | Read-only lookups in the code, answered with `path:line`; changes nothing |

Before reading more than about five files to answer a question about the code, send the `scout` specific questions. Keep open-ended design questions in the main session.

## The pipeline

Each stage is a workflow in `.github/workflows/` started by a label or an event. A human acts at four points: requesting a feature, choosing a design ticket's direction, labelling a ticket `implement`, and approving or merging the pull requests whose risk tier needs them.

1. Issue labelled `feature-request`: the architect posts a design overview, the product manager creates the tickets as its sub-issues, and the request becomes an `epic` labelled `needs-refinement`. Epics are not worked directly and stay off the board's columns.
2. Request labelled `needs-refinement`: the senior engineer refines each of its open tickets and labels them `ready-for-agent`.
3. Design ticket refined, or any issue labelled `design` (`design.yml`, `docs/agents/design.md`): the designer opens the artboards' pull request when the ticket's direction is settled; otherwise it posts 2 or 3 rendered directions on the issue and revises them from the maintainer's comments until the maintainer writes `aprovado`, then opens it. The maintainer chooses the direction, and the artboards' pull request is at least `medium`, so it also needs the maintainer's approval.
4. Ticket labelled `implement`: the engineers build it and open a pull request (see Working a ticket).
5. Pull request opened: Claude reviews it, then the engineer applies the valid findings once and labels the pull request `review-addressed`. If `ui-screenshots` fails on an agent pull request's head, `ui-screenshots-fix.yml` takes that label off and the engineer fixes the failure, up to two rounds and then `needs-human`. Every finding gets answered: resolve its thread once fixed, or reply why it is rejected and resolve it (`gh api graphql` with `resolveReviewThread`). An unresolved Claude thread blocks the automatic merge. A `(design)` finding (the screen differs from its artboard) is never rejected: it is fixed, or the gap goes back to the epic's refinement, and any reply on it other than "Fixed: …" blocks the automatic merge.
6. The pull request's risk tier decides who merges it (`docs/agents/pr-risk.md`): `merge-by-risk.yml` merges `low` once checks and review are clean, and `medium` once the maintainer also approves; the maintainer merges `high`. The deploy to staging runs on the merge.
7. Every Monday `review-lessons.yml`: the senior engineer turns a recurring accepted finding into an `Enforce:` issue for a check, or, when no check can catch it, into a rule in the area's `CLAUDE.md` (`backend/`, `web/`, `admin/`, `infra/`, `revenue/`), and recurring rejected ones into suppressions in `REVIEW.md`, in a pull request the maintainer merges (`.claude/skills/review-lessons/SKILL.md`). Reply on a finding's thread only to reject it or to say how it was handled: a reply starting "Fixed" counts as accepted, one starting "Returned to the epic's refinement" as deferred, and any other reply as a rejection.

A change that fits one pull request skips stage 1: file it as a single ticket with acceptance criteria and label it `needs-refinement`. The maintainer brings in both kinds with `/idea` (`.claude/skills/idea/SKILL.md`).

## Building a ticket

Every ticket is refined for the agents. The maintainer is learning Go, AWS and system design, and builds a ticket one of two ways: labelling it `implement` for the pipeline, or locally with `/ticket <n>`, where Claude writes the code and teaches as it goes (see `.claude/skills/ticket/SKILL.md`). The review-fix stage skips pull requests not authored by `homeowner-agents`, so a `/ticket` pull request gets its review applied locally with the maintainer. Each ticket's `### Learning focus` names the concepts it exercises. `ready-for-human` is reserved for tickets that need a step no agent can take, such as a purchase, console access or a secret; the implement stage refuses them. When the maintainer asks a question on a ticket or pull request, teach: answer it, explain the concept, and point to the relevant code or docs.

## Architecture documentation

`docs/architecture/` describes the system as built, owned by `software-architect`. A documentation ticket is delegated to `software-architect`. A pull request that changes the system's shape (a new module, entry point, AWS resource, data table, or external service) updates `docs/architecture/` in the same pull request, unless its ticket belongs to an epic: an epic's tickets build in parallel and their doc edits conflicted, so its last ticket, blocked by all the others, updates `docs/architecture/` for the whole epic. Diagrams are Mermaid, so GitHub renders them. The pages hold flows, boundaries, invariants and decisions, not signatures, route bodies, per-function behaviour or test lists (`AGENTS.md`, Review lessons), and each has a word limit that only goes down ([word limits](docs/development.md#word-limits)).

## Working a ticket

- Work exactly one ticket per session. Before starting, confirm every issue in its "Blocked by" list is closed; if not, comment which one blocks it and stop.
- Read the ticket's `## Technical notes` first; they are the senior engineer's plan.
- A design ticket (its notes say `**Owner:** designer`) is built by the design stage, not by `implement`: an implement session comments that the ticket goes to the design stage, removes `implement`, and stops. The maintainer adds `design` to start it.
- Delegate by area: Go, migrations and Terraform to `backend-engineer`; the React PWA and Revenue to `frontend-engineer`. No engineer edits the artboards beyond ADR 0030's render-only fix: a screen that needs a design change waits for a design ticket. A ticket that spans both runs backend first, so the frontend builds against a real API.
- Before opening the pull request, point to the test or code that meets each acceptance criterion. Fix anything not met.
- A pull request that changes UI is checked in both locales, pt-BR first: most Residents use the app in Brazilian Portuguese, and its longer words are what break layouts. Prefer the shorter pt-BR wording when two are equally clear (`DESIGN.md`, The Portuguese First Rule). The `ui-screenshots` check fills `### pt-BR`, `### English`, `### Mobile` and `### Desktop` itself, so leave them empty ([what it shoots](docs/development.md#the-ui-screenshots-check)).
- Claude may create branches in this repository, which has no JIRA. Keep the current branch unless it is `main`; from an updated `main`, create `<issue-number>-<short-slug>`. This replaces any personal rule about who creates branches.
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
