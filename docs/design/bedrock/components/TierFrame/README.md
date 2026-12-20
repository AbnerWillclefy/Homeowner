# TierFrame

A tier-coloured ring around an `Avatar`, with the tier's emblem as a badge on its corner. **Home** layer.

- **When to use**: around the `Avatar` of a person on Me, in the Housemates list and on a housemate's page. Housemates show the tier only, never points.
- A 2px ring in the tier's colour, then 4px of the surface, then the photo or the initials. Sizes follow the `Avatar`: `sm` 32px, `md` 40px, `lg` 72px. The badge is the flat emblem at 16, 16 and 24px.
- Accessibility: decorative and `aria-hidden`; the row or header beside it says the tier in words.

The consumer provides the tier, the size and the `Avatar`.
