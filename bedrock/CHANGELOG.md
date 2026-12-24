# Changelog

Bedrock follows semver; before 1.0.0 a minor may break ([spec](../docs/design/bedrock/README.md)).

## Unreleased

- Core: `PageHeader` takes `brand`, a node drawn where the title is (an app's logo). The title stays the screen's one `h1`, visually hidden with `sr-only`. Without it nothing changes (#1489).

- Core: `Toast` takes `duration` (ms); without it nothing changes: a toast with an action never times out, one without closes after 5s (#1488).

- Core: a `loading` `Button` keeps the focus and is drawn at full tone: `aria-disabled` in place of `disabled`, and every activation is ignored (#1418).

- Core: in a `Sheet` with a footer, the toasts take their own room above it instead of floating over its buttons; the body gives way to them. No new prop; without a footer nothing moves (#1379).

- Core: exports `fieldClass`, the look of a field, for a button drawn as one inside `Field` (#1413).

- Core: at large text (a screen under 20em, or a row under 12rem) a `Row` wraps its title and caption in place of the ellipsis. Otherwise nothing changes. Its `li` is now a size container (#1462).

- Home: `TierEmblem` stops growing with the text at 0.3125vw per drawn pixel, so a badge does not cover its `Avatar` at large text (#1462).

- Core: in a `Sheet`, `Esc` on a `SearchField` with text clears the text; it closed the Sheet (#1413).

- Core: `Sheet` takes `headerLayout` (`stacked` puts `leading` above a centred title and subtitle, with `tools` and the ✕ on their own row at the top right; the header scrolls with the body and the footer, so a long subtitle keeps the footer reachable) and `titleRef` (the title, focusable only when it is passed), for the join prompt. Without them nothing changes (#1143).

- Core, Finance, Home: controls show their focus ring again. `outline-none` cancelled `focus-visible:outline-2` in Tailwind 4, so `Button`, `Card`, `Checkbox`, `Row`, the menu button items, `Stepper`, `Switch`, the `Table` sort header, `ListRow`, `Energy` and `TierChip` had none. A `Row` draws its ring inside its `List`, which clips (#1354).

- Core: an open `Sheet` hosts the `ToastProvider`'s toasts, so their actions can be reached by keyboard and screen reader over the modal panel. No new prop; a toast already on screen replays its entrance when a Sheet opens or closes, and is then above it, so `Esc` dismisses it first (#1344).

- Core: a `DescriptionList` label is never narrower than its longest word, and a long value (an email) wraps instead of squeezing it; `Amount` values still never break (#1333).

- Core: a `block` `SegmentedControl` keeps at least 8px at the sides of each item (it was 16px), as the Homeowner artboards draw it, so three words fit at 320px (#1245).

- Home: removes `Streak` and its `br-streak` spec: the tier chip took its place in Today's header and the PWA no longer reads a Streak (#1171).

- Home: `TierEmblem` takes `shaded`, the cut stone of the rank-up moment (one lit facet per corner and a glint, brighter at each tier), in place of the flat inner outline (#1170).

- Home: new `TierEmblem` (a flat polygon, 3 to 7 corners for Bronze to Diamante; named by `label` or `decorative`), `TierFrame` (a tier ring and corner badge around an `Avatar`) and `TierChip` (the tier button of Today's header, with a required `label`), and the `tier-*` tokens (five colours in both themes, from the Homeowner artboards' `tier.css`). (#1168).
- Core: `Sheet` takes `eyebrow`, a small muted line above the title (a label with an icon), as the Eu artboard's weekly insight Sheet draws it (#1180).

- Core: `Card` takes `onDismiss` and `dismissLabel` (a 48px round icon button in the top corner, as the TodayInsight artboard draws it), `dismissDisabled` and `dismissingLabel` (a spinner announced as a status in its place while the dismiss runs). Not with `asChild` (#1179).

- Core: `Row` takes `below`, a node on its own line under the caption (a `Badge`), as the Main artboard draws the pool row that waits for a better day (#1188).

- Home: `TaskCard` drops `status` (the brand "Assumida" badge) and takes `late`, a `warning` `Badge` with a clock under the caption row ("Atrasada há 12 dias"), as the Main artboard draws a rescue day's Task. The Check-in's Commitment is gone. When the card is under 12rem wide (320px at 200% text) the name takes its own line below the icon and the menu, which left it no width (#1188).

- Core: `SegmentedControl` and `MultiSegmentedControl` take `compact` (items stay 32px on a phone, 42px overall with a 48px hit area, as the Catalog's artboards draw them inside a Card) and `SectionHeading` takes `leading` (a tile before the title, inside the heading's row) (#1142).

- Core: `Stepper` (`Counter`) takes `showLabel` (the label at the start of a full-width 48px row, still the group's one name), `Checkbox` takes `caption` (a muted second line read with the label, wrapped) and `MultiSegmentedControl` is new: a `SegmentedControl` where any number of options is pressed, for the weekdays of the Catalog's collection questions (#1142).

- Core: `BottomBar` pads 8px on top and at the sides and `max(24px, 16px + safe area)` at the bottom, as the artboards draw it (81px with no safe area, it was 65px). Revenue and web both follow (#1129).

- Core: `EntryLayout` takes `overline` (a line in the accent above the title) and `hero` (`tall`, `medium` or `short`, the phone hero's height, default `medium` 320px), rounds its hero 24px (it was square: `rounded-3xl` is not on the scale), top-aligns the panel on a phone and draws no focus ring on the `<h1>` it focuses. `Input` draws `icon` together with `end` (#1079).

- Core: new `EntryLayout` (`data-slot="entry-layout"`): the page of the sign-in, sign-up and confirmation screens, with an illustration slot, title, subtitle, footer, an optional `stepKey` (a step transition behind `motion-safe:`, and focus on the new `<h1>`) and `celebrate` (a check badge). New tokens `entry-accent`, `entry-accent-soft` and `on-entry-accent`, defaulting to the brand colours, for an app to override. Core also exports `contrastRatio` (#1077).

- Finance: `ListRow` bleeds 8px past its list on each side (−8px margin, 8px padding), like `.br-listrow`, so its hover reaches past the content. On a row with an `action` the wrapper bleeds and the button lines up with the list's edge. The end column stacks with a 4px gap. The container needs at least 8px of inline padding (#1047).

- Core: `PageHeader` takes `back` (a control before the title in the same row; `shrink-0` is the caller's), for a phone's back link (#862).

- Finance: new `Swatch` (an 8px colour dot, by tone or Spending Category) and `ShareBar` (a 12px bar of category shares with a required `label`), drawn from the Revenue artboards (#862).

- Core: exports `EnvironmentBadge`, `base64UrlToBytes`, `bytesEqual`, `readPlatformEnv`, `isIOS`, `reminderAvailability` and the type `ReminderAvailability`; `web/` and `revenue/` dropped their identical copies (#1016).

- Core: `DescriptionList` labels wrap (`min-w-0 break-words`) instead of truncating, so a long pt-BR label such as "Saldo no fim do mês" keeps its words; the values stay on one line.

- Tests: `tokens.test.ts` also checks `border-strong` (3:1) and `danger` (4.5:1) on `surface-raised`, the pairs `web/`'s own contrast test held before `web/` dropped its tokens for Bedrock's (#897). Bedrock's tokens are now the only ones the PWA loads.

- Core: `Input` takes `icon` (a decorative icon at the start of the field, which indents its text).

- Core: `Dialog` grows five optional props, all defaulting to today's behaviour: `icon` (a danger tile above the title, `data-slot="dialog-icon"`), `description` as a node (it was a string; the paragraph and a list fit), `layout` (`stacked` is full width buttons, confirm first, then Cancel), `pending` (passing it, true or false, hands closing to the caller: confirm no longer closes the Dialog; while true the confirm button shows its spinner, both buttons are disabled and Escape is ignored) and `returnFocusRef` (like `Sheet`'s). Cancel keeps the first focus.

- Home: `TaskCard`'s `why` is optional (no why row without it) and it takes `note` (a muted line under the actions); `effort` is optional and a `done` card's meta is a check and its caption alone, as on the Hoje artboard. Core: `EmptyState` takes `compact` (16px by 24px padding).

- Core: `Field`'s hint and error zero the host's paragraph margins; `Stepper`'s value is `section-title` (18px/24px, 600) with `min-w-8`.

- Core: `Field`'s label and input zero the host's margins and the column gap is 8px; `EmptyState`'s title and message zero the host's paragraph margins; `Checkbox`'s row is 56px tall with a 16px gap; `Select` options draw the icon and label in a row with an 8px gap; `SegmentedControl` items are `body-strong` (14px, 500) and the selected one rings with `--border-strong`.

- Core: `Menu` takes `presentation` (`auto`, today's behaviour, or `dropdown`, always the dropdown, for a Menu in a `Sheet`'s `tools`); `Select` options take `icon` (drawn before the label, and in the trigger once chosen); `SegmentedControl` options take `ariaLabel`; `EmptyState` takes `secondaryAction` and an `icon` on each action, drawing both buttons large and full width.

- Core: `SegmentedControl` takes `icon` and `iconOnly` per option (an icon-only item is 44px and keeps its label as the accessible name); `Field` and `Input` take `labelEnd` (an item at the end of the label row, such as a counter); `Switch` takes `leading` (a tile before the label) and `caption` (a second line, read as the switch's description).

- Core: `Sheet` draws the phone inset at 16px (24px on the side panel), zeroes its title and subtitle margins, draws the ✕ as a round filled button, leaves the body band out when it has no `children`; `Menu` takes `filled` for the same round button; `DescriptionList` takes `divided` (hairlines between rows, strong values); `Checkbox`'s label zeroes the host's label margin.

- Core: `Sheet` grows five optional props, all defaulting to today's behaviour: `leading` (drawn before the title, a large icon), `tools` (drawn before the close button, a ⋯ `Menu`), `dismissible` (false while a write is in flight: no drag, Escape or outside tap, and a disabled close button), `closeButton` (false draws no ✕) and `size` (`full` is 92% of a phone's height). Opening a `Sheet` now moves focus to the panel itself in both trees (vaul left it on the opener), so a keyboard or screen reader starts at its title.

- Core: `SectionHeading` (the name of a group of rows: `variant` is required, `title` for the 18px heading and `label` for the 12px muted caption; optional `end` item in the row, `as` `h2` or `h3`, `id`). Its root carries `data-slot="section-heading"`. The overlays of `Sheet` (both trees) and `Dialog` carry `data-slot="scrim"`, so the pairs measure them.

- Core: `List` and `Row` (the `hm-list` card and `hm-item` row: optional leading, title, caption and trailing; 64px tall, 56px without a leading element; `asChild` for a button or link; title and caption truncate). The roots of `List`, `Row`, `PageHeader`, `Sheet`, `Dialog`, `SearchField`, `Field`, `SegmentedControl`, `Toast`, `BottomBar` and finance `ListRow` carry `data-slot` (`list`, `row`, `page-header`, `sheet`, `dialog`, `search-field`, `field`, `segmented-control`, `toast`, `bottom-bar`, `list-row`), part of the public markup. Off-grid spacing fixed: `PageHeader` gaps 8px/16px, field padding 16px, `SearchField` icon at 16px, `Toast` icon margin 4px.

- Home layer, exported as `@homeowner/bedrock/home`: `ChoreTag` (and the bare `ChoreIcon`), `Effort`, `Energy` (the chip, plus `EnergyBars` for a `Choice`'s `leading`), `Streak` and `TaskCard`. All are presentational: every string and Task fact is a prop, and `Effort`, `Energy` and `Streak` require their accessible name. `TaskCard` takes its actions and ⋯ menu from the caller. New `chore-*` tokens (10 Categories, each with a `-soft` pair, in both themes) sit beside `cat-*`; `tokens.test.ts` checks them against `docs/design/bedrock/tokens.json`, and `layers.test.ts` keeps Core and Home apart.

- Core: `Avatar` (photo, initials or icon; the fill and ink come as props, the image falls back to the initials on error), `StepIndicator` ("Passo N de M" as a prop string plus decorative segments), `ChoiceGroup` and `Choice` (large 48px tap choices on native radios, a check icon marks the selected one) and `PageHeader` (title, subtitle, `id`, `headingRef`, `period`, `tools`, `action`, `trailing`). `Stepper` is also exported as `Counter`, the canvas's name for it. `Choice` takes an optional `leading` visual; `Select` takes an optional `icon`, which draws its trigger as a secondary button.

- Phone controls: below 768px (and on touch screens) Button `sm` and `md`, every field and the Select trigger are drawn at 48px, and SegmentedControl is 48px overall, so a field beside a button match. Desktop heights are unchanged. BottomBar labels no longer truncate.
- ListRow: optional `action` (`{ label, icon, onClick, loading, disabled, variant }`), a sibling button after the row: a text Button from the tablet breakpoint up, a 48px icon button below it, the label as its accessible name. Rows without it render as before.
- DescriptionList (Core): label and value pairs as a two-column `<dl>`, with an optional total line; values are nodes, so `Amount` follows hide values.
- Spec only (from the Revenue phone audit): PageHeader (Core, draft); BottomBar takes four tabs whose labels never truncate; ListRow gets one row action and a one-line caption; controls side by side share one height and are 48px on phones; no screen scrolls sideways; every screen has a phone artboard before it is built.

## 0.5.0

- Checkbox and Stepper (Core): a labelled check box for ticking items off a list, and a minus and plus quantity control with a minimum, a step (0,001 for kilograms) and a disabled state. They are Core because `web/` needs the same form primitives.

## 0.4.0

- Select: optional `hideLabel` keeps the label for screen readers only, for a field whose value already names it (a month).

## 0.3.0

- NavItem: optional `badge` (`{ count, label }`) shows a warning count on the Sidebar (beside the label, or on the icon in the rail) and on the BottomBar tab; `label` joins the link's accessible name. A count of 0 shows nothing.
- Sidebar: optional `note` above the footer (hidden in the rail), and the exported `SidebarBrand` (mark plus name).

## 0.2.0

- ProgressBar: optional `tone` fixes the fill colour, so a bar that must not alarm stays `brand` past its target.

## 0.1.0

The first release: the tokens and the 30 components of the spec's Inventory, all `stable`.

### Tokens (`@homeowner/bedrock/tokens.css`)

- Colour: primitives (`neutral-*`, `green-*`, `amber-*`, `red-*`, `blue-*`) and semantic tokens for dark (on `:root`, the default) and light (`[data-theme="light"]`): `bg`, the `surface` family, `border`, `border-strong`, `text`, `text-muted`, `brand`, `hero`, `positive`, `warning`, `danger` with their `on-` and `-soft` pairs, `focus`, `scrim`, `chart-grid`, `chart-bar`, the 13 `cat-*` category colours with their `-soft`, and two shadows. Only semantic colours become Tailwind utilities.
- Space (`space-*`, 4px base), control heights (`control-sm`, `-md`, `-lg`), layout widths, breakpoints (`tablet`, `desktop`, `wide`), radius, easing and duration, z-index and the disabled opacity.
- Inter (400, 500, 600, 700) and the type utilities `page-title`, `section-title`, `card-label`, `value-hero`, `value-lg`, `value-md`, `value-sm`, `body`, `body-strong`, `caption`, `label` and `overline`, plus `touch-target` (a 48px hit area).

### Core (`@homeowner/bedrock`)

Button, Input, SearchField, Select, SegmentedControl, Switch, Card, Badge, ProgressBar, Table, Banner, EmptyState, Skeleton, Toast, Tooltip, Menu, Sheet, Dialog, Sidebar, BottomBar and ChartContainer.

### Finance (`@homeowner/bedrock/finance`)

Amount, MoneyInput, CategoryTag, StatCard, ListRow, AlertCard, PaceChart, DonutChart and BarChart.

### Showcase

28 sections, one per component except ChartContainer (seen inside the three charts) and MoneyInput (in the Input section), each in both themes and in pt-BR and English.
