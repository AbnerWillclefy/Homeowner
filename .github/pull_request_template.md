Closes #<!-- issue number -->

<!--
Written for the human who reviews and merges this, not for the AI reviewer: the reviewer already reads the diff and the ticket.
Say what a person needs to decide to merge it, in plain words. Every section is checked by the pr-risk workflow.
Tiers and merge rules: docs/agents/pr-risk.md.
-->

## Why

<!-- The problem this solves and for whom, in two or three sentences, for someone who has not read the ticket. -->

## What changes

<!-- Behaviour before and after, as a Resident or the system sees it. Then the two to four files a reviewer should read first, and why. -->

### Diagrams

<!-- Only when this pull request changes backend/ or infra/ (CI checks it). Other pull requests delete this section.
Show the change as Mermaid diagrams, up to three plain lines under each, no Go jargon. Label them **Before** / **After** in bold, not as headings.
- Where it sits: the diagram from the matching docs/architecture/ page, Before (main) and After (this pull request).
  Mark new or changed nodes in red: a classDef with a red stroke, linkStyle for edges; in a sequenceDiagram wrap new steps in rect rgb(...).
- Sequence: one sequenceDiagram per new or changed endpoint or flow (client, handler, service, database or external API), with what goes in and out.
- Data: with a migration, an erDiagram Before / After of only the tables it touches. If red styling does not render, add a "-- new" or "-- changed" note on each changed column.
- Infrastructure: with infra/, a Before / After of the AWS resources it touches.
Tests only, docs only, or a refactor with no change in behaviour: replace everything with one line, "No diagrams: <why>". -->

## Risk

**Risk:** <!-- low, medium or high -->

<!-- Why this tier: what the change touches, who notices if it breaks (Residents, data, staging only) and how fast.
High: also say why it is high and why it cannot be made smaller or safer. -->

### What can go wrong

<!-- The one to three most likely ways this breaks, and how each would show up (an error, a wrong number on screen, a failed deploy). "Nothing" is not an answer. -->

## How it was tested

<!-- Commands run and what they showed, tests added, screens checked. Then what the checks would NOT catch. -->

## How to revert

<!-- Exact steps. Usually "revert the merge commit and let staging redeploy". Also say what a revert leaves behind:
a migration (expand-only, so it stays), Terraform resources, data written in the meantime, a service worker cached on phones, push subscriptions. -->

## Acceptance criteria

<!-- One line per criterion from the ticket, with the test or code that meets it. Tick each one that is met;
end any other with "not checked: <why>", or pr-risk fails. -->
- [ ] 

<!-- UI changes only: leave the screenshot headings empty, the ui-screenshots check fills them in itself (docs/development.md, The ui-screenshots check). -->
