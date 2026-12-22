# The design stage

The `designer` agent (`.claude/agents/designer.md`) draws the artboards in `docs/design/homeowner/` and `docs/design/revenue/` ([ADR 0036](../adr/0036-a-designer-agent-owns-the-artboards-in-the-repo-amends-0028.md)), following `docs/design/method.md`. The stage is `.github/workflows/design.yml`; which mode a run is in is decided by `.github/scripts/design-stage.sh`, tested in `design-stage.test.sh`, never by the model.

## Design tickets

A design ticket is one whose `## Technical notes` have the line `**Owner:** designer`, at the start of a line. The same notes say `**Direction:** settled (<the reference or artboard it follows>)` or `**Direction:** open`; a ticket with no `**Direction:**` line counts as open. On a design ticket the senior engineer writes only constraints (the states, the data each shows, accessibility, the artboard file names, Bedrock's limits), never the look. The `implement` stage refuses a design ticket.

## What starts a run

- **Refinement labels a design ticket `ready-for-agent`**, and none of its "Blocked by" issues is open. A blocked ticket waits: when its blockers close, the maintainer adds `design`.
- **The maintainer adds `design`** to any open issue, design ticket or not.
- **The maintainer comments** on an open issue labelled `design`, without `@claude` (a comment with `@claude` goes to `claude.yml` only). Only the repository owner's login counts: comments by anyone else, the agents' account included, start nothing.

An issue labelled `ready-for-human`, or closed, starts nothing. The label `design` means "the stage is working this issue": the first automatic run adds it, and the final run removes it when it opens the pull request, so comments after that start nothing. Adding `design` again restarts the stage.

## The modes

```mermaid
flowchart TD
    S([Design ticket refined, or labelled design]) --> D{Direction}
    D -->|settled| F[final: draw every state,<br/>open the pull request of artboards]
    D -->|open| DR[directions: 2 or 3 rendered<br/>directions in one comment]
    DR --> M([Maintainer comments])
    M -->|aprovado| F
    M -->|anything else| RV[revise: new directions<br/>steered by the comments]
    RV --> M
    F --> PR([Maintainer approves the medium pull request])
```

- **directions**: the designer draws 2 or 3 directions, renders them with `design-directions.mjs`, checks them against the method, and writes a comment with the images, a link to each reference, its recommendation, the question "which reference is closest?" and how to approve one (`aprovado <letter>`). It has no tool to push, comment, edit the issue or open a pull request; a fixed step posts the comment, and fails unless it has 2 or 3 rendered images.
- **revise**: the same, steered by every maintainer comment since the designer's last `**Designer:**` comment, and by the images in them.
- **final**: the designer draws every state as declared props, updates the folder's `README.md`, opens the pull request (risk `medium`, so the maintainer approves it), comments on each ticket this one blocks with the decided direction and what it replaces in their technical notes, and removes `design`. This run can push, so it cannot fetch web pages.

## The `aprovado` rule

A maintainer comment that is just `aprovado` (any case, optionally followed by `.` or `!`) ends the round and starts the final run. `aprovado B` (A, B or C) also names the approved direction of the last directions comment, and the final run draws that one; a bare `aprovado` leaves the designer to read the choice from the thread, usually its own recommendation. Anything longer, such as "aprovado B, mas troque o ícone", is a revision: free text always steers. Only new comments count, so an edited comment starts nothing: write a new one.

Two comments in quick succession may be answered by one run: design runs on the same issue queue one at a time, in a group of their own, and a revise run reads every maintainer comment since its last one.

## Images

- **The maintainer's**, attached to their comments on GitHub, are downloaded for the designer to read, into `.agent-scratch/`, which is never committed.
- **The directions** are pushed to the branch `design-directions/<n>`, one folder per run so earlier comments keep their images, and shown in the comment through `raw.githubusercontent.com`. The branch is deleted when the issue closes.
- **Third-party images** are linked, never downloaded, committed or posted.
