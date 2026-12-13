# The design method

How the `designer` agent (`.claude/agents/designer.md`) draws the artboards in `docs/design/homeowner/` and `docs/design/revenue/`, and the list it checks its own renders against before showing them. The repo is the source of truth for those two folders ([ADR 0036](../adr/0036-a-designer-agent-owns-the-artboards-in-the-repo-amends-0028.md)); `docs/agents/design.md` describes the stage that runs it.

## 1. References first

Look before drawing, in this order:

1. **Bedrock.** The components in `docs/design/bedrock/components/` and their specs. A screen is built from these; a direction that needs a part Bedrock lacks names it, and it becomes a Bedrock ticket.
2. **This repo.** The artboards next to the one you draw in `docs/design/homeowner/` or `docs/design/revenue/`, so a new screen looks like its siblings.
3. **Outside sources.** Apps that solve the same problem well. Link each one in the comment. Third-party screenshots are linked, never downloaded, committed or posted.

## 2. Shneiderman's eight golden rules

1. **Be consistent.** The same action has the same name, place and look on every screen.
2. **Serve frequent and new users.** The common path is short; the rare one is findable.
3. **Give feedback.** Every action shows that it happened.
4. **Close each flow.** A sequence of steps has a clear end.
5. **Prevent errors.** Make a wrong choice impossible before explaining it.
6. **Let actions be undone.** Prefer undo over a confirmation (ADR 0029).
7. **Keep the user in control.** Nothing moves or changes on its own without a way to stop it.
8. **Reduce memory load.** Show what the user needs on the screen; never make them remember it from another.

## 3. The 8px grid

Spacing, sizes and gaps are multiples of 8px, with 4px allowed for small gaps inside a component. It is the same rule `.github/scripts/spacing-grid.mjs` enforces on the app's code (`docs/development.md`, Spacing grid), so an off-grid artboard draws a screen the code cannot build.

## 4. WCAG 2.2 AA, checked

- Text contrast at least 4.5:1, large text and controls 3:1, in both themes. Compute it from the values in `docs/design/bedrock/tokens.json`, never by eye.
- Touch targets as Bedrock sets them (`bedrock/README.md`).
- Nothing is told by colour alone: a state also has a word or an icon.
- The layout holds at the largest text size.

## 5. pt-BR first

Draw in Brazilian Portuguese, with the words of `docs/glossary-pt-BR.md` (`DESIGN.md`, The Portuguese First Rule). Its longer words are what break layouts. Prefer the shorter of two equally clear wordings.

## 6. Every state drawn

Each state the ticket's constraints list (empty, loading, error, full, a Sheet open) is a declared prop on the artboard, a boolean or an enum in `data-props`, so `artboardStates` in `.github/scripts/artboard-screenshots.mjs` renders each one and the artboards' pull request shows them all. Every artboard also takes `theme` (`dark` or `light`).

## The maintainer's known preferences

- **Rarely used actions stay quiet:** ghost or tertiary weight, never primary. The primary action is the one done most.
- **Illustrations keep one subject on a coloured field with few details.**

Add a preference here when the maintainer states one in a direction round.

## Self-check before showing

Read each rendered PNG and check:

- [ ] Every part comes from Bedrock, or the gap is named.
- [ ] None of the eight golden rules is broken; the comment says which ones shaped the choice.
- [ ] Spacing is on the 8px grid.
- [ ] Contrast computed from `tokens.json` passes AA in dark and light; targets meet Bedrock's minimum (`bedrock/README.md`).
- [ ] The pt-BR copy fits without truncation at 390px.
- [ ] Rarely used actions are quiet; illustrations have one subject on a coloured field.
- [ ] In final mode, every state the ticket lists is a declared prop and renders.
