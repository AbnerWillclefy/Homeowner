# Data model

Related: [ADR 0001](../adr/0001-chores-come-due-in-flexible-windows.md), [ADR 0033](../adr/0033-a-pantry-items-duration-is-days-per-amount-over-whole-cycles.md), [ADR 0038](../adr/0038-points-follow-the-day-plan-and-settle-after-the-correction-window.md), [ADR 0039](../adr/0039-the-global-ranking-is-opt-in-under-a-nickname.md), [ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md). The terms are in [GLOSSARY.md](../../GLOSSARY.md).

The schema is the SQL files in `backend/migrations/`, applied in order by `goose` and embedded in the API binary ([commands](../development.md#migrations)). Each file's comment explains its columns and choices. This page holds what is true across tables.

## The rules every table follows

- **Dates are the Home's.** A day (`plan_date`, `completed_on`, `local_date`) is a date in the Home's time zone, never the UTC one. Finance days are São Paulo's. A daily row is simply not read the next day, so nothing is cleaned up.
- **Timestamps the code reads come from the app's clock**, not from `now()` in SQL, so tests can set the time.
- **Lists that grow are checked in Go.** Category, Demand and Importance ids and the onboarding steps have no `CHECK`, so adding one needs no migration. A `CHECK` covers what never changes, as the last guard behind Go's validation.
- **Expand, then contract.** Migrations run before the new code is live, so a migration only adds. What the old code still uses is dropped in a later migration, promoted to production separately, after the code that stopped using it.
- **A claim is a row written before the act.** Pushes (`nudges`, `finance_bill_reminders`) and the weekly insight insert their row first, so a crash loses one and never sends two. The daily caps (`llm_calls`, `voice_calls` and the `finance_*_calls` tables) count a call before it is made, because a failed call was paid for.

## The household tables

```mermaid
erDiagram
    users ||--o| residents : "is"
    homes ||--|{ residents : "has"
    homes ||--o{ invites : "issues"
    homes ||--o{ chores : "owns"
    residents |o--o{ chores : "responsible for"
    residents ||--o{ resident_chore_preferences : "sets"
    residents ||--o{ resident_chore_restrictions : "sets"
    chores ||--o{ resident_chore_preferences : "about"
    chores ||--o{ resident_chore_restrictions : "about"
    chores ||--o{ tasks : "one open at a time"
    tasks ||--o| completions : "recorded by"
    homes ||--o{ completions : "history of"
    completions ||--|{ completion_residents : "done by"
    residents ||--o{ completion_residents : "did"
    users ||--o{ push_subscriptions : "devices"
    users ||--o{ voice_calls : "voice calls counted"
    residents ||--o{ nudges : "already nudged"
    homes ||--o{ allocation_runs : "planned by"
    homes ||--o{ llm_calls : "LLM calls counted"
    homes |o--o{ llm_call_events : "LLM calls recorded"
    allocation_runs |o--o{ llm_call_events : "decided by"
    allocation_runs ||--o{ day_plan_assignments : "proposes"
    tasks ||--o{ day_plan_assignments : "proposed in"
    residents ||--o{ day_plan_assignments : "proposed to"
    allocation_runs ||--o{ day_plan_explanations : "explained by"
    residents ||--o{ day_plan_explanations : "explained to"
    residents ||--o{ weekly_insights : "weekly insight for"
    homes ||--o{ weekly_insights : "written in"
    users ||--o{ user_away_periods : "away, past ones kept"
    users ||--o{ rank_days : "settled days"
    users {
        text nickname "null = not in the Ranking; unique on lower()"
        smallint rank_seen_tier "null = Bronze; highest rank-up seen"
    }
    user_away_periods {
        uuid id
        uuid user_id
        date starts_on "Home-local, inclusive"
        date ends_on ">= starts_on, inclusive"
    }
    rank_days {
        uuid user_id
        date day "primary key with user_id"
        int amount "the day's signed amount"
        int points ">= 0, after the day"
        smallint tier "0 Bronze to 4 Diamond"
        date protected_until "null = none"
        smallint empty_run "judged days without a Completion in a row"
    }
```

What the database itself guarantees:

- **A User lives in at most one Home**: `residents.user_id` is unique.
- **A Chore has at most one open Task**: a partial unique index. That a one-off Chore gets only one Task ever is kept in code, under a lock on the Chore.
- **A Home is planned once a day**: `allocation_runs` is unique by Home and date. A rejected run takes the day too.
- **A Task has at most one Completion**, and a Completion one row per Resident who did it.
- **An Invite is used once**: it is claimed with one conditional `UPDATE`. Only the SHA-256 of its token is stored, so a leaked database gives out no working link.
- **A Nickname is unique**, ignoring case. A null one means the User is not in the Ranking.

What the schema cannot say, so the code does:

- A Resident's setting on a Chore, and the Resident responsible for one, belong to the same Home as the Chore. `choresettings` proves it as it writes.
- A User has at most one current or upcoming away period, because "today" depends on the Home. `profile` checks it under a lock on the User. Past periods are kept, because the ranks still judge those days ([Away periods](allocation.md#away-periods-built)).

What goes when something is deleted:

- **What hangs on the User survives leaving a Home**: Baseline, Preferences, Restrictions, name, photo, away periods, Points (`rank_days`), devices and Finances.
- **What hangs on the Resident goes with it**: settings on one Chore, nudges, explanations, weekly insights, and the names on Completions.
- **Deleting a Chore deletes its Tasks and their Completions.** Points already settled stay: a day older than the 30-day correction window is stored in `rank_days` and never recomputed.
- **`llm_call_events` outlives a deleted Home or run** (`SET NULL`), so the cost history stays. It holds ids, numbers and fixed words only, never a prompt, an answer, a name or a title.

Two tables carry history that no code writes any more: `allocation_runs` rows with `llm` as their allocator, and `allocator` rows of `llm_call_events` ([ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md)). The Catalog of common Chores is Go code, not a table.

## The finance tables

**Every finance table is named `finance_*`, carries `user_id` with `ON DELETE CASCADE`, and never points at a Home.** So reads are scoped by `WHERE user_id = $1`, and leaving a Home deletes nothing. `DELETE /me/finance` clears every table of `financeTables` (`finance/store.go`) in one transaction. A test fails when a `finance_*` table is missing from that list or lacks the cascade. The bank connection at Pluggy is left alone: it lives in the User's own Pluggy account.

```mermaid
erDiagram
    users ||--o| finance_credentials : "Pluggy keys, sealed"
    users ||--o{ finance_items : "connected banks"
    finance_items ||--o{ finance_sources : "accounts"
    finance_sources ||--o{ finance_transactions : "imported"
    finance_sources ||--o{ finance_card_bills : "bank's bills, cards only"
    finance_sources ||--o{ finance_source_balances : "daily balances, accounts only"
    finance_items |o--o{ finance_investments : "read from the bank"
    finance_investments ||--o{ finance_investment_values : "value history"
    users ||--o{ finance_merchant_categories : "category corrections"
    users ||--o{ finance_llm_calls : "Categorizer calls counted"
    users ||--o{ finance_bills : "Bills"
    finance_bills ||--o{ finance_bill_payments : "paid months"
    finance_transactions |o--o| finance_bill_payments : "paid by the bank"
    finance_bills ||--o{ finance_bill_reminders : "reminders sent"
    users ||--o| finance_settings : "income, reserve target, Monthly contribution"
    users ||--o{ finance_category_budgets : "Spending limits"
    users ||--o{ finance_bill_suggestion_dismissals : "dismissed suggestions"
    users ||--o{ finance_investments : "Investments"
    users ||--o{ finance_goals : "Goals"
    users ||--o{ finance_manual_cards : "manual cards"
    finance_manual_cards ||--o{ finance_manual_card_bills : "typed bills"
    users ||--o{ finance_pantry_items : "Pantry items"
    finance_pantry_items ||--o{ finance_pantry_run_outs : "ran out on"
    users ||--o{ finance_pantry_receipts : "grocery receipts"
    finance_pantry_receipts ||--|{ finance_pantry_receipt_lines : "lines"
    finance_pantry_items |o--o{ finance_pantry_receipt_lines : "bought as, set null on delete"
    users ||--o{ finance_pantry_line_matches : "answers per line key"
    finance_pantry_items |o--o{ finance_pantry_line_matches : "matched to, cascade"
    finance_pantry_items ||--o| finance_pantry_list_edits : "Shopping list edit"
    users ||--o{ finance_pantry_photo_calls : "photo reads counted"
    users ||--o{ finance_chat_calls : "chat questions counted"
    finance_items {
        text status "Pluggy's, null until read"
        text execution_status "null until read"
        text connector_name "the bank's name, null until read"
    }
    finance_sources {
        text name "the bank's, refreshed by the sync"
        text display_name "null = show the bank's name"
        bigint credit_limit_cents "cards only, null until the bank sends one"
    }
    finance_transactions {
        text type "income, expense, transfer or saving"
        bool own_counterpart "the other side is the User or a manual card's Pix recipient"
        text note "null = none; the User's Note, 1 to 200 characters, never written by the sync"
        text bill_provider_id "null = none; Pluggy's id of the bank bill the charge is in"
    }
    finance_manual_cards {
        uuid id
        uuid user_id
        text name
        smallint due_day "1 to 31"
        text pix_recipient "null = none; a name the User types"
    }
    finance_manual_card_bills {
        uuid card_id
        uuid user_id
        date month "first of the month; primary key with card_id"
        bigint total_cents ">= 0"
    }
    finance_card_bills {
        uuid id
        uuid user_id
        uuid source_id
        text provider_id "unique per Source"
        date closes_on
        date due_on
        bigint total_cents "the bank's total, may be negative"
    }
    finance_settings {
        bigint monthly_income_cents "null = not set"
        bigint reserve_target_cents "null = no target"
        bigint contribution_base_cents "null = no Monthly contribution"
        smallint reserve_share_percent "0 to 100, set with the base"
    }
    finance_investments {
        uuid id
        uuid user_id
        text name
        bigint value_cents ">= 0, the shown value"
        text serves "reserve or goals; null = not picked, bank rows only"
        uuid item_id "null = typed by hand"
        text pluggy_investment_id "unique per Item"
        bigint bank_value_cents "the bank's last value"
        text value_set_by "user or bank"
        bool bank_reported "false once the bank stops returning it"
    }
    finance_investment_values {
        uuid investment_id
        date day "primary key with investment_id"
        bigint value_cents ">= 0"
    }
    finance_source_balances {
        uuid source_id
        date day "primary key with source_id"
        bigint balance_cents "may be negative"
    }
    finance_goals {
        uuid id
        uuid user_id
        text name
        bigint target_cents "> 0"
        int position "unique per User, deferred"
        date target_month "null = no date"
    }
    finance_pantry_items {
        uuid id
        uuid user_id
        text name "unique per User, any case"
        text preferred_brand "null = none"
        bool fixed "always buy"
        text unit_kind "weight or count; null = not bought yet"
    }
    finance_pantry_run_outs {
        uuid item_id
        date ran_out_on
    }
    finance_pantry_receipts {
        uuid id
        char access_key "44 digits; null = a photo with no key"
        text store_name
        char store_cnpj "null = not read"
        date issued_on "the purchase date"
        bigint total_cents
        text read_by "sefaz or photo"
    }
    finance_pantry_receipt_lines {
        uuid receipt_id
        int line_no "primary key with receipt_id"
        text description
        bigint quantity_milli "> 0, thousandths"
        text unit "as the store wrote it"
        bigint unit_price_cents
        bigint total_cents
        text line_key "LineKey(description)"
        uuid item_id "null = unmatched"
        bool ignored "not a pantry item"
        bigint amount_milli "corrected amount; null = none"
        text amount_kind "weight or count; set with amount_milli"
    }
    finance_pantry_line_matches {
        uuid user_id
        text line_key "primary key with user_id"
        uuid item_id "null exactly when ignored"
        bool ignored
        bigint grams_per_unit "weight of one unit; null = not given"
    }
    finance_pantry_list_edits {
        uuid item_id
        bigint quantity_milli "null = keep the derived quantity"
        bool removed
    }
    finance_pantry_photo_calls {
        uuid user_id
        date call_date "São Paulo"
        int calls
    }
    finance_chat_calls {
        uuid user_id
        date call_date "São Paulo"
        int questions
    }
```

- **Money is whole cents** (`bigint`), signed from the Source's point of view: negative is money out.
- **Credentials are sealed** with AES-256-GCM before they are stored, under a key that is never in the database.
- **The other side of a payment is never stored**, neither name nor document, only whether it is the User (`own_counterpart`). So a rule that needs it can only be applied to old rows by importing them again. The one name kept is a Manual card's `pix_recipient`, which the User types. It goes with the card and is never logged.
- **What the User set wins over the sync.** A type or a Spending Category carries who set it, and a Source's display name, an Investment's edited value and a Note have columns the sync never writes.
- **History is one row per day written, not per day.** For a day with no row, balances and Investment values take the last one before it (`CarryForward`). A day before the first row has no value.
- **A paid month keeps the Bill's expected amount**, so editing the Bill later changes only unpaid months. A payment from before `0034` has none and shows the Bill's current amount. An undone bank payment stays as a tombstone, so the matcher never pays that month again.
- **A Transaction pays at most one Bill month**: `transaction_id` is unique.
- **A Spending limit has no history**: changing it changes past months too.
- **An Investment the bank stops reporting is kept and marked**, never deleted. One from the bank counts toward nothing until the User picks what it serves.
- **What can be computed is not stored**: progress of the reserve and the Goals, a Bill's Spending Category, a Pantry item's state, last price and duration.
- **A receipt is stored once**: by its access key or, for a photo without one, by store, date and total. A line's quantity and prices are never rewritten; the User's correction sits beside them. The consumer's CPF (tax number) has no column, on purpose. Deleting an item keeps its receipts and forgets the saved line matches.

**"Recurring"** means that a merchant charged in each of the last 3 complete months, for about the same amount and on about the same day. The exact rule is on `SuggestBills` in `finance/rules.go`.

## Migrations

One row per file: what it adds and why.

| Migration | What it adds, and why |
|---|---|
| `0001_init.sql` | Nothing. It proves the pipeline works |
| `0002_push_subscriptions.sql` | One row per device that gets pushes |
| `0003_users.sql` | Users, known by their Cognito subject; the email can change |
| `0004_user_profile.sql` | Baseline, Preferences and Restrictions, on the User. An unset value has no row |
| `0005_homes_residents.sql` | Homes, with a time zone and a local Allocation time, and Residents |
| `0006_chores.sql` | Chores |
| `0007_tasks.sql` | Tasks, with their window |
| `0008_resident_chore_settings.sql` | A Resident's Preference and Restriction on one Chore. Neutral is stored, because it must beat a general dislike |
| `0009_day_plans.sql` | Each Allocation run and its assignments, with the reasons, which cannot be computed again later |
| `0010_invites.sql` | Invites, single use, seven days |
| `0011_onboarding.sql` | The last onboarding step done. Existing Users start as done |
| `0012_checkins.sql` | The Check-in (dropped by `0064`) |
| `0013_nudges.sql` | Which push a Resident already got on a day |
| `0014_commitments_completions.sql` | Completions, and Commitments (dropped by `0064`) |
| `0015_swap_offers.sql` | Swap offers (dropped by `0060`) |
| `0016_two_person_assignments.sql` | One assignment row per Resident, for two-person Tasks. Down fails once one was planned |
| `0017_llm_calls.sql` | The daily cap on LLM calls per Home |
| `0018_day_plan_explanations.sql` | The LLM's Day Plan text, with a fingerprint of the plan it describes |
| `0019_day_plan_explanation_headlines.sql` | A headline beside that text |
| `0020_user_identity.sql` | A User's display name and photo key |
| `0021_nudge_outcome.sql` | What the push service answered. `delivered` means accepted, not seen |
| `0022_llm_call_events.sql` | One row per LLM call, numbers only, for the admin app |
| `0023_llm_call_event_items.sql` | How many answers of a call were kept |
| `0024_finance_credentials.sql` | A User's sealed Pluggy credentials |
| `0025_finance_items_sources.sql` | Bank connections and their accounts |
| `0026_finance_transactions.sql` | Transactions, and how far each import got |
| `0027_finance_categories.sql` | The User's category per merchant, and the Categorizer's daily cap |
| `0028_finance_bills.sql` | Bills and their paid months |
| `0029_finance_settings.sql` | The Monthly income |
| `0030_finance_bill_payment_undone.sql` | The mark of an undone bank payment |
| `0031_finance_bill_reminders.sql` | Which Bill reminder was already sent |
| `0032_voice_calls.sql` | The daily count of voice calls |
| `0033_finance_category_budgets.sql` | Spending limits |
| `0034_finance_bill_payment_expected.sql` | The Bill's amount when its month was paid |
| `0035_finance_bill_suggestion_dismissals.sql` | Bill suggestions the User turned down |
| `0036_finance_card_bill_days.sql` | A card's closing and due days, so a charge counts when its bill is due |
| `0037_finance_savings.sql` | The reserve target, the Monthly contribution, Investments and Goals |
| `0038_finance_card_sign.sql` | Data only: turns the sign of card rows round and imports again |
| `0039_finance_card_bills.sql` | The bank's own card bills ([ADR 0021](../adr/0021-a-closed-card-bill-takes-the-banks-total.md)) |
| `0040_finance_saving_type.sql` | The `saving` type: money put aside, neither spent nor transferred |
| `0041_finance_source_display_name.sql` | The User's own name for a Source |
| `0042_finance_own_counterpart.sql` | Whether the other side of a payment is the User. Imports again to fill it |
| `0043_finance_investment_values.sql` | The value history of Investments |
| `0044_push_subscription_app.sql` | Which app a device registered in, so each app gets its own pushes |
| `0045_finance_source_balances.sql` | The daily balance of each account |
| `0046_finance_pluggy_investments.sql` | Investments read from the bank. Not reversible without deleting them |
| `0047_finance_source_credit_limit.sql` | A card's credit limit |
| `0048_finance_item_status.sql` | What Pluggy last said about a connection |
| `0049_chore_responsible.sql` | The Resident responsible for a Chore; null is Nobody ([ADR 0025](../adr/0025-responsibility-binds-allocation-not-residents.md)) |
| `0050_finance_manual_cards.sql` | Cards kept by hand, with a typed bill per month |
| `0051_finance_transaction_note.sql` | A User's Note on a Transaction |
| `0052_finance_pantry.sql` | Pantry items and the days they ran out |
| `0053_finance_pantry_receipts.sql` | Receipts, their lines and the saved matches |
| `0054_finance_pantry_list_edits.sql` | The User's changes to the next Shopping list |
| `0055_finance_pantry_photo.sql` | The daily cap on receipt photos, and the duplicate rule for one without a key |
| `0056_finance_chat_calls.sql` | The daily count of chat questions |
| `0057_onboarding_home_first.sql` | Data only: Users stopped at the old first steps start onboarding again |
| `0058_home_name.sql` | A Home's optional name |
| `0059_completion_home.sql` | A Completion's Home, so the history reads one index |
| `0060_completion_home_contract.sql` | Makes that column required and drops Swap. Promoted after the code that writes it |
| `0061_finance_transaction_bill.sql` | Which bank bill a charge is in |
| `0062_finance_pantry_amounts.sql` | Pantry amounts: weight or count, and the User's corrections |
| `0063_weekly_insights.sql` | The weekly insight. The row is the claim, so one call per Resident a week |
| `0064_drop_checkins_commitments.sql` | **Destructive**: drops Check-ins and Commitments. Only a Neon point-in-time restore brings the rows back |
| `0065_nudges_weekly_insight.sql` | The weekly insight as a kind of push |
| `0066_user_away_periods.sql` | Away periods. Housemates never see the dates |
| `0067_rank_days.sql` | The settled Points of each User, day by day |
| `0068_user_nickname.sql` | The Ranking's Nickname |
