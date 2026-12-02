# 0032: The Projection follows the bank balance

The Projection ended each month at Monthly income − what it takes, so it ignored money already in the bank and income that differs from the typed figure, and it disagreed with the Overview.

## Decision

Each month gets a Month-end balance: it starts from the balance it inherits (the current month from today's checking Source balances, a later month from the previous month's end) and ends at that balance + the month's income still to come − what the month still pays. The month's income still to come is the Monthly income until one income Transaction on a checking Source is at least half of it, and in every later month; once it has arrived it is already inside today's balance and adds nothing more. In the Month-end balance a card bill counts in the month it is due. The Leftover, the Daily allowance and the Pace keep their definitions and [ADR 0024](0024-the-current-month-counts-the-card-bill-still-to-pay.md). The Projection shows the Month-end balance. The Overview links to it. The current month shows how the two relate.

## Alternatives rejected

- **Redefine the Leftover on the balance:** the Daily allowance would spend savings carried in, and the Pace line and savings suggestion would move with it.
- **Detect the salary by a recurring payer:** payer names change with exchange houses. More code for a rare gain.

## Consequences

- A card bill due early next month lowers this month's Leftover but next month's Month-end balance. The screen shows the difference as its own line.
- The Month-end balance is only as fresh as the last sync.
