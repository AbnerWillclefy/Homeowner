# Design: Homeowner

This file points to where the PWA's design lives and keeps the rules other files cite by name. The PWA is built on Bedrock (ADR 0022, epic #882): its tokens, type, components and look are no longer described here.

- **The design system:** [`docs/design/bedrock/`](docs/design/bedrock/README.md), the spec with its tokens (`tokens.json`, `tokens.css`), and the package in [`bedrock/`](bedrock/README.md). Colours, the Inter type scale, radii, spacing, the `chore-*` Category colours and every component are there.
- **The PWA's screens:** [`docs/design/homeowner/`](docs/design/homeowner/README.md), one artboard per screen and state. Screens are built and reviewed against them; the `ui-screenshots` check shoots each changed screen beside its artboard.
- **How the PWA uses them:** [`docs/architecture/web.md`](docs/architecture/web.md), UI layer.
- **Revenue:** [`docs/design/revenue/`](docs/design/revenue/README.md).
- **The admin app** follows `admin/design-system/homeowner-admin/MASTER.md`, with its own tokens in `admin/src/tokens.css`.

## Named Rules

**The Portuguese First Rule.** Most Residents read the app in Brazilian Portuguese, which runs about a third longer than English. Every screen is designed and checked in pt-BR as well as en-US, at the largest text size. Where two pt-BR wordings are equally clear, pick the shorter one ("5 de 5 planejados", not "5 de 5 planejados para você"). A row that holds text and an action lets the action drop to its own end-aligned line rather than squeeze the text. Never size a button, chip or row around the English label.

**The Calm at Every Number Rule.** A Streak of 0, an empty plan or a Drained day uses the same neutral colours as a good day. There is no alarm colour, exclamation mark or countdown for rest.

**The Right Thumb Rule.** The action you most want pressed is at the bottom-right or full width. The left side is for an action that should take a moment of thought, such as Refuse or Leave Home. In a dialog the confirming action is bottom-right or full width, and Cancel sits to its left or above it; a short dialog stacks its two actions full width, the confirming one at the bottom.

**The Colours Name, Never Rank Rule.** A Category colour says what kind of work it is, or, on an initials avatar, tells Residents apart. It is never used for status, urgency, success or Importance, and the Category name is always written beside it.

## Loading

First loads of page data show skeletons in the shape of what is coming, after a 300ms delay so fast loads never flash, pulsing only behind `motion-safe:`. There are no full-screen spinners. A refresh of data already on screen keeps the data and shows only a small spinner at the end of the page header, after the same delay; never a skeleton or overlay.
