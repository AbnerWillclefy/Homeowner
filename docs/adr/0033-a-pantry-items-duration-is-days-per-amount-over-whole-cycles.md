# 0033: A Pantry item's duration is days per amount over whole cycles

The Pantry's average duration paired each run-out with the latest purchase before it and averaged the days between, ignoring how much was bought, so 1 kg and 250 g of cheese counted the same. Receipts give quantities in the store's unit (`KG`, `UN`, `PCT`), which need not match how the User thinks of the item.

## Decision

Each Pantry item has a unit kind, weight or count (`finance_pantry_items.unit_kind`), suggested by its first matched line (`KG` is weight, anything else count) and changeable by the User. A purchase's amount is worked out on every read, in that kind (`pantry.AmountOf`): the User's correction if it was made in the current kind, else the line's quantity when its unit fits the kind, else the quantity converted by the weight of one unit remembered for the product (its line key, `finance_pantry_line_matches.grams_per_unit`), else it is missing.

A cycle runs from the first purchase after a run-out to the next run-out and sums every purchase in it; a purchase on a run-out's day starts the next cycle. The rate is the counted cycles' total days over their total amount, and the item shows that rate times the amount of its latest purchase that has one, rounded half up (`pantry.Duration`). Only the User's answers are stored: the kind, the weight per unit, a corrected amount and a corrected run-out date. Receipt lines are never rewritten.

Two reading choices follow from working amounts out on read:

- **A cycle with a missing amount is left out whole.** Dropping only that purchase would understate the cycle's amount and overstate the days per gram.
- **A remembered weight per unit also re-reads older purchases of that product.** The conversion is looked up by line key on every read, so earlier lines of the product that did not fit the kind count again without a correction.

## Alternatives rejected

- **Store each purchase's amount when its line is matched:** it would go stale when the User changes the item's kind or the product's weight per unit, and it would copy what the receipt line already holds.
- **Average the per-cycle rates:** one small cycle would swing the figure as much as a large one. Total days over total amount weights each cycle by what was bought.

## Consequences

- Purchases of different sizes count by their size, and the old day-only figure is gone, with no fallback to it.
- An item whose amounts are all missing shows no duration until the User corrects one or gives a weight per unit.
- Changing an item's kind marks its earlier purchases as missing a weight unless a conversion or a correction in the new kind fits them, and clears the quantity of its Shopping list edit.
- `KG` is the only weight unit read from receipts; `G`, `L` and `ML` read as count until `KindOf` learns them.
- The API field `avgDurationDays` kept its name and now means the days `durationAmountMilli` lasts.
