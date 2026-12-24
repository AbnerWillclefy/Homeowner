# The Go backend

Terms such as **Allocation** and **Day Plan** are in [GLOSSARY.md](../../GLOSSARY.md); the shape follows [ADR 0002](../adr/0002-mirror-the-work-stack.md).

The backend is one Go module in `backend/`. In Go, code under `internal/` can only be imported from inside this module, and each folder is a *package*. `cmd/<name>/` holds a program's `main` function, an *entry point*. This page is the map: the boundaries, the flows and the rules that span packages. What one function does, its limits and a route's bodies and codes are in the doc comment there.

## Entry points

One binary, `cmd/api`, with a subcommand per job. Locally it is a plain HTTP server; on AWS Lambda the same image runs behind Lambda Web Adapter, which turns each invocation into an HTTP request ([ADR 0008](../adr/0008-scheduled-jobs-run-as-a-second-lambda-from-the-api-image.md)).

| Command | What it does |
|---|---|
| `api` or `api serve` | The HTTP API. |
| `api events` | The Allocation job's Lambda: serves only `POST /events` (the scheduled tick, and on staging a manual replan) and `GET /healthz`. |
| `api allocate` | One run of that job, then exits, for local use and manual catch-up: plans every Home whose Allocation time has arrived, explains the plans, settles the rank ledger, writes the weekly insights that are due, then sends the pushes. |
| `api finance-events` | The finance job's Lambda, hourly: the [Transaction sync](#request-flow), then the Bill reminders when push is on. With no `FINANCE_ENCRYPTION_KEY` it does nothing and never opens the database. |
| `api migrate` | Applies the database migrations and exits. |
| `api vapid` | Prints a new VAPID key pair for push, a one-off human step. |

An optional feature is off when its setting is missing: its routes, if any, answer `503` and the rest of the API runs. The settings are in `platform/config`; the secrets are read from SSM at start, in one call, through `*_SSM_PARAM` variables. A failed call stops the process, and so does a missing secret, except the finance key (`cmd/api/secrets.go`).

## Packages

The code is organised by domain ([ADR 0011](../adr/0011-split-each-domain-into-layer-folders.md)). Each domain package owns its data, its rules and its HTTP routes, and names its files by layer, so the same file name means the same job everywhere:

| File | Layer |
|---|---|
| `<package>.go` | The package doc, the domain model types and the sentinel errors. |
| `handler.go`, `handler_<topic>.go` | The HTTP controller: one method per route, which decodes the request, calls the domain and maps its errors to status codes. |
| `dto.go` | The named request and response shapes on the wire. |
| `store.go` | The repository: the only file that talks to Postgres. A large package splits it by topic (`bills_store.go`). |
| any other file | The domain's rules, for example `validate.go`, `resolve.go`, `schedule.go`. |
| `handler_test.go` | The black-box API tests of that domain's routes. |

Folders:

- `internal/<domain>/`: one per domain, in the tables below.
- `internal/identity/`: who is calling. The server's middleware puts the signed-in User and their Membership in the request context, so no domain imports another just to know its caller.
- `internal/platform/`: code that knows no domain.
- `internal/server/`: the composition root. `server.go` builds every domain's `Handler` and lists every route in one table; `auth.go`, `finance.go` and `admin.go` hold the guards, `boot.go` the launch reads, `cors.go` and `http.go` the outer middleware.

```mermaid
flowchart TD
    main["cmd/api"]
    server["server: route table, access middleware"]

    subgraph domains["internal/&lt;domain&gt;: handler, store, rules"]
        users
        homes
        invites
        chores
        choresettings
        catalog
        vocab
        profile
        tasks
        dayplan
        ranks
        residents
        push
        photos
        admin["admin (SQL only, imports no domain)"]
        nudge["nudge (job only)"]
        insight["insight (job step and its reads)"]
        voice["voice (reads only)"]
        pantry["pantry (Revenue's Pantry)"]
        finance["finance (Revenue's Finances)"]
        finchat["finchat (Revenue's chat, reads only)"]
    end

    llm["llmalloc: the LLM client"]
    nfce["nfce: the SEFAZ client"]
    pluggy["pluggy: the Pluggy client"]

    subgraph pure["pure rules, no I/O"]
        alloc["allocation"]
        schedule
        onboarding
        explain
    end

    subgraph platform["internal/platform"]
        auth
        clock
        config
        db
        httpx
        apitest
    end

    identity["identity: the caller"]
    mig["migrations: embedded SQL"]

    main --> server
    main --> dayplan
    main --> nudge
    main --> config
    main --> db
    server --> domains
    server --> identity
    server --> auth
    homes --> users
    homes --> chores
    homes --> onboarding
    invites --> homes
    users --> onboarding
    catalog --> chores
    choresettings --> chores
    choresettings --> profile
    dayplan --> tasks
    dayplan --> profile
    dayplan --> chores
    dayplan --> alloc
    dayplan --> choresettings
    dayplan --> explain
    ranks --> alloc
    ranks --> dayplan
    residents --> ranks
    main --> ranks
    residents --> users
    residents --> dayplan
    residents --> chores
    tasks --> schedule
    tasks --> alloc
    schedule --> alloc
    nudge --> dayplan
    nudge --> push
    nudge --> insight
    dayplan --> insight
    insight --> alloc
    insight --> llm
    insight --> explain
    llm --> explain
    main --> insight
    chores --> vocab
    chores --> profile
    profile --> vocab
    profile --> alloc
    voice --> chores
    voice --> dayplan
    voice --> vocab
    voice --> llm
    dayplan --> llm
    pantry --> llm
    pantry --> nfce
    finance --> pluggy
    finance --> llm
    finance --> chores
    finance --> push
    main --> finance
    main --> pluggy
    finchat --> finance
    finchat --> llm
    main --> llm
    main --> nfce
    main --> alloc
    main --> photos
    main --> push
    main --> auth
    llm --> config
    nudge --> alloc
    residents --> alloc
    voice --> alloc
    db --> mig
    apitest --> server
    apitest --> db
```

