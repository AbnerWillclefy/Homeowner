# Swatch

A small colour dot that ties a label to a colour: the legend of a result split (income, spending) or of a chart.

- **When to use**: beside a text label that repeats the meaning. **When not**: alone, or as the only cue for a status (use `Badge`).
- **Look**: 8px circle, full radius. Colour is a token: `positive`, `danger`, `brand`, `warning`, or a Spending Category's `cat-*` colour (Main.dc.html, `rv-kv__k i.sw`).
- **States**: not interactive.
- **Accessibility**: `aria-hidden`; the label beside it is the name, so colour is never the only cue.

Implementation: `bedrock/src/finance/swatch.tsx`.
