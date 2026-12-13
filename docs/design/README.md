# Design

The design lives in three folders. The repo is the source of truth for `homeowner/` and `revenue/`: the `designer` agent draws them through the design stage, following [`method.md`](method.md) ([ADR 0036](../adr/0036-a-designer-agent-owns-the-artboards-in-the-repo-amends-0028.md), `docs/agents/design.md`). `bedrock/` is still a copy of its design-system artifact in the canvas.

- [`bedrock/`](bedrock/README.md): the Bedrock design system, with its tokens (`tokens.json`, `tokens.css`) and component renders. The code is in `bedrock/` at the repo root.
- [`homeowner/`](homeowner/README.md): the PWA's screens, one artboard per screen and state, built on Bedrock. The `ui-screenshots` check shoots each changed screen beside its artboard ([how](../development.md#the-ui-screenshots-check)).
- [`revenue/`](revenue/README.md): the Revenue app's artboards.

Copy in the artboards is illustrative; the i18n catalogs own the real wording.
