# Sheet

Detail or action without leaving the screen: a bottom sheet on phones, a right side panel on desktop. One component that changes shape at `bp-tablet`.

- **When to use**: the detail of a row, a list of items with an action. **When not**: confirming something destructive (use `Dialog`), or a result (use `Toast`).
- **Variants**: phone: slides up from the bottom, with a handle, `radius-xl` on top, `space-16` side padding, drag to close. Desktop: enters from the right, `panel-width` (440px), `space-24` padding.
- **Anatomy**: header with a `section-title` title, a subtitle with count and total, a close button, and optional `eyebrow` (a small muted line above the title, with an icon: "Resumo da semana"), `leading` (a large icon) and `tools` (a ⋯ `Menu`) slots. The close button and the ⋯ are round filled buttons. `size="full"` makes a phone drawer 92% of the height. The primary action is pinned to the footer, full width.
- **States**: enters in `duration-slow` / `ease-standard`; leaves in `ease-exit`; no motion with `prefers-reduced-motion`. Closes with `Esc`, the `scrim`, a drag and the X. `dismissible={false}` turns all of them off while a write is in flight; `closeButton={false}` leaves no X, so a footer button is the way out. Crossing `bp-tablet` while open keeps it open, but focus restarts.
- **Content**: the title says what the sheet shows; the footer action is a verb ("Mark as paid").
- **Accessibility**: announced as a dialog with its title, and its subtitle as description. Focus is trapped while open and returns to what opened it. An open Sheet hosts the toasts of the `ToastProvider` above it, so their actions are inside the trap, between the header and the body in Tab order. The close button has a label from the consumer.

The consumer provides `open`, the title, the optional subtitle, the close label, the body, the footer and, optionally, `eyebrow`, `leading`, `tools`, `dismissible`, `closeButton` and `size`. Implementation: `Drawer` (vaul) on phones and a Radix `Dialog` side panel on desktop, behind a single `Sheet` component.
