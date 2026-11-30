# 0021: A closed card bill takes the bank's total; the app computes only the open bill

The app worked out every card bill from Transactions and typed bill days. Real bills differed from the banks' by hundreds of reais: closing days move, and fees, IOF and carried balances are not Transactions. Pluggy sends each card's bills with closing date, due date and total ([ADR 0019](0019-take-bank-data-from-pluggy-with-per-user-credentials-encrypted-by-the-app.md)).

## Decision

- A bill Pluggy reports as closed takes its `totalAmount`.
- The open bill is the charges posted on or after the last reported closing day (a closing-day charge goes to the next bill, as in `CountsOn`; the amendment below says when the bank's bill decides otherwise) plus known installments.
- A card with no reported bill keeps the computed rule.
- Bills are stored in `finance_card_bills` by the sync.

## Alternatives rejected

- **Keep computing and add fees:** still drifts when a closing day moves.
- **Trust only Pluggy:** there would be no open bill, and cards without bills would break.

## Consequences

- Resumo matches the bank, but a closed bill's Spending Categories may not sum to its total; the difference is not shown as a category.
- A bank that stops sending bills silently falls back to the computed rule.
- Bill payments can now be recognised by amount against a stored bill.

## Amendment

"A closing-day charge goes to the next bill" holds only when the bank gives no better answer, because banks put the closing day's charges in the closed bill one month and in the next the following month, so the open bill counted them again (#986). A charge goes to a bill in this order:

1. **The bill it names.** Pluggy's `creditCardMetadata.billId` is stored (`finance_transactions.bill_provider_id`, `0061`) and matches a stored bill's `provider_id`. The charge counts in that bill whatever its posted day, so never in the open bill when the named one is closed. A bill id that matches no stored bill counts as none.
2. **The closed bill's total.** Without a bill id, a stored bill holds its closing-day charges when its total is exactly the spend through the closing day and not the spend before it (`decideClosingDays`). The open bill then starts the day after the closing. A total that matches neither, or both, keeps rule 3.
3. **The old rule:** a closing-day charge goes to the next bill.

The bank's closings also place the installment plans: a plan's latest charge counts in the bill the bank's closings give it (`placePlans`), not the one typed days give, so an installment posted between the bank's closing and the typed one is neither in the open bill and projected into it again. After a bank closing the next one is at least a week away, and the open bill ends at the typed closing past that.
