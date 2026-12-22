# SegmentedControl

A choice between 2 to 5 short, exclusive options, with the pill showing the chosen one.

- **When to use**: chart periods **7D · 30D · 90D · 1Y**, status filters **All · Paid · Pending · Late**. **When not**: more than 5 options or long labels (use `Select`), or on and off (use `Switch`).
- **Variants**: `block` takes the full width on phones; its items share it, with at least 8px at their sides. Items are 32px tall with a 48px hit area.
- **States**: hover and pressed share one token; the `focus` ring; selected is the pill. One option is always selected: pressing the selected one does nothing. The pill moves in `duration-base` / `ease-standard`; no motion with `prefers-reduced-motion`. The first release fades the pill instead of sliding it.
- **Content**: a word or a short code per option, never a sentence. An option may carry an `icon`; with `iconOnly` it is a 44px item and its label stays as the accessible name.
- **Accessibility**: a group with a name from the consumer. Arrow keys move focus between options and loop; Space and Enter select. Focus alone does not select. The selected option is exposed to assistive technology by the Radix pattern, with no ARIA added on top.

- **Compact**: `compact` keeps the items 32px tall on a phone too (42px overall, the 48px hit area stays), for a control inside a `Card`; by default a phone draws 48px overall.
- **Multiple**: `MultiSegmentedControl` presses any number of options, none included (the weekdays of a collection). Its items are toggle buttons (`aria-pressed`) with an optional `ariaLabel` for a short text; the same pill, 48px hit area and focus ring.

The consumer provides the group name, the options and the value. Implementation: shadcn/ui `ToggleGroup` (single).
