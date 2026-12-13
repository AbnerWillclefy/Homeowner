# Data model

Related: [ADR 0001](../adr/0001-chores-come-due-in-flexible-windows.md), [ADR 0003](../adr/0003-only-broken-commitments-break-a-streak.md), [ADR 0014](../adr/0014-a-day-with-any-completion-keeps-the-streak.md). Terms: **User**, **Home**, **Resident**, **Invite**, **Chore**, **Task**, **Completion**, **Check-in**, **Preference**, **Restriction**, **Day Plan**, **Investment**, **Emergency reserve**, **Goal**, **Monthly contribution** in [GLOSSARY.md](../../GLOSSARY.md).

## What is built

Migrations live in `backend/migrations/` as `NNNN_description.sql` files, applied with `goose` (`api migrate`, or on start in Docker Compose only). They are embedded into the binary.

| Migration | Contents |
|---|---|
| `0001_init.sql` | No tables. It only proves the migration pipeline works. |
| `0002_push_subscriptions.sql` | `push_subscriptions`: `id` (uuid), `endpoint` (unique), `p256dh`, `auth`, `user_agent`, `created_at`, `updated_at`. One row per device. Timestamps come from the injected clock. |
| `0003_users.sql` | `users`: `id` (uuid), `cognito_sub` (unique, the identity), `email` (not unique: it can change in Cognito, and the API refreshes it on every request), `created_at`, `updated_at` (from the injected clock). Adds `push_subscriptions.user_id`, a nullable foreign key to `users` with `ON DELETE CASCADE`. It is nullable so the previous release, which does not set it, keeps working during a deploy (expand, then contract); rows saved before sign-in existed stay `NULL` and nobody can send to them. |
| `0004_user_profile.sql` | The User's profile, keyed to the User (not the Resident) so it survives leaving a Home. `user_baselines` (`user_id`, `weekday` 0 to 6 with 0 = Sunday, `points` 0 to 20; a row exists only for a set day, so unset reads as `null`, not 0). `user_category_preferences` (`user_id`, `category`, `preference` `like` or `dislike`; neutral is the absence of a row). `user_demand_restrictions` (`user_id`, `demand`). All cascade on user delete. There is no SQL check on `category` or `demand`: the lists live in `internal/vocab` and are validated in Go, so adding one needs no migration. |
| `0005_homes_residents.sql` | `homes`: `id` (uuid), `timezone` (an IANA zone name), `allocation_time` (`time`, the local wall-clock time in that zone, no seconds; never a UTC instant, so daylight saving needs no handling), `created_at`, `updated_at` (from the injected clock). `residents`: `id` (uuid), `user_id` (`NOT NULL UNIQUE`, references `users`, `ON DELETE CASCADE`), `home_id` (references `homes`, `ON DELETE CASCADE`, indexed), `created_at`. The unique `user_id` is what enforces "a User is a Resident of at most one Home", so two simultaneous creates cannot both succeed. |
| `0006_chores.sql` | `chores`: `id` (uuid), `home_id` (references `homes`, `ON DELETE CASCADE`, indexed), `name`, `category`, `demands` (`text[]`), `base_effort` (1 to 5), `importance`, `people` (1 or 2), `interval_days` (NULL means one-off; otherwise at least 1), `allowed_weekdays` (`smallint[]`, 0 = Sunday to 6; empty means any day), `builds_up`, `created_at`, `updated_at`. CHECKs cover only numeric ranges; Category, Demand and Importance ids are validated in Go. `tasks.chore_id` must be `ON DELETE CASCADE`, because any Chore can be deleted. |
| `0007_tasks.sql` | `tasks`: `id` (uuid), `chore_id` (references `chores`, `ON DELETE CASCADE`), `status` (`open` or `done`), `window_start` and `window_end` (inclusive `date`s in the Home's zone, `window_end >= window_start`), `current_effort` (1 to 5; derived from the Chore and the date and rewritten by each refresh), `created_at` (from the injected clock), `closed_on` (`date`, null while open; a CHECK requires it exactly when `status` is `done`). A partial unique index on `(chore_id) WHERE status = 'open'` is what enforces "a Chore has at most one open Task". A one-off Chore's single Task is enforced in code instead: the refresh locks the Chore row and opens a Task only if none of any status exists. Index on `(chore_id, window_start)` for the latest-Task lookup. `task_residents` and `completions` came with `0014`. |
| `0008_resident_chore_settings.sql` | A Resident's Preference and Restriction on one specific Chore, which beat the User's general ones. `resident_chore_preferences` (`resident_id`, `chore_id`, `preference` `like`, `neutral` or `dislike`; primary key `(resident_id, chore_id)`). `resident_chore_restrictions` (`resident_id`, `chore_id`; same key). Both reference `residents` and `chores` with `ON DELETE CASCADE` and have an index on `chore_id`. Unlike the general Preference, neutral is stored, because a specific neutral must beat a general dislike; clearing deletes the row. They hang on the Resident, so leaving a Home (deleting the `residents` row) clears them. SQL cannot tie the Chore's Home to the Resident's Home, so every insert in `choresettings.Store` proves it in the same statement. |
| `0009_day_plans.sql` | The Day Plan and the record of each Allocation. `allocation_runs`: `id` (uuid), `home_id` (references `homes`, `ON DELETE CASCADE`), `plan_date` (`date`, the Home's local date at the run), `allocator` (who produced the stored plan: `baseline` or `llm`), `outcome` (`planned` or `rejected`), `fallback_reason` (nullable; since #26 the stable id of why the LLM's plan was not used: `llm_error`, `llm_timeout`, `llm_invalid_response`, `llm_rejected_by_checker`, `llm_daily_cap_reached`; `NULL` when the LLM was not asked or its plan was used), `reasons` (`jsonb`: `pool` (task, reason), each Resident's `energy`, and for a rejected run the checker's `violations` and `error`; new runs do not store the assignments, `day_plan_assignments` is their only record. Runs stored before that may still carry an `assigned` array: it is ignored on read and disappears the next time the run's reasons are rewritten. No migration), `created_at` (from the injected clock). `UNIQUE (home_id, plan_date)` is the last guard for "once per day"; a rejected run takes the day too, so it is not retried until tomorrow. `day_plan_assignments`: `run_id`, `task_id`, `resident_id`, `reason`; primary key `(run_id, task_id)` until `0016` widens it to `(run_id, task_id, resident_id)`; all three reference their tables with `ON DELETE CASCADE`. It is not `task_residents`: that table holds the Commitments (`0014`), and a Task stays Proposed in this table until its Resident accepts it. A refusal has no column: the Task leaves this table and the run's `reasons.pool` gets a `refused` entry. The pool reasons are stored because Energy and Restrictions change and they cannot be recomputed. Yesterday's rows stay: a Day Plan is keyed by date, and today's pool is the open Tasks not assigned in today's run. |
| `0010_invites.sql` | `invites`: `id` (uuid), `home_id` (references `homes`, `ON DELETE CASCADE`, indexed, so deleting a Home removes its Invites), `token_hash` (`bytea`, unique: the SHA-256 of the 32-byte token; the token itself is never stored), `created_by` (nullable, references `residents`, `ON DELETE SET NULL`: the creator may leave and the Invite stays valid), `created_at`, `expires_at` (`created_at` plus seven days, computed in Go), `used_at` and `used_by` (nullable, `used_by` references `users`, `ON DELETE SET NULL`). All timestamps come from the injected clock. An Invite is valid while `used_at IS NULL AND now < expires_at`. |
| `0011_onboarding.sql` | `users.onboarding_step` (nullable `text`): the last onboarding step the User completed or skipped, or `done`; `NULL` means not started. Expand only. There is no `CHECK`: the ordered step list lives in `internal/onboarding` and is validated there, as with `vocab`. The migration backfills every existing User to `done`, so nobody already using the app is pushed into onboarding. Down drops the column. |
| `0012_checkins.sql` | The Check-in. `checkins`: `id` (uuid), `resident_id` (references `residents`, `ON DELETE CASCADE`, so leaving a Home removes it), `checkin_date` (`date`, the Home's local date, never UTC), `level` (`drained`, `low`, `normal` or `energized`, enforced by a `CHECK`), `created_at` and `updated_at` (from the injected clock); `UNIQUE (resident_id, checkin_date)`, so a second Check-in the same day replaces the first. `checkin_demand_restrictions`: `checkin_id` (references `checkins`, `ON DELETE CASCADE`), `demand`; primary key `(checkin_id, demand)`. Demand ids are validated in Go, as for `user_demand_restrictions`. Expand only: two new tables. Nothing is cleaned up the next day: rows are keyed by date, so yesterday's Check-in and day Restrictions are simply not read; old rows are history and pruning is out of scope. |
| `0013_nudges.sql` | The ledger of push nudges sent. `nudges`: `resident_id` (references `residents`, `ON DELETE CASCADE`, so leaving a Home clears it), `kind` (`checkin_reminder` or `day_plan_ready`, enforced by a `CHECK`), `local_date` (`date`, the Home's local date), `sent_at` (from the injected clock); primary key `(resident_id, kind, local_date)`. A row is claimed before the send (`ON CONFLICT DO NOTHING`), so a nudge goes out at most once and a failed send is not retried (best effort, ADR 0005). Expand only: one new table. |
| `0014_commitments_completions.sql` | Commitments and Completions. `task_residents`: `task_id` and `resident_id` (both `ON DELETE CASCADE`), `committed_on` (`date`, the Home's local date), `committed_at` (from the injected clock); primary key `(task_id, resident_id, committed_on)`, so accepting twice the same day is one row; index on `resident_id`. A Task is Committed today when its Resident has a row dated today; yesterday's rows are history that the Streak reads ([ADR 0003](../adr/0003-only-broken-commitments-break-a-streak.md), [ADR 0014](../adr/0014-a-day-with-any-completion-keeps-the-streak.md)) and are never deleted (an accepted Swap replaced the old holders' rows of the two Tasks until Swap was removed; `0060` drops its table). `completions`: `id`, `task_id` (`UNIQUE`, `ON DELETE CASCADE`), `completed_at` (from the injected clock), `completed_on` (`date`, the Home's local date); `0059` adds `home_id`. `completion_residents`: `completion_id` and `resident_id` (both `ON DELETE CASCADE`), primary key of both, index on `resident_id`; it is a second table so a two-person Task adds a second row with no schema change (Complete writes one row for every Resident the Task was given to). Expand only: three new tables, no existing table changes. Leaving a Home cascades the Resident's rows, as for `checkins` and `nudges`. The Streak adds no table: it is computed on read from these tables and `checkins`. |
| `0015_swap_offers.sql` | Swap offers. `swap_offers`: `id`, `home_id`, `offered_task_id`, `requested_task_id` and the two Resident ids (all `ON DELETE CASCADE`), `plan_date` (`date`, the Home's local date), `status` (`pending`, `accepted`, `declined` or `cancelled`), `created_at` (from the injected clock) and `answered_at` (null exactly when pending, by CHECK). CHECKs: the two Tasks differ and the two Residents differ. Index on `(home_id, plan_date)`; a partial unique index on `(plan_date, offered_task_id, requested_task_id) WHERE status = 'pending'`. Expand only: one new table. Dropped by `0060`, with Swap removed from the app. |
| `0016_two_person_assignments.sql` | Two-person Tasks. The primary key of `day_plan_assignments` changes from `(run_id, task_id)` to `(run_id, task_id, resident_id)`, so a two-person Task has **one row per Resident** in a run (a one-person Task still has one; the Allocation checker, not the key, guarantees the count). Nothing else changes: `task_residents` and `completion_residents` already hold one row per Resident. Expand-compatible, since a key is loosened; the Down fails if a two-person Task is already planned, so delete those rows first. |
| `0017_llm_calls.sql` | `llm_calls`: `home_id` (references `homes`, `ON DELETE CASCADE`), `call_date` (`date`, the Home's local date), `calls` (`integer`); primary key `(home_id, call_date)`. The per-Home daily cap on LLM allocator calls. A call is reserved before it is made, outside the planning transaction, with one `INSERT ... ON CONFLICT DO UPDATE SET calls = calls + 1 WHERE calls < cap`, so failed, timed-out and rolled-back calls still count and concurrent ticks never pass the cap. Expand only; Down drops it. Old rows are not cleaned up. |
| `0018_day_plan_explanations.sql` | `day_plan_explanations`: `run_id` (references `allocation_runs`, `ON DELETE CASCADE`), `resident_id` (references `residents`, `ON DELETE CASCADE`), `text_en`, `text_pt` (`text`), `fingerprint` (`text`), `created_at` (`timestamptz`); primary key `(run_id, resident_id)`. The LLM-written explanation of a Resident's Day Plan in both locales, written after planning with `ON CONFLICT DO NOTHING`. The fingerprint is a hash of the Resident's `(task_id, reason)` assignments and Energy when the text was written; the Day Plan view shows the text only while it still matches, otherwise the template computed from the reasons. Only accepted LLM text is stored, never a template. The cascades remove a Resident's row when they leave. Expand only; Down drops it. |
| `0019_day_plan_explanation_headlines.sql` | Adds `headline_en`, `headline_pt` (`text`, nullable, no default, no backfill) to `day_plan_explanations`, with a check that a row has both or neither. `text_en` and `text_pt` now hold the **detail**. A row written before this migration has NULL headlines and is treated as absent: the Day Plan view shows the template for that day and nothing is rewritten. Expand only, so it is safe to deploy before the code that uses it (the old binary's `INSERT` names its columns and its `SELECT` reads only `text_*` and `fingerprint`); Down drops the check and both columns. |
| `0020_user_identity.sql` | `users.display_name` (nullable `text`, no default, no backfill; not unique, and it travels with the User between Homes) with `CHECK (char_length(display_name) BETWEEN 1 AND 40 AND display_name = btrim(display_name))`, and `users.photo_key` (nullable `text`, always null until the photo tickets land) with `CHECK (photo_key ~ '^avatars/[A-Za-z0-9_-]{22,}\.(webp\|jpg)$')`. Expand only. Go (`users.NormalizeName`) is the real validator: it trims Unicode whitespace and rejects control characters; the CHECKs are the last guard (`char_length` counts code points in a UTF-8 database, as Go does; `btrim` strips only ASCII spaces). The name shown for a User without a display name (the part of the email before the last `@`) is computed on read and never stored, so it follows email changes. Down drops both constraints and columns. |
| `0021_nudge_outcome.sql` | What the push service answered for a nudge. `nudges.outcome`: nullable `text` with a `CHECK` in `delivered`, `failed`, `gone`, no default. A Resident's devices combine into one value: `delivered` if any device was accepted, else `failed` if any failed, else `gone` (every device answered gone and was pruned). `delivered` means the push service accepted the message (2xx), not that the phone showed it. Null means a row from before the migration, a crash between the claim and the send, or a claim whose send was dropped when the tick's nudge deadline ran out. The row goes when the Resident leaves the Home (`ON DELETE CASCADE`), so push history of former Residents disappears. Read by `GET /admin/overview` and `GET /admin/flow`, where a null counts as `unknown`. Expand only: one nullable column. |
| `0022_llm_call_events.sql` | `llm_call_events`: one row each time the Planner would ask the allocator model, and one per Home the explainer is asked about (see [Daily Allocation](allocation.md)); read by `GET /admin/ai` and `GET /admin/flow` ([The admin dashboard](admin.md)). `id`, `created_at`, `local_date`, `home_id` and `run_id` (both nullable, `ON DELETE SET NULL`, so history outlives a deleted Home or a run `ReplanHome` deletes), `service` (`allocator` or `explainer`; `0027` adds `categorizer`, `0032` adds `voice`, `0055` adds `receipt` and `0056` adds `chat`), `model`, `outcome` (`accepted`, `rejected_by_referee`, `invalid_response`, `timeout`, `error`, `skipped_cap`, `skipped_budget`; both columns CHECKed), `violation_kinds` (`text[]`), `latency_ms`, `input_tokens`, `output_tokens`, `est_cost_micros` (all nullable). Ids, numbers and fixed vocabulary only: never prompts, output, names or titles. Indexes on `(created_at)` and `(service, local_date)`. Best effort: written after the planning transaction commits, so a crash can lose a row; `llm_calls` stays the authoritative cap. About 2 rows per Home per day; pruning old rows is planned, not built. Expand only; Down drops it. |
| `0023_llm_call_event_items.sql` | `llm_call_events.items_sent` and `items_accepted` (nullable integers): for an explainer row, the Residents asked about and the summaries kept; null on allocator rows, and `items_accepted` is null when no call was made. Numbers only. Expand only; Down drops the columns. |
| `0024_finance_credentials.sql` | `finance_credentials`: `user_id` (uuid, primary key, references `users`, `ON DELETE CASCADE`), `client_id_enc` and `client_secret_enc` (`bytea`, each `version \|\| nonce \|\| ciphertext+tag` from AES-256-GCM, never plaintext), `key_version` (`smallint`, the blob's version byte repeated so a key rotation can find old rows with SQL), `updated_at` (from the injected clock). One row per User, no Home reference. Expand only; Down drops the table. |
| `0025_finance_items_sources.sql` | `finance_items`: `id` (uuid), `user_id` (references `users`, `ON DELETE CASCADE`), `pluggy_item_id` (text), `connected_at`, `last_synced_at` (null until a sync), `import_complete` (default false), unique `(user_id, pluggy_item_id)`. `finance_sources`: `id`, `user_id` (references `users`, `ON DELETE CASCADE`), `item_id` (references `finance_items`, `ON DELETE CASCADE`), `pluggy_account_id`, `kind` (`checking`, `savings` or `credit_card`), `name`, `currency` (`char(3)`), unique `(item_id, pluggy_account_id)`. Every finance table carries `user_id` with cascade, even where a parent implies it, so isolation is `WHERE user_id = $1`; neither references a Home. Expand only; Down drops both. |
| `0026_finance_transactions.sql` | `finance_sources.import_cursor` (`date`, null): the last day fully imported, the resume point of the 12-month import. `finance_transactions`: `id`, `user_id` (cascade), `source_id` (references `finance_sources`, `ON DELETE CASCADE`), `provider_id` (Pluggy's transaction id, the de-duplication key), `posted_on` (date, São Paulo), `amount_cents` (`bigint`, signed from the Source's point of view: negative is money out), `currency` (`char(3)`, `CHECK` BRL), `description`, `merchant_key`, `type` (`income`, `expense`, `transfer`) with `type_set_by` (`auto`, `user`), `spending_category` (the 13 ids, null unless the type is `expense`, enforced by a `CHECK`) with `category_set_by` (`auto`, `user`, `fallback`), `installment_number` and `total_installments` (both null, or `1 <= n <= m`), `created_at`, `updated_at`. Unique `(source_id, provider_id)`, index `(user_id, posted_on)`. No Home is referenced. Expand only; Down drops the table and the column. |
| `0027_finance_categories.sql` | `finance_merchant_categories`: `user_id` (cascade), `merchant_key`, `spending_category` (the 13 ids, `CHECK`), `updated_at`, primary key `(user_id, merchant_key)`; the User's saved correction, step 1 of the Spending Category decision. `finance_llm_calls`: `user_id` (cascade), `call_date` (São Paulo), `calls`, primary key `(user_id, call_date)`; the Categorizer's daily cap, reserved before each call. `llm_call_events_service_check` is dropped and re-added to allow `categorizer`; those rows have `home_id` and `run_id` null and no user column, so they are counts and cost only. Expand only; Down deletes the `categorizer` rows, restores the old CHECK and drops both tables. |
| `0028_finance_bills.sql` | `finance_bills`: `id`, `user_id` (cascade), `name`, `expected_cents` (`bigint`, `CHECK > 0`), `due_day` (`smallint`, `CHECK` 1 to 31), `created_at`, `updated_at`; a Bill is a template, the day is clamped to the month's last day on read. `finance_bill_payments`: `bill_id` (references `finance_bills`, cascade), `user_id` (cascade), `month` (first day of the month), `paid_by` (`hand` or `bank`), `transaction_id` (nullable, `UNIQUE`, references `finance_transactions`, `ON DELETE SET NULL`, so one Transaction matches at most one payment), `paid_at`, primary key `(bill_id, month)`: one row per Bill per paid month. The sync writes `bank` rows with a `transaction_id`. No Home is referenced. Expand only; Down drops both tables. |
| `0029_finance_settings.sql` | `finance_settings`: `user_id` (primary key, references `users`, cascade), `monthly_income_cents` (`bigint`, nullable, `CHECK > 0`; `NULL` is "not set"), `updated_at`. At most one row per User. Expand only; Down drops the table. |
| `0030_finance_bill_payment_undone.sql` | `finance_bill_payments.undone_at` (`timestamptz`, null): an undone `bank` payment keeps its row as a tombstone, so the matcher never pays that Bill-month again; reads treat it as unpaid. Expand only; Down drops the column. |
| `0031_finance_bill_reminders.sql` | `finance_bill_reminders`: `user_id` (cascade), `bill_id` (references `finance_bills`, cascade), `month` (first day, local), `kind` (`due_soon` or `overdue`), `sent_at`, `outcome` (nullable: `delivered`, `failed`, `gone`), primary key `(bill_id, month, kind)`. A row is a claim made before the send, as in `nudges`. Expand only; Down drops the table. |
| `0032_voice_calls.sql` | `voice_calls`: `user_id` (cascade), `call_date` (the Home's local date), `calls` (`CHECK >= 0`), primary key `(user_id, call_date)`; a Resident's daily count of voice calls, reserved before each call (the limit, 20, is `voice.DailyLimit` in Go, not in the schema). Counts only, no text column. Separate from `llm_calls`, so voice never spends a Home's allocator and explanation calls ([ADR 0020](../adr/0020-voice-commands-send-chore-titles-and-the-residents-words-behind-a-confirmation.md)). `llm_call_events_service_check` is dropped and re-added to also allow `voice`. Expand only; Down deletes the `voice` rows, restores the three-value CHECK and drops the table. Both are written by `POST /home/voice/interpret` (see [Voice commands](backend.md#voice-commands)). |
| `0033_finance_category_budgets.sql` | `finance_category_budgets`: `user_id` (cascade), `spending_category` (one of the 13 ids, checked in Go), `limit_cents` (`bigint`, `CHECK > 0`), `updated_at`, primary key `(user_id, spending_category)`, which also serves the per-User read. A row is a Spending limit; no row is "no limit". There is no month column: a limit holds for every month and there is no history. Expand only; Down drops the table. |
| `0034_finance_bill_payment_expected.sql` | `finance_bill_payments.expected_cents` (`bigint`, null, `CHECK > 0`): the Bill's expected amount when the month was paid, so a later edit does not change a paid month. Limits: a payment made before this migration has `NULL` and reads at the Bill's current amount; an unpaid past month shows the current amount; a Bill is listed only from its created month, so history before that is not kept. Bills are not soft-deleted: deleting one, or "delete my finance data", still erases its payments with it. Expand only; Down drops the column. |
| `0035_finance_bill_suggestion_dismissals.sql` | `finance_bill_suggestion_dismissals`: `user_id` (cascade), `merchant_key`, `dismissed_at`, primary key `(user_id, merchant_key)`: a Bill suggestion the Resident dismissed, never offered again. In `financeTables`, so "delete my finance data" clears it. Expand only; Down drops the table. |
| `0036_finance_card_bill_days.sql` | `finance_sources.bill_close_day` and `bill_due_day` (`smallint`, null, `CHECK` 1 to 31): a credit card's closing and due day from Pluggy's `creditData` or typed by the User (`PUT /me/finance/sources/{id}/bill-days`); a sync or a reconnect fills them only while both are null, and never changes days already there. A card charge counts on the due date of its bill (`finance.CountsOn`); null (any other Source, or a card Pluggy gave no days for) counts on `posted_on`. Expand only; Down drops both. |
| `0037_finance_savings.sql` | Three nullable columns on `finance_settings`: `reserve_target_cents` (`bigint`, `CHECK > 0`), `contribution_base_cents` (`bigint`, `CHECK > 0`) and `reserve_share_percent` (`smallint`, `CHECK` 0 to 100), with `finance_settings_contribution_pair` requiring the last two to be both set or both null. `finance_investments`: `id`, `user_id` (cascade, indexed), `name`, `value_cents` (`bigint`, `CHECK >= 0`), `serves` (`reserve` or `goals`, `CHECK`), `created_at`, `updated_at`. `finance_goals`: `id`, `user_id` (cascade), `name`, `target_cents` (`bigint`, `CHECK > 0`), `position` (`int`), `target_month` (`date`, null, `CHECK` it is the first day of a month), `created_at`, `updated_at`, with `UNIQUE (user_id, position) DEFERRABLE INITIALLY DEFERRED`, so a reorder can rewrite every position in one transaction. Expand only; Down drops both tables, the constraint and the three columns. |
| `0038_finance_card_sign.sql` | Data only. Card rows had been stored with Pluggy's sign (a purchase positive), so every purchase read as a refund. Negates `amount_cents` on every `credit_card` Source's rows and restarts each Item's import (`import_cursor` null, `import_complete` false), so the sync re-reads 12 months and re-classifies them; since then the sync flips a card row's sign as it stores it. Down negates them back. |
| `0039_finance_card_bills.sql` | `finance_card_bills`: `id`, `user_id` (cascade), `source_id` (references `finance_sources`, cascade), `provider_id` (Pluggy's bill id), `closes_on` and `due_on` (`date`, São Paulo), `total_cents` (`bigint`, may be negative: a credit balance), unique `(source_id, provider_id)` so a sync updates a bill the bank corrects, index `(user_id, due_on)`. The bank's own card bills, written by the sync only ([ADR 0021](../adr/0021-a-closed-card-bill-takes-the-banks-total.md)); BRL bills only. Expand only; Down drops the table. |
| `0040_finance_saving_type.sql` | `finance_transactions_type_check` is dropped and re-added with a fourth type, `saving` (money put aside). The existing CHECK that only an `expense` has a `spending_category` already keeps a saving row without one. Down retypes every `saving` row as `transfer` (also category-free, so the row stays valid), then restores the three-value CHECK. |
| `0041_finance_source_display_name.sql` | `finance_sources.display_name` (`text`, null): the name the User gave the Source. A sync never writes it, so the bank's `name` keeps refreshing beside it; reads show `COALESCE(display_name, name)`. No CHECK: `nameField` in Go (trimmed, 1 to 60 code points, no control characters) is the validator. Expand only; Down drops the column. |
| `0042_finance_own_counterpart.sql` | `finance_transactions.own_counterpart` (`boolean NOT NULL DEFAULT false`): the other side of the payment is the User (a Pix or TED to themselves). Only the boolean is stored, never the other side's name or document. It also restarts every import (`finance_sources.import_cursor` null, `finance_items.import_complete` false), so the sync re-reads 12 months and sets the column on old rows; the upsert keeps each row's id, and classification leaves rows the User typed alone. Down drops the column (the reset is not undone). |
| `0043_finance_investment_values.sql` | `finance_investment_values`: `user_id` (cascade), `investment_id` (references `finance_investments`, cascade), `day` (`date`), `value_cents` (`bigint`, `CHECK >= 0`), primary key `(investment_id, day)`: one value per day it was written; a day with none takes the last earlier value when read. Seeds each existing Investment with today's (São Paulo) value. Expand only. |
| `0044_push_subscription_app.sql` | `push_subscriptions.app` (`text NOT NULL DEFAULT 'homeowner'`, `CHECK` `homeowner` or `revenue`): the app the subscription was made in, so Revenue's notifications go to Revenue's devices. Expand only. |
| `0045_finance_source_balances.sql` | `finance_source_balances`: `user_id` (cascade), `source_id` (references `finance_sources`, cascade), `day`, `balance_cents` (`bigint`, no sign check: an overdraft is negative), primary key `(source_id, day)`: the balance the bank reported, one row per day of a sync. Expand only; history starts at the first sync after it shipped. |
| `0046_finance_pluggy_investments.sql` | Investments can come from the bank: `finance_investments` gains `item_id` (references `finance_items`, cascade), `pluggy_investment_id`, `bank_value_cents`, `value_set_by` (`user` or `bank`, default `user`) and `bank_reported`, unique `(item_id, pluggy_investment_id)`; `serves` becomes nullable, but a hand-typed row must still have it (`CHECK`). Down deletes the bank's rows. |
| `0047_finance_source_credit_limit.sql` | `finance_sources.credit_limit_cents` (`bigint`, null, `CHECK >= 0`): a card's credit limit as its bank reports it (Pluggy's `creditData.creditLimit`). Expand only, no backfill. |
| `0048_finance_item_status.sql` | `finance_items.status`, `execution_status` and `connector_name` (all nullable text): what Pluggy last said about the Item and its institution, filled on connect and on each sync; null reads as `ok`. Expand only; Down drops the three. |
| `0049_chore_responsible.sql` | `chores.responsible_resident_id` (uuid, null means Nobody), references `residents` with `ON DELETE SET NULL`, so a Resident who leaves the Home (or a Home deleted with its last Resident) leaves the Chore with Nobody, and indexed (`chores_responsible_resident_idx`) for that cascade and for the updates that clear it when a Restriction is added. The foreign key cannot say the Resident lives in the Chore's Home, so `choresettings.SetResponsible` proves it in Go, in the same transaction that locks the Chore. Expand only, no backfill: every existing Chore stays with Nobody. Down drops the index and the column. |
| `0050_finance_manual_cards.sql` | `finance_manual_cards` (`id`, `user_id` cascade, `name`, `due_day` `CHECK 1..31`, `pix_recipient` text null, timestamps) and `finance_manual_card_bills` (`card_id` cascade, `user_id` cascade, `month` `CHECK` first of a month, `total_cents` `CHECK >= 0`, primary key `(card_id, month)`): a credit card kept by hand with one typed bill per month; a month with no row is "not typed", distinct from a typed 0. Expand only; Down drops both. |
| `0051_finance_transaction_note.sql` | `finance_transactions.note` text null, `CHECK char_length(note) BETWEEN 1 AND 200`: the User's Note on a Transaction; no Note is NULL, never `''`; no index, the search runs in the browser. Expand only; Down drops the column. |
| `0052_finance_pantry.sql` | The Pantry. `finance_pantry_items` (`id`, `user_id` cascade, `name`, `preferred_brand` text null, `fixed` boolean default false, timestamps) with a unique index on `(user_id, lower(name))`, so receipt matching cannot create a second "Café". `finance_pantry_run_outs` (`id`, `user_id` cascade, `item_id` cascade, `ran_out_on` date, `created_at`), indexed on `(item_id, ran_out_on)`. No state column: an item's state is derived from its run-outs and purchases. Expand only; Down drops both. |
| `0053_finance_pantry_receipts.sql` | `finance_pantry_receipts` (`id`, `user_id` cascade, `access_key` char(44) null, `store_name`, `store_cnpj` char(14) null, `issued_on` date, `total_cents`, `read_by` `sefaz` or `photo`, `created_at`; `UNIQUE (user_id, access_key)`, where NULLs stay distinct). `finance_pantry_receipt_lines` (`user_id` cascade, `receipt_id` cascade, `line_no`, `description`, `product_code` null, `quantity_milli` `CHECK > 0`, `unit`, `unit_price_cents`, `total_cents`, `line_key`, `item_id` null with `ON DELETE SET NULL`, `ignored`; primary key `(receipt_id, line_no)`, a line is never both matched and ignored), indexed on `item_id`. `finance_pantry_line_matches` (`user_id` cascade, `line_key`, `item_id` null with `ON DELETE CASCADE`, `ignored`, `updated_at`; primary key `(user_id, line_key)`, exactly one of an item and ignored). There is no column for the consumer's CPF, on purpose. Expand only; Down drops all three. |
| `0054_finance_pantry_list_edits.sql` | `finance_pantry_list_edits` (`user_id` cascade, `item_id` cascade, `quantity_milli` null `CHECK > 0`, `removed` default false, `updated_at`; primary key `(user_id, item_id)`): the User's change to the next Shopping list, deleted when a receipt line next matches the item. Expand only; Down drops it. |
| `0055_finance_pantry_photo.sql` | `finance_pantry_photo_calls` (`user_id` cascade, `call_date` the São Paulo date, `calls` `CHECK >= 0`; primary key `(user_id, call_date)`): the daily cap on receipt photo reads, counts only. `llm_call_events_service_check` is dropped and re-added with a fifth service, `receipt` (widened: every old row still passes; Down deletes the `receipt` rows first). A partial unique index `finance_pantry_receipts_photo_dup_idx` on `(user_id, lower(store_name), issued_on, total_cents) WHERE access_key IS NULL` makes a second photo of the same receipt a duplicate. Expand only. |
| `0056_finance_chat_calls.sql` | `finance_chat_calls` (`user_id` cascade, `call_date` the São Paulo date, `questions` `CHECK >= 0`; primary key `(user_id, call_date)`): the finance chat's daily count of questions, reserved before each question, counts only and never text ([backend](backend.md#the-finance-chat)). `llm_call_events_service_check` is dropped and re-added with a sixth service, `chat` (widened: every old row still passes; Down deletes the `chat` rows first). A `chat` row has no Home and holds numbers and fixed vocabulary only ([ADR 0027](../adr/0027-the-finance-chat-sends-a-users-own-finances-to-the-model-through-read-only-tools.md)). Expand only. |
| `0057_onboarding_home_first.sql` | No schema change: the Home becomes the first onboarding step. `users.onboarding_step` values `install` and `reminders` were reached under the old order, before any profile step, so they are reset to `NULL` and those Users start again (the Home if they have none, then the profile steps). Every other stored value keeps its meaning. Down is a no-op: the reset rows cannot be told apart from Users who never started. |
| `0058_home_name.sql` | `homes.name` (`text NOT NULL DEFAULT ''`): the Home's optional name ("Nosso lar"), at most 40 code points, trimmed in Go; `''` is an unnamed Home, which the app shows as a stand-in. Expand only: existing Homes read `''`. Down drops the column. |
| `0059_completion_home.sql` | `completions.home_id` (`uuid`, references `homes`, `ON DELETE CASCADE`), backfilled from the Completion's Task's Chore, and the index `completions_home_id_completed_at_idx` on `(home_id, completed_at DESC, id DESC)`, which the Home history (`GET /home/completions`) walks by keyset. Expand only: nullable, because the code running while it applies does not write it yet; Complete writes it from then on. Down drops the index and the column. |
| `0060_completion_home_contract.sql` | The contract half of `0059`. Re-runs its backfill for rows the old code inserted meanwhile, sets `completions.home_id` `NOT NULL`, and drops `swap_offers` (Swap was removed from the code). Deploy order: it must run only once code that writes `home_id` and has no Swap is live, so production promotes a commit with that code first, then this one. Down drops the `NOT NULL` and recreates `swap_offers` empty, as `0015` made it: the dropped offers are not restored. |
| `0061_finance_transaction_bill.sql` | `finance_transactions.bill_provider_id` (`text`, null): the id of the bank bill Pluggy says the charge is in (`creditCardMetadata.billId`), matched to `finance_card_bills.provider_id` of the same Source. No foreign key, because the bill can arrive after the charge, and no index, because the read joins through the bills' unique `(source_id, provider_id)`. The upsert keeps the stored value when a later sync names none. Expand only; Down drops the column. |
| `0062_finance_pantry_amounts.sql` | Pantry amounts ([ADR 0033](../adr/0033-a-pantry-items-duration-is-days-per-amount-over-whole-cycles.md)). `finance_pantry_items.unit_kind` (`text` null, `CHECK IN ('weight', 'count')`): the item's unit kind, null until first bought. `finance_pantry_line_matches.grams_per_unit` (`bigint` null, `CHECK > 0`): the weight of one unit of the product under that line key. `finance_pantry_receipt_lines.amount_milli` (`bigint` null, `CHECK > 0`) and `amount_kind` (`text` null, `CHECK IN ('weight', 'count')`), with a check that both are set or both null: the User's correction of the line's amount, in the kind the item had then. Two statements rewrite existing rows: every bought item gets the kind of its earliest matched line (`KG` is weight, anything else count, as `pantry.KindOf`), and a Shopping list edit whose item's latest line does not fit that kind has its `quantity_milli` cleared (its `removed` is kept, no row is deleted). Expand only; Down drops the columns and does not restore the cleared quantities. |

A Home is created by one transaction that inserts the `homes` row and the creator's `residents` row; if the `residents` insert hits the unique violation the transaction rolls back and no Home is left behind.

A User is created by the first authenticated request, with one `INSERT ... ON CONFLICT (cognito_sub) DO UPDATE ... RETURNING` statement, so two simultaneous first requests create one row. `users`, `push_subscriptions`, the three profile tables, `homes`, `residents`, `chores`, `tasks`, the two specific-setting tables, `allocation_runs`, `day_plan_assignments`, `invites`, `checkins`, `checkin_demand_restrictions`, `nudges`, `task_residents`, `completions`, `completion_residents`, `llm_calls`, `day_plan_explanations`, `llm_call_events`, `finance_credentials`, `finance_items`, `finance_sources`, `finance_transactions`, `finance_merchant_categories`, `finance_llm_calls`, `finance_bills`, `finance_bill_payments`, `finance_bill_reminders`, `finance_settings`, `finance_category_budgets`, `finance_bill_suggestion_dismissals`, `finance_investments`, `finance_investment_values`, `finance_goals`, `finance_card_bills`, `finance_source_balances`, `finance_manual_cards`, `finance_manual_card_bills`, the seven Pantry tables (`finance_pantry_items`, `finance_pantry_run_outs`, `finance_pantry_receipts`, `finance_pantry_receipt_lines`, `finance_pantry_line_matches`, `finance_pantry_list_edits`, `finance_pantry_photo_calls`), `finance_chat_calls` and `voice_calls` are the tables built. Everything else below is the planned schema from issue #1.

**"Recurring", the product definition (`SuggestBills`, `finance/rules.go`).** A merchant (grouped by `MerchantKey`) is suggested as a Bill when it has an Expense in each of the last 3 complete São Paulo calendar months; taking each month's largest Expense, the three amounts are each within 10% of their median (integer arithmetic) and the three days of the month are each within 5 days of the median day (clamped to the month's length, no wrap-around: the 30th and the 2nd are far apart). Ignored: income, Transfers, refunds, Transactions already linked to a Bill payment, and installment charges (a `PARC nn/mm` plan repeats monthly but is an Installment, not a Bill). Not suggested when a Bill already covers the merchant (`MatchBills`' name test without the amount: the folded Bill name, at least 3 characters, is contained in a folded description) or the Resident dismissed it. The proposed name is the longest prefix of the key's words contained, folded, in all three descriptions (so `NETFLIX.COM` gives `NETFLIX`) and at least 3 characters, so `MatchBills` can pay the accepted Bill later; the amount is the latest month's and the due day the median day. Known limit: if the amount varies, the accepted Bill matches the bank only on an exact amount, so it is paid by hand.

**Finance data rules.** Every finance table is named `finance_*` and carries `user_id` referencing `users` with `ON DELETE CASCADE`, never a Home, so leaving or changing Home deletes nothing and a future account deletion cascades. `DELETE /me/finance` runs `DELETE ... WHERE user_id = $1` over the `financeTables` list in `internal/finance/store.go` in one transaction (the Pluggy Item is left alone: it lives in the User's own Pluggy account). A catalog test reads `pg_catalog` for every `finance\_%` table and fails if one lacks the `user_id` cascade or is missing from `financeTables`, so a later finance table must be named `finance_*` and added to the list. Today the list has twenty-seven tables, children first: `finance_source_balances`, `finance_card_bills`, `finance_transactions`, `finance_sources`, `finance_items`, `finance_credentials`, `finance_merchant_categories`, `finance_llm_calls`, `finance_bill_reminders`, `finance_bill_payments`, `finance_bills`, `finance_settings`, `finance_category_budgets`, `finance_bill_suggestion_dismissals`, `finance_investment_values`, `finance_investments`, `finance_goals`, `finance_manual_card_bills`, `finance_manual_cards`, `finance_pantry_photo_calls`, `finance_pantry_line_matches`, `finance_pantry_receipt_lines`, `finance_pantry_receipts`, `finance_pantry_run_outs`, `finance_pantry_list_edits`, `finance_pantry_items` and `finance_chat_calls`.

**Finance tables.** Every one hangs on `users`; none touches a Home. The Finances redesign added `finance_category_budgets` (Spending limits), `finance_bill_payments.expected_cents` (the snapshot of a paid month) and `finance_bill_suggestion_dismissals`. Savings (`0037`) added `finance_investments`, `finance_goals` and three settings on `finance_settings`. The real leftover (`0039` to `0042`) added `finance_card_bills`, the `saving` type, `finance_sources.display_name` and `finance_transactions.own_counterpart`; `0061` added `finance_transactions.bill_provider_id`. Manual cards (`0050`) added `finance_manual_cards` and `finance_manual_card_bills`. Revenue's screens (#703) added `finance_sources.credit_limit_cents` and the Item status columns. The Pantry (`0052` to `0055`) added the seven `finance_pantry_*` tables, and `0062` the unit kind, weight per unit and corrected amount columns. The finance chat (`0056`) added `finance_chat_calls`. The diagram shows the columns of the tables those added or changed.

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

- **Spending limits** (`finance_category_budgets`, `0033`). One row per category with a limit; no row is no limit. A limit holds for every month: there is no month column and no history, so changing it changes past months too. `GET /me/finance/transactions` returns them as `limits`.
- **The paid-month snapshot** (`finance_bill_payments.expected_cents`, `0034`). Paying a month, by hand or by the bank matcher, copies the Bill's `expected_cents` into the payment row, so editing the Bill later changes only unpaid months. `GET /me/finance/bills` reads `COALESCE(payment, bill)` for `expectedCents`, and `paidCents` is the linked Transaction's amount for a bank payment, else the snapshot. The limit before it shipped: a payment made before `0034` has `NULL` and reads at the Bill's current amount, and an unpaid past month always shows the current amount. A Bill is listed, and paid by the bank, only from its created month (São Paulo), so there is no history before it.
- **The Bill's Spending Category is derived, not stored.** `GET /me/finance/bills` reads it through the newest not-undone bank payment's `transaction_id` to `finance_transactions.spending_category` (the same User's Transaction), so no column or migration holds it; it is `null` when no such Transaction has one.
- **Dismissed suggestions** (`finance_bill_suggestion_dismissals`, `0035`). A merchant key the Resident dismissed is never suggested again; accepting a suggestion creates an ordinary `finance_bills` row, which then covers the merchant.
- **The savings settings** (`finance_settings`, `0037`). The Emergency reserve target and the Monthly contribution are settings, not entities: nullable columns on the same per-User row as the Monthly income, each written by its own route without touching the others. The reserve's share is a whole percent of the base, so it keeps its meaning when the base changes; the base and the share are set and cleared together (a `CHECK`).
- **Investments** (`finance_investments`, `0037`, `0043`, `0046`). A name, the current value (zero allowed, for an Investment emptied but kept) and what it serves, the Emergency reserve or the Goals. Typed by hand, or read from the bank by the sync (`0046`, `UpsertBankInvestments`), keyed on `(item_id, pluggy_investment_id)`. A bank row keeps the bank's value in `bank_value_cents` beside the shown `value_cents`, and `value_set_by` says which is shown: `bank` until the User edits the value, then `user` until `POST .../use-bank-value` puts the bank's back. A bank row arrives with `serves` null (nothing picked yet; `PUT .../serves` picks it) and counts toward neither the reserve nor the Goals until then; a hand-typed row must have one (`CHECK`). `bank_reported` is true while the bank still returns the holding and turns false when a sync no longer sees it: the row is kept, never deleted, and a bank row cannot be deleted by the User (`409`), because the next sync would bring it back. Every value change, by hand or by the sync, also writes `finance_investment_values` (`0043`), the history Net worth reads.
- **Goals** (`finance_goals`, `0037`). A name, a target, a position in the User's order and an optional month (stored as its first day). A new Goal takes the next position after the highest; a delete leaves a gap, closed by the next reorder, which rewrites positions 1 to n in one transaction (the unique constraint is checked at commit).
- **The bank's card bills** (`finance_card_bills`, `0039`). Written only by the sync, one row per bill Pluggy reports for a card, closed and open, updated in place when the bank corrects one. Read by `CardSources` (every bill of each card, for the month outlook) and `CardBillsDue` (the bills due in a window, for classification). A charge names its bill by `finance_transactions.bill_provider_id` (`0061`), matched to `provider_id`; a closed bill's total is that month's card bill ([ADR 0021](../adr/0021-a-closed-card-bill-takes-the-banks-total.md), [backend](backend.md#the-month-outlook-and-the-leftover)).
- **Saving** (`type = 'saving'`, `0040`). Money put aside: neither an Expense nor a Transfer, with no Spending Category. Set by the sync's classification or by the User (`PATCH`).
- **The Source's display name** (`finance_sources.display_name`, `0041`). The User's own name for a Source, set by `PUT /me/finance/sources/{id}/name`. Every read that shows a Source name (the status, a Transaction's `sourceName`, the card lines of the outlook) shows `COALESCE(display_name, name)` and orders by it.
- **Manual cards** (`finance_manual_cards`, `finance_manual_card_bills`, `0050`). A card the bank cannot connect (a partner's), not a Source: `finance_sources.item_id` is `NOT NULL` and every Source read assumes Pluggy. Each typed month is one row; `Outlook` gives a month with no row the latest typed value before it, or 0 (`ManualBillIn`). Past months stay, because they are still the carry-forward. `pix_recipient` is a third party's name the User types, as it appears on the Pix receipt; it is the one name the finance tables store, it is deleted with the card and by `DELETE /me/finance`, and it is never logged. Changing it (or deleting a card that had one) restarts the import in the same transaction (`import_cursor` null, `import_complete` false), because the counterpart of a Pix is never stored and only a re-read of the 12 months reclassifies the old ones.
- **Own counterpart** (`finance_transactions.own_counterpart`, `0042`). Set by the sync from Pluggy's `paymentData` and refreshed on every upsert; always false on a card. It is true when the other side is the User, or when a debit went to a `pix_recipient` of the User's manual cards (an exact folded-name match, since no document is typed). The name and document it was decided from live in memory only.
- **Source balances** (`finance_source_balances`, `0045`). Written by the sync (`UpsertBalances`), one row per account Source per day it ran; a card's balance is never stored. `GET /me/finance` serves the latest as `balanceCents`; `GET /me/finance/net-worth` reads the history; `GET /me/finance/commitments` sums the latest of each `checking` Source as the start of the Month-end balance (`Store.CheckingBalanceCents`).
- **Reading the two histories: carry forward.** `finance_source_balances` and `finance_investment_values` hold a row only for a day a value was written, not one per calendar day. A reader asking for a day takes the row of that day, else the last one before it (`CarryForward` in `finance/carryforward.go`); a day before the first row has no value. Net worth's series and its month start read both histories this way ([backend](backend.md#net-worth)), so a sync that skipped a day, or an Investment nobody edited for months, still has a value on every day.
- **A card's credit limit** (`finance_sources.credit_limit_cents`, `0047`). Written on connect (`POST /me/finance/items`, `ConnectItem`) and by every sync (`SetCreditLimits`). The bank always wins, but a read with no limit keeps the stored one, so a flaky connector does not blank it; a value that is unreadable, negative or not in reais is stored as none. Null on every other kind, and on a card until a sync or connect sends one. Served as `creditLimitCents`; the Card bills screen shows the limit used.
- **The bank connection status** (`finance_items.status`, `execution_status`, `connector_name`, `0048`). Pluggy's own words, written on connect and at the start of each sync for the Item (`SetItemStatus`; a failed read only logs). Null until the next sync or connect, and a null reads as `ok`. The API never sends them as they are: `ItemWireStatus` maps them to `ok` or `reconnect` for `items[]` of `GET /me/finance`. `DELETE /me/finance/items/{id}` deletes the `finance_items` row alone: the existing cascades (`finance_sources`, then their Transactions, card bills and balances, and the Item's Pluggy `finance_investments` with their values) do the rest, while hand-typed Investments (`item_id` null) stay and a `finance_bill_payments` row keeps existing with `transaction_id` set null.
- **The Pantry** (`finance_pantry_*`, `0052` to `0055` and `0062`; [backend](backend.md#the-pantry)). Items, run-outs, receipts and their lines; an item's state, last price, each purchase's amount, its duration and its Shopping list row are computed on read, never stored ([ADR 0033](../adr/0033-a-pantry-items-duration-is-days-per-amount-over-whole-cycles.md)). A matched receipt line is a purchase, dated by the receipt's `issued_on`. Only the User's answers are stored: the item's `unit_kind`, a product's `grams_per_unit` on its line match (kept when a later answer omits it), and a line's corrected `amount_milli` with the `amount_kind` it was made in, which counts only while the item still has that kind; a receipt line's quantity, unit and prices are never rewritten. Deleting an item keeps its receipts (their lines go back to unmatched, `SET NULL`) but deletes its saved line matches (`CASCADE`), so the next receipt asks about those lines again. Receipts are idempotent through two unique keys: `(user_id, access_key)` for one read from SEFAZ or a photo that showed a key, and the partial `(user_id, lower(store_name), issued_on, total_cents) WHERE access_key IS NULL` for a photo without one. Nothing links a Pantry receipt to a Transaction.
- **Progress is never stored.** The reserve's saved amount (the sum of the Investments that serve it), each Goal's saved amount, this month's amounts and the expected months are worked out on every `GET /me/finance/savings` by the contribution split ([backend](backend.md#the-contribution-split)). With no history there is nothing to keep in sync: an Investment the User spends just gets a lower value, and a Goal that is done gets deleted.

## Planned tables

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
    chores ||--o| tasks : "one open at a time"
    tasks ||--|{ task_residents : "given to"
    residents ||--o{ task_residents : "receives"
    tasks ||--o| completions : "recorded by"
    homes ||--o{ completions : "history of"
    completions ||--|{ completion_residents : "done by"
    residents ||--o{ completion_residents : "did"
    residents ||--o{ checkins : "reports"
    checkins ||--o{ checkin_demand_restrictions : "limits for the day"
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
```

| Table | Holds |
|---|---|
| `users`, `homes`, `residents`, `invites` (built) | Accounts, Homes, membership (a User is a Resident of at most one Home), single-use 7-day Invites (claimed with one conditional `UPDATE`, so two simultaneous accepts have one winner) |
| `chores` (built) | Category, Demands, base Effort, Importance, people needed, build-up flag, interval in days, allowed weekdays, the responsible Resident (null for Nobody; cleared when they leave or get a lasting Restriction on it, [ADR 0025](../adr/0025-responsibility-binds-allocation-not-residents.md)) |
| (no table) | The Catalog of common Chores is Go code in `internal/catalog`. A Chore made from it is an ordinary `chores` row with no `catalog_id`, so adding an entry twice gives two Chores. |
| `tasks` (built) | Window, current Effort, status and `closed_on`; at most one open per Chore |
| `task_residents` (built) | A Resident's Commitment to a Task on a local day: `committed_on`, `committed_at`. Rows are history for the Streak and never deleted |
| `completions`, `completion_residents` (built) | The Task, its Home (`home_id`, so the Home history reads one index without joining through `tasks` and `chores`), the time and the Home's local date; the people who did it, one row each (the Streak is computed from these, [ADR 0003](../adr/0003-only-broken-commitments-break-a-streak.md)). Any Resident of the Home can correct the time and the people of a Completion dated in the last 30 local days ([ADR 0031](../adr/0031-any-resident-can-correct-a-completions-time-and-residents.md)); the people are replaced, and nothing keeps the old ones |
| `checkins`, `checkin_demand_restrictions` (built) | A Resident's Check-in for one local day: level, and the Restrictions that hold for that day only (never written to `user_demand_restrictions`) |
| `user_baselines`, `user_category_preferences`, `user_demand_restrictions` (built) | General Baseline, Preferences and Restrictions, on the User |
| `resident_chore_preferences`, `resident_chore_restrictions` (built) | A Resident's specific Preference and Restriction on one Chore; they beat the general ones (a specific Restriction only adds) |
| `allocation_runs` (built) | Home, local date, which allocator, outcome, fallback reason, recorded reasons; unique per Home and date |
| `day_plan_assignments` (built) | The Tasks a run proposed to each Resident, with the reason; a two-person Task has one row per Resident. A proposal, not `task_residents` (Committed) |
| `llm_calls` (built) | How many LLM calls (allocator and explanation) a Home made on a local date; the daily cap |
| `voice_calls` (built) | How many voice calls a User made on their Home's local date; the per-Resident daily limit, counts only |
| `finance_chat_calls` (built) | How many finance chat questions a User asked on a São Paulo date; the per-User daily limit, counts only. Cleared by `DELETE /me/finance` |
| `llm_call_events` (built) | One row per LLM attempt, `service` being `allocator`, `explainer`, `categorizer`, `voice`, `receipt` (a Pantry receipt photo read, migration `0055`, with no Home) or `chat` (one finance chat model call, migration `0056`, with no Home) (accepted, rejected, invalid, timed out, errored, skipped by cap or budget) with model, latency, tokens and estimated cost, and for the explainer the Residents asked and kept; no text. Best effort, outside the planning transaction |
| `day_plan_explanations` (built) | A Resident's LLM-written Day Plan summary in `en-US` and `pt-BR` (a headline in `headline_*` and a detail in `text_*`) with the fingerprint of the plan, Energy and Check-in level it describes; absent, or without a headline, means the view computes the template |
| `nudges` (built) | Which push nudge (Check-in reminder, Day Plan ready) a Resident already got on a local date, and the push service's answer (`outcome`); the claim that keeps the 15-minute tick from repeating it |
| `push_subscriptions` | One per device, owned by the User who last registered it, with the `app` it was made in (`homeowner` or `revenue`): the Allocation job's nudges go to `homeowner` rows, Bill reminders to `revenue` rows. Built. |
