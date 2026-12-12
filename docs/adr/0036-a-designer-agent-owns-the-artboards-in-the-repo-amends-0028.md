# 0036: A designer agent owns the artboards in the repo (amends 0028)

[ADR 0028](0028-render-design-artboards-in-ci-with-a-stand-in-for-the-canvas-runtime.md) took the design canvas (claude.ai) as the source of truth: a design change was made in the canvas first and copied into `docs/design/`. In practice nobody owned the design. Artboard tickets went to the frontend engineer, whose technical notes already picked the placement, wording and components, with no references and no alternatives, and the maintainer corrected the UI after it was built. The canvas also needs a person at a browser, which the pipeline cannot do.

## Decision

- **The repo is the source of truth for `docs/design/homeowner/` and `docs/design/revenue/`.** They are no longer copies of the canvas. `docs/design/bedrock/` stays a copy of the canvas.
- **A `designer` agent draws them** (`.claude/agents/designer.md`), following `docs/design/method.md`. It writes no app code. The frontend engineer builds screens and no longer edits these folders, except the render-only fix of [ADR 0030](0030-measure-design-pairs-by-element-box-matched-through-bedrocks-data-slot.md).
- **The design stage** (`.github/workflows/design.yml`, `docs/agents/design.md`) runs it on a design ticket (its notes say `**Owner:** designer`) once refined, or on any issue labelled `design`. When the ticket's direction is settled it opens the artboards' pull request. When it is open it posts 2 or 3 rendered directions on the issue and revises them from the maintainer's comments until the maintainer writes `aprovado`, then opens the pull request.
- **The maintainer decides twice:** the direction on the issue, and the artboards' pull request, whose risk floor is `medium`, so it never merges without the maintainer's approval.
- **The mode is decided by a tested script, not the model** (`.github/scripts/design-stage.sh`), and each mode gets only the tools it needs: the run that proposes directions cannot push, comment or open a pull request, and the run that can push cannot fetch web pages.

## Considered

- **Drawing in Claude Design from the pipeline:** it has no API the workflow can drive, and the result would still need copying into the repo.
- **The frontend engineer keeping the artboards:** today's situation, where the look is decided in technical notes and corrected after the build.
- **Directions as a draft pull request:** it would pass through review, the risk check and the screenshot check for something nobody has chosen yet. Images on the issue are cheaper and keep the discussion where the ticket is.

## Consequences

- ADR 0028's "the design changes in the canvas first and is copied to `docs/design/`" and its consequence "changing the artboards in the canvas first" no longer hold for `homeowner/` and `revenue/`: a design change comes through a design ticket.
- The artboards are drawn for the stand-in `dc-runtime.js`, so an artboard that uses a canvas feature the stand-in lacks fails in the designer's own run, not later in a screen's pull request.
- The direction images live on a branch per issue, `design-directions/<n>`, deleted when the issue closes; the images in its old comments then break.
- `agent-review-fix.yml` and `agent-resolve-conflicts.yml` still act as "backend-engineer or frontend-engineer" on every agent pull request; only a human may edit them, so until then findings on an artboards' pull request are applied by the frontend engineer.
