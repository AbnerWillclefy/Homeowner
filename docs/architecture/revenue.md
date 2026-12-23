# Revenue, the finance app

Related: [ADR 0023](../adr/0023-move-finances-into-a-second-installable-app-named-revenue.md) (why Finances is its own app), [ADR 0034](../adr/0034-revenue-offers-sign-up-into-the-shared-pool-amends-0023.md) (its sign-up), [ADR 0019](../adr/0019-take-bank-data-from-pluggy-with-per-user-credentials-encrypted-by-the-app.md) (Pluggy), [ADR 0026](../adr/0026-read-grocery-receipts-from-sefaz-with-an-ai-read-photo-as-a-confirmed-fallback.md) (receipts), [ADR 0027](../adr/0027-the-finance-chat-sends-a-users-own-finances-to-the-model-through-read-only-tools.md) (the chat). Design: [`docs/design/revenue/`](../design/revenue/README.md). Rules for changing it: [`revenue/CLAUDE.md`](../../revenue/CLAUDE.md). Commands: [development.md](../development.md#revenue). Terms: **User**, **Source**, **Bill**, **Goal**, **Investment**, **Pantry**, **Shopping list**, **Receipt** ([GLOSSARY.md](../../GLOSSARY.md)).

## What is built

Revenue is a second installable React app in `revenue/`, built on [Bedrock](bedrock.md). It shows a User their own money (Transactions, Bills, card bills, Spending Categories, Goals, Net worth, the Projection and the connected banks), keeps their Pantry and Shopping list, and answers questions about that money in a chat, "Perguntar". Finances lives only here: the Homeowner PWA has none of it.

- **Its own origin and build.** Its own bucket and CloudFront distribution per environment, manifest and service worker. The API lists its origin in `CORS_ALLOWED_ORIGINS`. The build reads its settings from `VITE_*` variables (`src/config.ts`) and fails naming the one that is missing. Deploy and environments: [Infrastructure](infrastructure.md#cicd).
- **The same API and accounts.** It calls the one Go API ([backend](backend.md)) with a Cognito ID token from the same user pool as the PWA.
- **Its own notifications.** Bill reminders go to devices registered with `app: "revenue"`, never to the PWA's.

```mermaid
flowchart LR
    U([User on the finance allowlist]) --> REV["Revenue, revenue/<br/>own bucket and CloudFront"]
    REV -->|"sign up, confirm, sign in, refresh, forgot password"| COG["Cognito: the same pool and app client as the PWA"]
    REV -->|"/me/finance/*, /push/*, Bearer ID token"| API["Go API, the same one"]
    REV -->|"Pluggy Connect script, SRI-pinned"| PCDN["cdn.pluggy.ai"]
    REV -->|"rear camera frames, QR decoded in the page"| CAM["Device camera, jsqr"]
    API -->|"NFC-e by access key"| SEFAZ["SEFAZ consultation page"]
    API -->|"receipt photo, when SEFAZ fails; chat questions with the User's own Finances"| LLM["Anthropic API"]
    API --> DB[("Postgres: the same database and User row")]
    JOB["Finance sync job, hourly"] --> DB
    JOB -->|"Bill reminders to app = 'revenue' devices"| PUSH["Browser push services"]
    PUSH --> SW["Revenue's service worker"]
```

## Sign-in and the gate

A person can make an account here or in the PWA, in the same pool. **An account is not access**: the API's finance allowlist decides who gets in.

```mermaid
sequenceDiagram
    participant U as User
    participant R as Revenue
    participant C as Cognito (shared pool)
    participant A as API
    opt New account (SignUp, Confirm, SignUpDone)
        U->>R: email, password and its confirmation
        R->>C: SignUp
        C-->>U: emailed code
        U->>R: the code
        R->>C: ConfirmSignUp
        R->>U: "Conta criada!", then sign-in with the email filled in
    end
    U->>R: email and password (SignIn)
    R->>C: InitiateAuth USER_PASSWORD_AUTH
    alt UserNotConfirmedException
        R->>C: ResendConfirmationCode
        R->>U: Confirm, then "Conta criada!" and sign-in
    else tokens
        C-->>R: ID and refresh tokens, saved under revenue.session
    end
    R->>A: GET /me/finance (Bearer ID token)
    alt 200
        A-->>R: status, Sources, items
        R->>R: Gate mounts the app (or Onboarding on a first run)
    else 403 not on the allowlist
        A-->>R: forbidden
        R->>U: "no access": the email, retry and sign out
    else 401
        R->>R: sign out, back to SignIn
    else 503 or network
        R->>U: retry or sign out
    end
```

- **The gate is a convenience.** `Gate` mounts the app only when `GET /me/finance` answers 200, which saves an outsider a screen of failing requests. The control is the API's `403` on every `/me/finance` route.
- **The signed-out screens are component state in `App.tsx`, not routes**, so signed out every path shows them. Known limit: the phone's Back button leaves the app instead of stepping back.
- **Cognito is called through `shared/auth/`**, the code Revenue shares with the PWA. Every email is sent in lowercase and shown as typed ([why](web.md#modules)). Its messages are never shown, only our own words for each kind of failure, and "forgot password" never says whether an email has an account. The password checklist guides; Cognito is the authority.
- **The session is Revenue's own**: the tokens sit in `localStorage` under `revenue.session`, so it never shares a session with the PWA, even for the same User. The query cache is cleared when the session ends.
- **No access** shows the signed-in email, read from the ID token for display only, a retry and sign out. It has no link to the PWA, on purpose.
- Every signed-out screen is drawn on Bedrock's [entry layout](bedrock.md#the-entry-layout).

## Onboarding

`/onboarding` is a four-step first run outside the navigation: Pluggy credentials, connect banks, Monthly income and saving, done. Every step can be skipped, and the same actions live on Sources and Settings. The Gate sends a User there only when they open `/` with no Sources, no Monthly income and no "finished" mark on this device. The mark is per device, so a User who skipped it on another device sees it once here. No amount is ever saved for the User: an untouched saving writes nothing.

## Language and theme

Texts are typed catalogs in pt-BR (the default) and English. The User's stored choice wins, then English only when the browser prefers it. The theme is System, Light or Dark, set before the first paint by a script in `index.html`.

## Install and notifications

```mermaid
flowchart TB
    subgraph Browser
      IB["InstallBanner: beforeinstallprompt,<br/>or the Share steps on iOS"]
      SET["Settings, NotificationsCard:<br/>the one place that asks permission"]
      SH["Shell: useSyncOnLaunch,<br/>renews an existing subscription"]
      SW["sw.ts: precache, push, notificationclick"]
    end
    SET -->|"GET /push/vapid-public-key"| API["API"]
    SET -->|"PUT /push/subscription, app revenue<br/>DELETE /push/subscription to turn off"| API
    SH -->|"PUT /push/subscription, app revenue"| API
    API --> DB[("push_subscriptions, app = 'revenue'")]
    JOB["Finance job: Reminders.Run, hourly"] -->|"ListByUsers(..., revenue)"| DB
    JOB -->|"kind bill_due_today, bill_due_soon or bill_overdue, url /bills"| SW
    SW -->|"tap: focus or open /bills"| Browser
```

- **The service worker caches the app shell and nothing else.** It has no runtime caching and no fetch handler, so tokens, passwords and Finances data are never stored or replayed by it.
- **Permission is asked in one place**, the Notifications card in Settings, when the User turns it on. On iOS the install steps come first, because Safari allows push only from the Home Screen app. Each launch renews an existing subscription and never revives one the User turned off.
- **A reminder never names a Bill or an amount.** The API sends a `kind`; the worker words it in the device's language. Every push shows something, even a broken one, because iOS revokes a subscription whose pushes show nothing.

## The frame

```mermaid
flowchart TB
    subgraph SHELL["Shell, src/app/Shell.tsx"]
      SB["Sidebar, 1024px and up<br/>brand, two groups, Settings at the foot<br/>badge on Contas a pagar, note 'Atualizado há'"]
      BB["BottomBar, below 1024px, not on /chat<br/>Início · Lançamentos · Planejar · Mais<br/>badge on Mais"]
      ASK["Floating Perguntar button, every screen but /chat<br/>and, on a phone, /pantry/list"]
    end
    GATE["Gate: GET /me/finance"] --> SHELL
    SB -->|"GET /me/finance/bills?month=this month"| BADGE[(billsKey)]
    SB -->|"GET /me/finance"| SRC[("['finance','sources']")]
    BB -->|"Planejar"| PLN["/plan, phone only<br/>savings, net-worth?range=30d,<br/>commitments?from=, /me/finance"]
    BB -->|"Mais"| MOR["/more, phone only<br/>bills?month=, commitments?from=,<br/>transactions?month=, pantry, /me/finance"]
    PLN -.->|"rows"| PLAN
    MOR -.->|"rows"| MAIN
    MOR -.->|"Settings row"| FOOT

    SHELL --> MAIN["Main group"]
    SHELL --> PLAN["Planning group"]
    SHELL --> FOOT["Footer"]

    MAIN --> OV["/ Overview<br/>commitments, history, bills,<br/>transactions, savings, net-worth"]
    MAIN --> TX["/transactions<br/>transactions, PATCH transactions/{id}"]
    MAIN --> BI["/bills<br/>bills, bill-suggestions, bill and payment writes"]
    MAIN --> CB["/card-bills<br/>commitments, /me/finance, transactions,<br/>card-bills, PUT sources/{id}/bill-days"]
    MAIN --> CA["/categories and /categories/:category<br/>transactions, history, bills, PUT budgets/{category}"]
    MAIN --> PA["/pantry<br/>pantry, pantry/items, run-outs, receipts, receipts/photo, lines"]
    MAIN --> CH["/chat?from=screen<br/>POST chat"]
    ASK --> CH
    PA -->|"link, not in the navigation"| PL["/pantry/list<br/>pantry/list, PUT pantry/list/{id}"]
    PLAN --> GO["/goals<br/>savings, goals, reserve, contribution"]
    PLAN --> NW["/net-worth<br/>net-worth, savings, /me/finance"]
    PLAN --> PR["/projection<br/>commitments"]
    PLAN --> SO["/sources<br/>/me/finance, savings, commitments,<br/>connect-token, items, investments, sources/{id}/name"]
    FOOT --> SE["/settings<br/>/me/finance, commitments, income, credentials,<br/>savings, reserve, contribution, DELETE /me/finance, /push/*"]
```

Paths in the diagram are under `/me/finance` unless they start with `/push`. `src/app/screens.tsx` is the one list of screens; the Shell draws the navigation from it. Paths are English and stable, because the deploy smoke test and the reminders open `/bills`.

- **The header.** Every screen starts with `PageHeader`. Its phone back link goes to a fixed parent, not to history: a deep link or a push has no history.
- **The month** is `?month=YYYY-MM`, counted in São Paulo and never on the device. A missing, malformed or future one is this month.
- **Hide values** masks money on every screen. It is a device preference and is never sent to the API. Bedrock's `Amount` and the components built on it follow it; chart axes, tooltips and amounts inside plain text do not, so each screen hides those itself.

## The screens

Each screen is a folder in `src/domains/` with the layers of [ADR 0011](../adr/0011-split-each-domain-into-layer-folders.md): `api.ts`, `hooks/` (TanStack Query), `logic/` (pure functions) and `components/`. The comment on each page component says what it shows and why.

| Route | Folder | What it is for |
|---|---|---|
| `/` | `overview` | The month at a glance: what is left to spend, Bills, result, Goals, Net worth |
| `/transactions` | `transactions` | The month's rows; correct a type or a Spending Category, write a Note |
| `/bills` | `bills` | Bills to pay, their paid marks and the suggested ones |
| `/card-bills` | `card-bills` | One card's bill, its rows, days and history |
| `/categories`, `/categories/:category` | `categories` | Spending by day and by category; the Spending limits |
| `/goals` | `goals` | The Emergency reserve, Goals and Monthly contribution |
| `/net-worth` | `net-worth` | What the User has less what they owe, over time |
| `/projection` | `projection` | The Month-end balance of the next twelve months |
| `/sources` | `sources` | Banks, accounts, cards, manual cards and Investments |
| `/settings` | `settings` | Income, saving, credentials, notifications, deleting finance data |
| `/pantry`, `/pantry/list` | `pantry` | What is at home, and the Shopping list |
| `/chat` | `chat` | Questions about the User's money |
| `/plan`, `/more` | `plan`, `more` | The phone's Planejar and Mais tabs: rows that lead to the other screens |

The figures come from the API: the Leftover, the pace and the balances are never recomputed here ([the month outlook](backend.md#the-month-outlook-and-the-leftover)). The Projection only works out by subtraction the lines the API leaves out (`logic/projectionRow.ts`).

**Pluggy Connect** is a third-party script that runs in Revenue's origin, where the tokens are. It is loaded only when the User taps to connect a bank, from an exact URL pinned by its hash ([ADR 0019](../adr/0019-take-bank-data-from-pluggy-with-per-user-credentials-encrypted-by-the-app.md)). Removing a bank removes its Sources and their data, so the confirmation names every one.

### What the artboards draw and the API lacks

A screen leaves these parts out until a backend ticket adds the data:

- **Bills and categories:** a category the User sets on a Bill, the category of an installment line.
- **Transactions:** leaving one correction out of the categorisation rule, the bank's raw description.
- **Goals:** a Goal's icon, the Leftover's "Aportar" and "Agora não" actions (also a product decision).
- **Sources:** an on-demand sync, an Investment's institution, product and Goal by name.
- **Onboarding:** the count of imported transactions, the product kinds and the import state of each bank.
- **Settings:** the masked Client ID, notification choices per kind. `Settings.dc.html` also says that deleting finance data undoes the bank connections. It does not, so the screen has its own hint.
- **Net worth:** the card bills' change in the month, the date of the first balance.
- **Shopping list:** adding an item by name in one write.
- **The frame:** a notifications bell.

## The Pantry

The Pantry lists what is at home and what ran out ([backend](backend.md#the-pantry)). "Acabou" and its undo show at once and roll back if the API refuses. How long an item lasts is computed by the API ([ADR 0033](../adr/0033-a-pantry-items-duration-is-days-per-amount-over-whole-cycles.md)). "Corrigir" changes the amount of a purchase, never its price.

A receipt can come in three ways:

```mermaid
flowchart TB
    CH["Como quer trazer a nota?"] --> QR["Ler QR da nota: QrScanner,<br/>getUserMedia rear camera, jsqr loaded on demand"]
    CH --> PASTE["Colar a chave: 44 digits or the QR link"]
    CH --> PHOTO["Tirar foto: file input"]
    QR -->|"decoded text"| SEND["POST receipts {code}"]
    QR -->|"camera denied or missing"| PASTE
    PASTE --> SEND
    SEND -->|"201"| MATCH["MatchLine, one unmatched line at a time:<br/>an item, Novo item, or Não é da despensa"]
    MATCH -->|"an item whose kind the line's unit does not fit"| WEIGH["Quanto pesa 1 unidade?<br/>Salvar sends gramsPerUnit, Pular sends none"]
    SEND -->|"200"| DUP["Nota já adicionada"]
    SEND -->|"422 or 502"| SEFAZ["Não deu para ler na SEFAZ: Tire uma foto"]
    SEFAZ --> PHOTO
    PHOTO -->|"downsize to a JPEG under 1.5 MB"| READ["POST receipts/photo, up to 20 s"]
    READ -->|"200 draft"| DRAFT["PhotoDraft: the User corrects store, date, total and lines"]
    READ -->|"429, 502"| CAP["the cap or unreadable message"]
    DRAFT -->|"Salvar nota"| SAVE["POST receipts {draft}"]
    SAVE -->|"201"| MATCH
    SAVE -->|"400 fields"| DRAFT
```

- **Camera frames never leave the device.** The QR code is decoded in the page; only its text is sent, and the API keeps only the access key in it. The camera stops when the scanner closes.
- **Nothing read from a photo is saved until the User confirms the draft.** The photo is made smaller in the browser first, to at most 1.5 MB.
- **Each line match is saved as it is made**, so closing the sheet loses nothing.
- **Ticks on the Shopping list stay on the device.** They never reach the API or change the Pantry, so a second phone does not see them. A new receipt clears them.

## The chat

The page sends the question, the screen it was opened from and the newest turns; the server keeps nothing ([backend](backend.md#the-finance-chat)).

- **The conversation lives in component state only**, never in the query cache or in storage. Leaving the screen ends it.
- **Answers are plain text**: no Markdown, link or image, so nothing in an answer is fetched or run.
- Suggestions never fetch data; they use a Goal's name only when the savings are already in the cache.

## Where state lives

- **Server state** is in TanStack Query ([ADR 0013](../adr/0013-own-server-state-with-tanstack-query-over-one-axios-client.md)), under keys that start with `"finance"`. Screens share a key when they show the same data: `billsKey(month)` feeds the Bills screen and every badge, `savingsKey` feeds Goals, Sources, Settings and the Overview, and everything of the Pantry sits under `["finance","pantry"]`, so one invalidation reads it all again.
- **The URL** holds the month, the chosen card, the range and the Transactions filters that other screens link to.
- **The device** holds `revenue.session`, `revenue.locale`, `revenue.theme`, `revenue.hideValues`, `revenue.onboarding.done` and `revenue.pantry.checked` in `localStorage`, and `revenue.install-dismissed` in `sessionStorage`.

## Design check

The `ui-screenshots` check shoots each changed screen beside its artboard, measures the two, and compares the result with main's ([ADR 0028](../adr/0028-render-design-artboards-in-ci-with-a-stand-in-for-the-canvas-runtime.md), [ADR 0030](../adr/0030-measure-design-pairs-by-element-box-matched-through-bedrocks-data-slot.md), [ADR 0037](../adr/0037-ui-screenshots-fails-on-a-new-or-worse-measured-difference-amends-0030.md)). It runs in GitHub Actions only. The PWA has the same check, and its page explains the choices behind it ([web](web.md#design-check)). What it shoots, what fails it and how to run it are in [development.md](../development.md#revenue-screens).

```mermaid
flowchart LR
  PR["Pull request changes revenue/"] --> SG["spacing-grid.mjs<br/>added off-grid classes and<br/>unwrappable text fail"]
  PR --> MAIN["worktree of main (HEAD^1)<br/>npm ci, build, vite preview on port 4176"]
  PR --> UI["ui-screenshots<br/>revenue-screenshots.mjs"]
  UI -->|"app build on port 4175, fake API, frozen clock"| A["auto-revenue…-app.png<br/>app boxes"]
  UI -->|"artboard through dc-runtime.js<br/>(shootArtboard, height guard)"| D["auto-revenue…-design.png<br/>design boxes"]
  MAIN -->|"second browser context,<br/>same fake API and clock"| B["main's screen"]
  A --> DIFF["measureElements on both pages<br/>diffElements (by element)"]
  B --> DIFF
  DIFF -->|"red outlines"| BA["auto-revenue…-before.png<br/>auto-revenue…-after.png"]
  A --> MS["measureBoxes, compareBoxes and measureFailures<br/>(app and main against the artboard)"]
  D --> MS
  A --> BR["branch screenshots/head-branch"]
  D --> BR
  BA --> BR
  MS --> BR
  MS --> DESC["Description under Mobile and Desktop:<br/>Before / After / Artboard table,<br/>width captions, differences over 4px"]
  BA --> DESC
  BR -->|"design-pairs.sh waits for ui-screenshots and downloads<br/>-app.png and -design.png to .design-pairs/"| REV["Claude Code Review<br/>(REVIEW.md, Screenshot pairs)"]
  REV -->|"one inline finding per visible difference<br/>and per measured difference over 4px"| T["unresolved claude thread<br/>blocks merge-by-risk"]
```

- **The artboards render without the design tool.** `dc-runtime.js` stands in for its runtime, and `artboards.mjs` serves the files from the repository. An artboard that does not render, or renders an element shorter than its own CSS declares, fails the check.
- **The app side is measured only through Bedrock's `data-slot` attributes** ([Bedrock](bedrock.md#public-interface)). Sheets and Dialogs are not shot, so they are not measured.
- **Main's app is driven by the pull request's own script and fakes**, so a difference is the code's. A route main lacks is a new screen, held to the full rule.
- **Every exemption list may only shrink.**
- `ARTBOARDS` in `revenue-screenshots.mjs` pairs each route with its artboards, and `STATES` says how to reach the signed-out screens, which have no URL.
