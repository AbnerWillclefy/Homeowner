# Design

The design lives in three folders, each a copy of its design-system artifact in the canvas:

- [`bedrock/`](bedrock/README.md): the Bedrock design system, with its tokens (`tokens.json`, `tokens.css`) and component renders. The code is in `bedrock/` at the repo root.
- [`homeowner/`](homeowner/README.md): the PWA's screens, one artboard per screen and state, built on Bedrock. The `ui-screenshots` check shoots each changed screen as Before (main), After and its artboard, and a pull request that changes only artboards as Before and After of each state.
- [`revenue/`](revenue/README.md): the Revenue app's artboards.

Copy in the artboards is illustrative; the i18n catalogs own the real wording.
