# ShareBar

How a total splits across Spending Categories, in one bar (MobileOverview.dc.html).

- **When to use**: a compact split of one total on a phone, where a `DonutChart` does not fit. **When not**: progress toward a target (use `ProgressBar`).
- **Look**: 12px tall, no track background. One segment per category, 4px gap, 4px radius, filled with the category's `cat-*` colour. A segment's width is its share of the whole (shares are fractions summing to at most 1); under 1% it keeps 2px so it stays visible. With no segments the track is empty.
- **States**: not interactive.
- **Accessibility**: `role="img"` with an `aria-label` the screen writes ("Moradia 68%, Mercado 12%, resto 12,5%"), because the colours alone say nothing.

Implementation: `bedrock/src/finance/share-bar.tsx`.