Every domain handler also imports `identity`, `platform/httpx` and, where it needs the time, `platform/clock`; those arrows are left out, as are most of `server`'s and `apitest`'s. `dayplan` is the only package that runs `Plan` and `Check`; the others that import `allocation` use its types, mostly `Date`. Where an import would make a cycle or tie two domains together, the caller declares a small interface and `cmd/api` or `server` passes the implementation in: `dayplan.Nudger`, `dayplan.Settler`, `dayplan.Insights`, `insight.RankReader`, `pantry.Groceries`.

A *pure* package or file does no I/O: no database, HTTP or clock. `purity_test.go` enforces it on the whole of `allocation`, `schedule`, `onboarding` and `explain`, and on every file but the listed edge files of `catalog`, `ranks`, `insight`, `finance` and `pantry`.

**The Home and its Chores**

| Package | Role |
|---|---|
| `users` | Creates the User on their first request, and holds the display name, the Nickname and how far onboarding got. |
| `onboarding` | The ordered onboarding steps; pure. |
| `homes` | A Home and who lives in it. `LeaveTx` is the one place a Resident leaves a Home: under the Home's row lock, and it deletes the Home when nobody is left. |
| `invites` | Single-use links to join a Home, valid seven days. Only the token's SHA-256 is stored. A failed join never uses the Invite up. |
| `chores` | The Home's Chores and `Validate`, the one validation of a Chore, shared with onboarding and voice. |
| `catalog` | The fixed Catalog of common Chores and the pure rules that turn questionnaire answers into proposals. Go code, no table. |
| `profile` | A User's Baseline, Preferences, Restrictions and away periods (`PUT /me/away`). |
| `choresettings` | A Resident's Preference and Restriction on one Chore, and who is responsible for it. `Resolve` is the pure rule that combines the general and specific settings. A new Restriction always wins: it sets the Chore back to Nobody ([ADR 0025](../adr/0025-responsibility-binds-allocation-not-residents.md)). |
| `schedule` | Pure: when a Chore's next Task opens and what Effort it has. |
| `tasks` | The open Tasks. `RefreshIn` applies `schedule` to a Home inside the caller's transaction, holding its Chores' row locks. |
| `dayplan` | Runs Allocation, stores the plan and its run record, and serves the Day Plan and the Task actions; see [Daily Allocation](allocation.md). |
| `allocation` | The pure Allocation module: `Plan` proposes and the referee `Check` refuses a plan that breaks a rule ([ADR 0004](../adr/0004-ai-allocates-behind-a-deterministic-referee.md)); see [Daily Allocation](allocation.md). |
| `explain` | Pure: the facts and the fixed templates behind a Day Plan explanation, and the check on model-written ones. |
| `ranks` | Points, Tiers and the Ranking; see [Ranks](#ranks). |
| `residents` | What housemates see of each other, and corrections to a Completion ([ADR 0031](../adr/0031-any-resident-can-correct-a-completions-time-and-residents.md)). `dto.go` is the privacy boundary: its structs embed no User, profile or Day Plan type, so Energy, Restrictions, away dates and emails never leave. |
| `insight` | [The weekly insight](#the-weekly-insight). |
| `nudge` | The Allocation job's pushes. It claims a row in the `nudges` ledger before each send, so a push goes out at most once ([ADR 0005](../adr/0005-ship-a-react-pwa-not-a-native-app.md)). |
| `voice` | [Voice commands](#voice-commands). |
| `vocab` | The Category, Demand and Importance ids, stored and sent as they are. |

**Finances, the clients and the operator API**

| Package | Role |
|---|---|
| `finance` | A User's Finances: the sync, the Bills, the outlook, the Goals. Revenue is its only client. |
| `pantry` | [The Pantry](#the-pantry), in Revenue too. |
| `finchat` | [The finance chat](#the-finance-chat). |
| `pluggy` | The client of Pluggy, the bank data provider; see [Request flow](#request-flow). |
| `nfce` | The client of the state tax office pages (SEFAZ) that show a grocery receipt. It calls only the hosts in a fixed table, never the URL a User scanned, and never reads the consumer's name or CPF. |
| `llmalloc` | The client of the language model (`Client`) and what is built on it: the Explainer, Insighter, Categorizer, ReceiptReader and `Converse`, plus the price table. It does I/O, and its callers check every answer in Go. The name outlived the LLM allocator it was written for ([ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md)). |
| `photos` | A User's photo. The browser uploads to a pending key in S3 with a presigned URL; the API checks the object and only then copies it to a public key that carries no user id. |
| `push` | Web Push: the subscriptions of each app and the `Sender`. A subscription the push service rejects is deleted. A payload never carries a name, a Bill, an amount or an insight's text. |
| `admin` | The read-only operator API ([ADR 0017](../adr/0017-operate-through-a-separate-admin-app-per-environment.md)). SQL only, and every report runs in a read-only transaction with a 5 second timeout. It returns aggregates: no email, name, user id or Chore title. |

**Platform**

| Package | Role |
|---|---|
| `platform/auth` | Turns a bearer token into `Claims`. `Cognito` accepts only a valid, unexpired ID token of this app with a verified email, and refuses everything when it has no signing key. |
| `platform/clock` | The only place allowed to read the time. |
| `platform/config` | Reads and validates the settings. Errors name the variable, never its value. |
| `platform/db` | Opens the `pgx` pool and runs the `goose` migrations embedded by `migrations`. |
| `platform/httpx` | JSON in and out: a size cap and strict fields on the way in, one error shape on the way out. |
| `platform/apitest`, `platform/puritytest` | The test harness of the [API seam](#the-two-test-seams) and the shared purity check. |

## Request flow

Middleware wraps the router from the outside in.

```mermaid
sequenceDiagram
    participant B as Browser (PWA)
    participant C as cors
    participant R as recoverPanics
    participant L as logRequests
    participant M as Router (ServeMux)
    participant H as healthz handler
    participant D as Postgres

    B->>C: GET /healthz (Origin header)
    C->>R: allowed origin gets CORS headers
    R->>L: a panic would become a 500 JSON error
    L->>M: one JSON log line per request, time from Clock
    M->>H: route match
    H->>D: Ping (2s timeout)
    D-->>H: ok
    H-->>B: 200 status ok
```

Unknown routes return `404` with `{"error":"not found"}`. The guards are not in that chain: each wraps the routes that need it, so `/healthz`, the VAPID key, an Invite lookup and CORS preflights stay open.

- **`requireUser`** verifies `Authorization: Bearer <token>`. Every failure gives the same `401`, so it says nothing about why; with no Verifier configured it answers `503` (it fails closed). It finds or creates the User and puts it in the request context. The token is never logged.
- **`requireResident`** adds the caller's Home, or answers `404 {"error":"no home"}`. Every route on a Home's data goes behind it, so nobody can reach another Home's data.
- **`requireFinance`** guards everything under `/me/finance` once, unknown paths included, in this order: `401` with no valid token, `403` unless the verified email is on the allowlist (an empty list allows nobody), then `503` with no encryption key. An outsider therefore learns nothing about the configuration. The refusal is logged without the email. The allowlist and the key come from SSM and are read at start, so a change applies at the next cold start; a missing key turns Finances off, not the API.
- **`requireSuperAdmin`** guards everything under `/admin/` once: the token must name the Cognito group `super-admin`, else `403`. It never creates a User or loads a Home. Membership of the group is granted by hand in each environment. The app that calls these routes is [The admin dashboard](admin.md).

**A secret in a path.** An Invite token is a credential and travels in the path of `/invites/{token}`, so the logs write `loggedPath`, with the token replaced. Any new route that carries a secret in its path must be added to `loggedPath`.

**`GET /boot`** answers every read the home screen makes at launch in one response, `{"sections": {"<path>": {"status", "body"}}}`. Each section runs the route's own handler in parallel, so its body is exactly that route's answer and one failure never fails the rest. The gates are the guards' own functions, not copies. For an allowlisted User it still adds finance sections that no client reads.

**The Pluggy client.** `pluggy.Client` is the interface and `NewHTTP` its only implementation, with no SDK. Money is parsed from the decimal text to centavos, never through a float. Its errors carry the operation and the status, never a body, and it logs nothing. The other side of a payment (`pluggy.Party`, a name and a document) lives in memory only: the sync reduces it to one boolean, and never stores or logs it.

**The seal flow.** Each User brings their own Pluggy credentials ([ADR 0019](../adr/0019-take-bank-data-from-pluggy-with-per-user-credentials-encrypted-by-the-app.md)). `finance.Seal` encrypts each with AES-256-GCM, bound to the User and the field, so a value copied to another row or column does not open. They are opened in memory just before Pluggy's `/auth` call, and no response, error or log carries the key, a credential or a sealed value. This protects a leaked database or backup. It does not protect against someone who can read both the database and the SSM key, or against the running API.

**The Transaction sync** (`finance.Syncer.Run`) runs hourly within a time budget, for the Items (bank connections) of allowlisted Users whose import is unfinished or whose last sync is over 24 hours old, the longest-waiting first. For each Item:

1. Read its status, accounts, card bills and Investments, and store today's balances. A failure in the status, the balances, the card bills or the Investments is logged and skipped; any other fails the Item, and the next run tries it again.
2. Read each account's Transactions in windows of at most a month, up to 12 months back. Each page is an upsert on Pluggy's id and the cursor moves after each window, so a run cut short resumes and a repeat changes nothing. Once complete, each daily sync reads the last 45 days again, because a card charge can post weeks late.
3. Classify the rows, pay Bills from matching bank Expenses (never one the User has undone), and give each Expense a Spending Category.

Its rules, each stated in full where it lives:

- **Sign.** `amount_cents` is signed from the account's point of view: negative is money out, on a card too (Pluggy sends a card purchase positive, so `toRows` flips it). Direction comes from the sign, never from Pluggy's `type`. Days are São Paulo dates.
- **The User's word wins.** A sync never changes a type, a category or a Note the User set.
- **Classification** (`Classify`, first match wins): saving, bill payment phrases, a debit equal to a card bill near its due date, a payment to the User themselves or to a manual card's Pix recipient, a matching debit and credit on two accounts within 3 days, then the sign. A credit on a card is a refund, so an Expense.
- **Spending Category**, for Expenses only: the User's choice on another part of the same purchase, the User's saved correction for that merchant, Pluggy's category, then the Categorizer (a model that sees merchant keys only, 10 calls a day per User), else `other`.
- **Privacy.** Logs carry counts and ids, never a description, an amount or a credential; a test captures them.

**Bill reminders** (`finance.Reminders`, rule `DueReminders`) run in the same event: from 09:00 on the User's local clock, one push per kind for the unpaid Bills due today, due tomorrow or overdue this month (`bill_due_today`, `bill_due_soon`, `bill_overdue`). They go only to devices subscribed through [Revenue](revenue.md), name no Bill and no amount, and are claimed in a ledger first, so each is delivered at most once.

## The month outlook and the leftover

The month outlook says what each month takes from the Monthly income, and so what is left: the **Leftover**. It is the pure rule `Outlook` in `finance/outlook.go`. `Handler.loadOutlook` gathers its inputs and is its one caller, so the commitments, savings, net worth and transactions routes cannot disagree.

```mermaid
flowchart LR
    SR["SpendRows: the months' rows, by CountsOn"] --> O["Outlook (pure)"]
    CS["CardSources: cards with their stored bills"] --> O
    IP["InstallmentPlans"] --> O
    MB["MonthBills: other Bills"] --> O
    BU["Budgets: Spending limits"] --> O
    LM["SpendRows of the 3 months before current, median by plannedBaseline"] --> O
    SS["SavingsSettings: Monthly contribution"] --> O
    IN["Income"] --> O
    O --> MO["MonthOutlook per month: cards, other Bills, installments off the card, planned (by plan and at pace), spent off the card, saving, total, leftover, leftover at pace"]
    MO --> ME["monthEnds (pure), CommitmentsView only"]
    CB["Store.CheckingBalanceCents: latest balance of each checking Source"] --> ME
    SR --> ME
    CS --> ME
    IN --> ME
    ME --> MEB["MonthEnd per month from the current one: start, income (received or expected), end by plan, end at pace, card bills due later"]
```

`TotalCents` is the sum of six parts, and the Leftover is the Monthly income minus it (negative when the month takes more, absent with no income):

1. **Card bills**, one line per card. In the current month it is the bill still to pay: the latest closed one until it is paid or past due, then the open one ([ADR 0024](../adr/0024-the-current-month-counts-the-card-bill-still-to-pay.md)). Each later month counts the next bill. A **manual card** adds the amount the User typed.
2. **Other Bills**, paid or not, except one paid with a card, whose money is in the card bill.
3. **Installments off the card.**
4. **Planned spending** per Spending Category: its Spending limit, or else its Usual spending (the median of the last 3 months), less what already counts in the month, never below zero.
5. **Spent off the card**, in the current month only, without Bill payments.
6. **Saving**: the larger of what was put aside this month and the Monthly contribution, never both. So the Leftover is what remains after saving.

The invariants behind it:

- **`CountsOn` decides the month.** A card charge counts in the month its bill is due, not the day it was bought. Everything else counts on its posted day, as does a card with no known closing or due day.
- **The bank's total wins.** A closed bill the bank reported takes its total, and its charges and installments are not added again ([ADR 0021](../adr/0021-a-closed-card-bill-takes-the-banks-total.md)).
- **Each charge counts once**, and no month lacks a bill: a charge that names a bill is held by that bill only, and the closing day belongs to one side (`decideClosingDays`).

Four more figures come from the outlook. **Leftover at current pace** replaces the planned spending with the Usual spending. **Committed** is the month's card bills plus what was spent off the cards. The **Daily allowance** and the **Pace** (`finance/pace.go`) measure spending against the days of a month.

**The Month-end balance** (`monthEnds`, [ADR 0032](../adr/0032-the-projection-follows-the-bank-balance.md)) says what the checking accounts will hold when each month ends, where the Leftover says what the income leaves. It starts at the latest synced balance, adds the income still to come, subtracts what is still to pay, and chains month to month. It counts a card bill in the month it falls due, and never subtracts again what already left the balance. Its known limits are in its doc comment.

**View methods.** The reads are exported methods on `finance.Handler` (`MonthView`, `CommitmentsView`, `SavingsView` and others) that take the User id as a parameter and return the route's response type. The routes and the [finance chat](#the-finance-chat) call the same ones.

## Net worth

**Net worth** is what the User has today: the account balances plus the Investments minus the card bills not yet paid. The rules are pure, in `finance/networth.go`.

```mermaid
flowchart LR
    SYNC["Transaction sync"] -->|"UpsertBalances, one row per account Source per day"| SB[("finance_source_balances")]
    SYNC -->|"UpsertBankInvestments"| INV[("finance_investments")]
    USER["Investment writes from Revenue"] --> INV
    INV -->|"every value change"| IV[("finance_investment_values")]
    SB -->|"BalanceHistory"| H["NetWorth handler"]
    IV -->|"InvestmentValues"| H
    INV -->|"current values"| H
    OUT["loadOutlook: current and next two months"] -->|"UnpaidCardBills"| H
    H --> R["today, series, monthStart, monthChange"]
```

- A card's own balance is never stored, so nothing is subtracted twice. `UnpaidCardBills` matches bills to accounts by id, so manual cards, which have no account, are left out.
- The series over time holds balances and Investments only, because past bills are not stored. A day with no stored value takes the last one before it (`CarryForward`).

## The contribution split

The contribution split says how much of this month's Monthly contribution goes to the Emergency reserve and to each Goal, and when each is expected to be reached. It is the pure rule `SplitContribution` in `finance/contribution.go`, worked out on every read and never stored. It is never called "allocation": that is the Chores module.

1. **Spread the pot.** The Investments that serve Goals fill the dated Goals first, earliest first, then the others in the User's order.
2. **Simulate month by month**, for at most 120 months. The reserve takes its share, never more than it misses. Each dated Goal takes what it needs per month to arrive on time. The rest goes to the Goals in the User's order. The parts always add up to the contribution; what no Goal can take is `Unassigned`.
3. **Read off the months.** The first month a target is reached is its expected month, and a Goal expected after its own date is `Late`.

The savings route then compares the Leftover with zero, because the Leftover already subtracts the contribution. Above zero, `Extra` runs the split again with it and says how many months sooner a target is reached; below zero, `OverLimit` lists the Spending Categories over their limit.

## Voice commands

A Resident speaks; the browser turns the speech into text and the API turns that text into proposed actions. **The server only interprets, and the browser applies.** Each proposed action is the exact request an existing route already accepts, and the PWA sends it after the Resident has seen it. So voice grants no new permission and every route checks its own rules again. When an action applies by itself and when it waits for Confirm is in [web.md](web.md#voice-commands) and [ADR 0035](../adr/0035-voice-actions-may-apply-after-a-visible-timer-amends-0020.md), which amends [ADR 0020](../adr/0020-voice-commands-send-chore-titles-and-the-residents-words-behind-a-confirmation.md).

```mermaid
sequenceDiagram
    participant B as Browser (Web Speech API)
    participant P as PWA voice Sheet
    participant A as API: POST /home/voice/interpret
    participant D as Postgres
    participant L as Anthropic (tool calls)
    participant R as API: the existing routes
    B->>P: transcript (the audio stays with the browser's speech service)
    P->>A: { transcript, locale, history: the turns since the last apply }
    A->>D: this Home's Chores, today's Day Plan, its Residents, its Completions of the last 30 days
    A->>D: reserve 1 of the Resident's 20 voice calls today
    A->>L: today + transcript + Residents + Chores + open Tasks + history + 6 tools (10s deadline)
    L-->>A: tool calls
    A->>A: strict decode, drop unknown or foreign ids and days out of reach, chores.Validate, fill person slots, cap at 5
    A->>D: one llm_call_events row, service voice
    A-->>P: { status, actions, remaining }
    P->>P: Resident removes or picks, then the timer runs out, or Confirm when a gate holds
    P->>R: each action, one after another (a Completion to POST /home/chores/{id}/completions)
```

- **What the model sees** (`tools.go`): the date, the locale, the transcript, the Home's Chores, today's open Tasks with their relation to the speaker, the Residents' ids and display names, and the earlier turns. Never an email, Energy, Restrictions, Preferences, who holds a Task, Completions or anything of another Home; tests walk the prompt's keys.
- **The model's output is untrusted.** Its tool calls are decoded strictly, every id must be one that was sent, a Chore passes `chores.Validate`, and at most 5 actions come back. A new record is dropped when the Resident's own words put it on a day out of reach, whatever day the model gives. The verb of a Task action is chosen in Go from the Task's relation, never by the model. An ambiguous command becomes `candidates` for the Resident to pick from. No free text of the model is shown, only the validated name of a new Chore; words it did not understand are returned only when they are an exact span of the Resident's own transcript.
- **Earlier turns** come back from the browser, because the server keeps nothing between calls, so they are untrusted in the same way (`record.go`).
- **The limit** is 20 calls per User per Home-local day, reserved in one statement right before the model call: concurrent requests cannot pass it, and a failed call still counts. Every outcome writes one `llm_call_events` row of numbers and fixed words. Transcripts are neither stored nor logged.

## The Pantry

The Pantry is a User's private list of grocery items and whether each one ran out, fed by the receipts they add. It hangs on the User, never a Home, and sits behind the finance allowlist ([ADR 0026](../adr/0026-read-grocery-receipts-from-sefaz-with-an-ai-read-photo-as-a-confirmed-fallback.md)). Its rules are pure, in `pantry/rules.go`.

**State is derived, never stored.** An item ran out when its latest run-out is after its latest purchase, or it was never bought (`StateOf`). A purchase is a receipt line matched to the item. The amount of a purchase, how long an item lasts ([ADR 0033](../adr/0033-a-pantry-items-duration-is-days-per-amount-over-whole-cycles.md)) and the Shopping list are also worked out on each read. Only the User's answers are stored, and a receipt's prices and quantities are never rewritten.

**Adding a receipt.** Revenue sends what the User scanned or pasted, or a draft read from a photo:

```mermaid
sequenceDiagram
    participant R as Revenue
    participant A as API (pantry)
    participant S as SEFAZ (nfce)
    participant M as Anthropic (ReceiptReader)
    participant D as Postgres
    R->>A: POST /me/finance/pantry/receipts {code}
    A->>A: nfce.ParseCode: keep only the 44-digit key
    A->>D: already saved under this key?
    alt saved before
        A-->>R: 200 the saved receipt (SEFAZ not called)
    else new
        A->>S: POST the key to the state's fixed host
        alt read
            A->>D: receipt, lines, saved matches applied (one transaction)
            A-->>R: 201 receipt with its lines
        else state not in the table, or the page cannot be read
            A-->>R: 422 unsupported_state or 502 sefaz_unavailable
            R->>R: offer the photo
            R->>A: POST /me/finance/pantry/receipts/photo (JPEG)
            A->>D: reserve one of the day's 10 photo reads
            A->>M: the photo, strict schema, 20 s
            A-->>R: 200 {draft}, nothing saved
            R->>R: the User corrects and confirms
            R->>A: POST /me/finance/pantry/receipts {draft}
            A->>A: ValidateDraft again
            A->>D: save, read_by 'photo'
            A-->>R: 201 receipt
        end
    end
    loop each line with no saved match
        R->>A: PUT /me/finance/pantry/receipts/{id}/lines/{n}
        A->>D: line match (and any weight per unit) saved under its line key, applied to the same key on this receipt
    end
```

- **Saving is idempotent.** A receipt is unique per User by its access key, or by store, date and total when it has none, so a second tap returns the saved one.
- **A line is asked about once.** The User's answer is saved under `LineKey(description)`, and the next receipt with that line is matched on save.
- **The photo fallback.** The photo is held in memory for the call, never stored or logged. The model's draft goes back to the User, not to the database; saving is a second request, checked again by `ValidateDraft`, which removes anything shaped like a CPF. At most 10 photos a day per User.
- **The Shopping list** shows what is left of the groceries Spending limit, read from `finance`. Nothing flows the other way: a receipt is not a Transaction.

## The finance chat

A User on the finance allowlist asks a question about their own money in Revenue and gets a plain-text answer. The model reads the User's Finances through read-only tools that return what the GET routes already compute ([ADR 0027](../adr/0027-the-finance-chat-sends-a-users-own-finances-to-the-model-through-read-only-tools.md)).

```mermaid
sequenceDiagram
    participant R as Revenue (/chat)
    participant A as API: POST /me/finance/chat
    participant D as Postgres
    participant M as Anthropic (Converse)
    R->>A: { screen, locale, messages } (the last one is the question)
    A->>A: finance guard, 503 if no model, strict decode and validate
    A->>D: reserve 1 of the User's 20 questions today (São Paulo)
    loop at most 4 tool rounds, 20 s for the whole question
        A->>M: system prompt + 8 tools + the conversation so far
        M-->>A: tool uses (at most 4 run per round)
        A->>D: one llm_call_events row per model call, service chat (numbers only)
        A->>D: each tool: a finance view method for the token's User
        A->>A: redact: only the allowlisted fields, transfer and Manual card labels
        A->>M: the tool results, appended to the conversation
    end
    M-->>A: final text
    A-->>R: 200 { answer, remaining }
    R->>R: show it as plain text, keep the turn in component state
```

- **The tools** (`tools.go`) are the eight reads `month`, `history`, `daily`, `commitments`, `bills`, `card_bills`, `savings` and `net_worth`. Each calls a finance view method for the User id from the token, and a tool input that names a user is an error.
- **`redact`** (`redact.go`) copies every result field by field into an allowlist struct, so a field added to a finance response does not reach the model until someone adds it there. Transfer descriptions and Manual card names become fixed labels.
- **What reaches the model** besides the results: today's date, the screen, the locale and the conversation. Never row ids, credentials, bank connections, Bill suggestions, the Pantry, or anything of another User or a Home. The full lists are in ADR 0027 and the package comment of `finchat.go`.
- **The limits**: 20 questions a day per User, reserved before the first model call so a failed question still counts; 4 tool rounds and 20 seconds a question.
- **Nothing is kept.** Questions, answers and results are neither stored nor logged. Each model call writes one `llm_call_events` row of numbers and fixed words.
- **Advise, never act.** No tool writes, so an instruction hidden in a bank description can at most change what the caller is told about their own data. A tool that writes, or reads outside the caller's Finances, needs a new ADR.

## The weekly insight

Once a week each Resident gets a short reading of their past week and one recommendation, written by the model ([ADR 0041](../adr/0041-the-weekly-insight-sends-names-chore-titles-and-the-readers-own-week-to-the-model.md)). When it runs and how it fails are in [Daily Allocation](allocation.md); what the model is sent is in [What leaves for the model](system-context.md#what-leaves-for-the-model).

```mermaid
flowchart LR
    RD["dayplan.RunDue"] -->|"Monday Homes past their Allocation time"| WD["insight.Job.WriteDue"]
    WD -->|"facts, claim, fill texts"| T[("weekly_insights")]
    WD -->|"one call per Resident"| I["llmalloc.Insighter"]
    WD -->|"stored insights"| RD
    RD -->|"WeeklyInsightReady"| N["nudge: weekly_insight push"]
    API["GET /home/insights/current, GET /home/insights, POST .../dismiss"] -->|"the caller's own rows"| T
```

- **The job side** (`insight.Job`) runs only when `LLM_EXPLAINER_ENABLED` is on. Per Resident it gathers the `Facts`, claims the row, makes one call and keeps the text only if `ValidAnswer` passes. Only the reader's own points and tiers are sent, never a housemate's.
- **The read side** (`insight.Handler`) reads and writes only the caller's own rows, and its entries carry no ids and nothing of another Resident.

## Ranks

Points and a Tier reward a Resident for following the Day Plan ([ADR 0038](../adr/0038-points-follow-the-day-plan-and-settle-after-the-correction-window.md)); a User who picks a Nickname also appears in a global Ranking ([ADR 0039](../adr/0039-the-global-ranking-is-opt-in-under-a-nickname.md)). They belong to the User, not the Resident, so they survive leaving a Home.

```mermaid
flowchart LR
    subgraph facts["facts, Home-local dates"]
        DPA[("day_plan_assignments + allocation_runs")]
        C[("completions + completion_residents")]
        AW[("user_away_periods")]
    end
    L[("rank_days: settled days")]
    RF["Store.ReadFor: last settled row, then the live days"]
    R["ranks.ReplayFrom: pure rule"]
    facts --> RF
    L --> RF
    RF --> R
    R --> ME["GET /me/rank"]
    R --> RES["GET /home/residents: tier only"]
    R --> RK["GET /ranking: Nickname, tier, points"]
    R --> IN["insight: the reader's week"]
    T["Allocation tick: Planner.settle"] -->|"Store.Settle, days 30 or more days old"| L
```

- **The rule** (`ranks.go`, pure). A Task the Day Plan proposed to you and you completed that day earns its Effort in Points; one you took from the pool does not. From the third judged day in a row with no Completion, each costs Points. An away day is not judged, and refusing a Task never costs. Reaching a threshold promotes at once and protects the Tier for 7 days. The numbers are constants there.
- **One read.** `Store.ReadFor` runs a fixed number of queries however many Users, and every surface uses it, so they cannot diverge.
- **Settling.** A day is written to `rank_days` once it is 30 days old, when Completions can no longer be corrected ([ADR 0018](../adr/0018-a-resident-can-re-date-a-completion-up-to-30-days-back.md)), and is never recomputed. Deleting a Chore or leaving a Home later keeps the Points.
- **The privacy boundary.** `GET /ranking` returns data about people outside the caller's Home. Its `dto.go` structs are filled field by field: position, Nickname, tier, points and whether it is you, nothing else, and a test asserts the exact keys. Removing the Nickname takes the User out on the next read. Housemates see your Tier, never your Points.

## Routes

The route table in `backend/internal/server/server.go` is the list, with the finance routes in `finance.go` and the admin ones in `admin.go` beside it. Each handler method's doc comment states its codes, and each package's `dto.go` its bodies. A `400` on a form names each bad field with a stable code under `fields`. An id in the path that is malformed, unknown or of another Home or User answers the same `404`.

| Routes | Package | Guard |
|---|---|---|
| `GET /healthz` | `server` | none |
| `GET /boot` | `server` | `requireUser` |
| `/me`, `/me/name`, `/me/nickname`, `/me/onboarding` | `users` | `requireUser` |
| `/me/profile`, `/me/baseline`, `/me/preferences/…`, `/me/restrictions/…` | `profile` | `requireUser` |
| `/me/away` | `profile` | `requireResident` |
| `/me/photo…` | `photos` | configured, then `requireUser` |
| `/me/rank…`, `/ranking` | `ranks` | `requireUser` |
| `/categories`, `/demands` | `vocab` | `requireUser` |
| `/catalog…` | `catalog` | `requireUser` |
| `POST /home` | `homes` | `requireUser` |
| `/home`, `DELETE /home/residents/me` | `homes` | `requireResident` |
| `/home/residents…`, `/home/completions…` | `residents` | `requireResident` |
| `/home/chores`, `/home/chores/{id}` | `chores` | `requireResident` |
| `/home/chores/settings`, `/home/chores/{id}/preference`, `…/restriction`, `…/responsible` | `choresettings` | `requireResident` |
| `/home/day-plan…`, `/home/tasks/{id}/…`, `POST /home/chores/{id}/completions` | `dayplan` | `requireResident` |
| `GET /home/tasks` | `tasks` | `requireResident` |
| `/home/insights…` | `insight` | `requireResident` |
| `/home/voice…` | `voice` | configured, then `requireResident` |
| `POST /home/invites` | `invites` | `requireResident` |
| `GET /invites/{token}` | `invites` | none needed: the token is the credential, and the answer names no Home or person; with a session, `requireUser`, and it says if the caller lives in the Invite's Home |
| `POST /invites/{token}/accept` | `invites` | `requireUser` |
| `GET /push/vapid-public-key` | `push` | configured |
| `/push/subscription`, `/push/test` | `push` | configured, then `requireUser` |
| `/me/finance…` | `finance` | `requireFinance` |
| `/me/finance/pantry…` | `pantry` | `requireFinance` |
| `POST /me/finance/chat` | `finchat` | `requireFinance`, then configured |
| `/admin/…` | `admin` | `requireSuperAdmin` |

"Configured" is a wrapper that answers `503` when the feature's setting is missing. `DELETE /me/finance` erases everything the User has in Finances and the Pantry.

## The two test seams

A seam is the one place tests are allowed to push on the system.

```mermaid
flowchart LR
    T1["API tests (black box)"] -->|HTTP| S["server + real Postgres"]
    T1 -.-> F["fakes: Clock, Web Push, Cognito, the LLM client, Pluggy (pluggytest) and SEFAZ (nfcetest)"]
    T1 -->|"RunFinanceSync, RunFinanceReminders"| FJ["finance.Syncer and finance.Reminders, same database"]
    T1 -->|"RunAllocation"| P["dayplan.Planner, same database"]
    T2["Allocation tests (table-driven)"] -->|Plan, Check| A["allocation package"]
```

1. **The API.** `apitest.Start` runs the real server on a database cloned from a migrated template, with a fake clock and fakes only for what is outside the system. Options such as `WithPush` and `WithPluggy` add the fakes a test needs, and `App.RunAllocation`, `App.RunFinanceSync` and `App.RunFinanceReminders` run a job as its scheduled event does. Tests assert on HTTP responses, never on internals, except a run record that only the database shows.
2. **Allocation.** Table tests on the pure `Plan` and `Check`.

The pure rules of the other packages have table tests beside them. That is not a third seam: those functions take values and return values, so there is nothing to fake. The front ends have their own checks: [web.md](web.md), [admin.md](admin.md), [revenue.md](revenue.md).
