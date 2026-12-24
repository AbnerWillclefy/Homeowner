# TierEmblem

The Resident's tier as a flat polygon whose corner count is the tier: Bronze 3, Prata 4, Ouro 5, Platina 6, Diamante 7. **Home** layer.

- **When to use**: in the tier chip, the tier Sheet, the frame's corner badge and the housemate's stat card. Sizes 16, 24, 40 and 56px, set in `rem` and capped at 0.3125vw per pixel (the size at a 320px screen), so at large text the badge does not cover its `Avatar`.
- `shaded` is the rank-up moment's cut stone, at 144px: one facet per corner lit from the top left, Bronze the dullest and Diamante the brightest. Only that moment uses it; everywhere else the emblem is flat.
- No numeral inside, ever. The tier is told by the corner count and by its name, never by colour alone.
- Colours are the `tier-bronze`, `tier-silver`, `tier-gold`, `tier-platinum` and `tier-diamond` tokens, each at least 4.5:1 on every surface of its theme.
- Accessibility: named by a required `label` ("Nível Ouro") unless `decorative`, when the tier is written beside it and the emblem is `aria-hidden`.

The consumer provides the tier, the size and the name.
