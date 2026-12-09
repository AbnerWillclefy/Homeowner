# EntryLayout

The page of the sign-in, sign-up and confirmation screens of both apps (drawn in `EntryFlow.dc.html` and `entry.css` of each app). **Core** layer.

- **When to use**: a screen of the account flow, before the person is signed in. **When not**: any screen inside the app (use `PageHeader`).
- **Anatomy**: a hero block (`hero`) with the app's illustration, and a panel with the title and subtitle (`PageHeader`), the form, and a footer for the links and `Preferences`. The panel is not a card: it has no border or surface of its own, as on the artboards.
- **Phone**: one column. The hero block is 224px tall (128px in landscape), rounded at the bottom; the panel is below it. **Desktop** (`bp-desktop`): two columns of equal width, the hero block on the left and the form centred in the panel, at most 400px wide.
- **Steps**: `stepKey` names the step on show. A new value remounts the panel with a fade and a 8px slide from below (`--duration-base`). `celebrate` pops a check badge in on the hero block (`--duration-slow`). Both sit behind `motion-safe:`, nothing loops.
- **Colour**: `entry-accent`, `entry-accent-soft` and `on-entry-accent` colour the badge. They default to `brand`, `brand-soft` and `on-brand`; an app overrides them in light and dark with a primitive of the spec (`var(--blue-41)`), never a hex. The accent must pass 4.5:1 on `surface`, on `entry-accent-soft` and with `on-entry-accent` on it (`tokens.test.ts`; `contrastRatio` is exported from Core for an app's own test).
- **Content**: the layout has no strings. The title is sentence case and wraps, never truncated.
- **Accessibility**: the panel is the page's `<main>`. The title is the screen's only `<h1>`. Focus moves to it on mount and whenever `stepKey` changes, because each step is a new screen to a screen reader; nothing else takes focus. The illustration is `aria-hidden` (the app's SVG). Headings in the footer start at `h2`. The page is `min-h-dvh`, never a fixed height, so large text and the soft keyboard scroll the page.

The consumer provides `illustration`, `title`, `subtitle`, the form as `children`, `footer`, and optionally `stepKey` and `celebrate`.
