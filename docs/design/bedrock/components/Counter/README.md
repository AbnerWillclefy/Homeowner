# Counter

A small number picked with − and +. **Core** layer.

- **When to use**: quantities from 0 to about 10 (rooms, pets). **When not**: money (`MoneyInput`) or large numbers (`Input`).
- Label at the start, − number + at the end, 48px tall. At a limit the button takes `opacity-disabled` and the label says the limit.
- Accessibility: a group named by the label; the number is a status, so a screen reader hears the new value after each press; the buttons have names ("Mais quartos").

This is the same control as the built `Stepper` (`bedrock/src/components/stepper.tsx`, used by Revenue's Pantry): the canvas calls the +/- control Counter. The code exports it under both names: `Counter` is an alias of `Stepper`.

`showLabel` draws the label (default: screen readers only, as in Pantry) so a form can show a counter row: the label wraps at the start of a full-width row. The group keeps the label as its one name, and `min` defaults to one step, so a count that may reach 0 passes `min={0}`.

The consumer provides the label, the value and the limits.
