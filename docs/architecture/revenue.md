# Revenue, the finance app

Related: [ADR 0023](../adr/0023-move-finances-into-a-second-installable-app-named-revenue.md) (why Finances moves into its own app), [ADR 0034](../adr/0034-revenue-offers-sign-up-into-the-shared-pool-amends-0023.md) (Revenue's own sign-up), [ADR 0022](../adr/0022-a-shared-bedrock-design-system-amends-0007-and-0009-for-adopting-apps.md) (Bedrock), [ADR 0019](../adr/0019-take-bank-data-from-pluggy-with-per-user-credentials-encrypted-by-the-app.md) (Pluggy). Design: [`docs/design/revenue/`](../design/revenue/README.md). Rules for changing it: [`revenue/CLAUDE.md`](../../revenue/CLAUDE.md). [ADR 0026](../adr/0026-read-grocery-receipts-from-sefaz-with-an-ai-read-photo-as-a-confirmed-fallback.md) (Pantry receipts). [ADR 0027](../adr/0027-the-finance-chat-sends-a-users-own-finances-to-the-model-through-read-only-tools.md) (the finance chat). [ADR 0028](../adr/0028-render-design-artboards-in-ci-with-a-stand-in-for-the-canvas-runtime.md) (artboards rendered in CI for the [design check](#design-check)). Terms: **User**, **Source**, **Bill**, **Goal**, **Investment**, **Pantry**, **Pantry item**, **Fixed item**, **Ran out**, **Shopping list**, **Receipt** ([GLOSSARY.md](../../GLOSSARY.md)).

## What is built

Revenue is a second installable React app in `revenue/`, built on [Bedrock](bedrock.md). It shows a User their own money: Transactions, Bills, card bills, Spending Categories, Goals, Net worth, the Projection and the connected banks, and keeps their Pantry and Shopping list; and it answers questions about that money in a chat ("Perguntar"). It has sixteen screens behind one frame (two of them, Planejar and Mais, only the phone's tabs reach), plus a first-run Onboarding outside it. Finances lives only here: the Homeowner PWA no longer has it ([web.md](web.md)), and the API's `/me/finance` routes are served to Revenue alone.

- **Its own origin and build.** A Vite app with its own `index.html`, manifest and service worker (`src/sw.ts`, push only; it precaches the app shell). In AWS it has its own private bucket and CloudFront distribution per environment (`module "revenue_web"` in `infra/staging` and `infra/production`, the same `infra/modules/web` as the PWA and the admin app), and the API lists its origin in `CORS_ALLOWED_ORIGINS`. It is the second member of the root npm workspace, after `bedrock`.
- **The same API and sign-in.** It calls the one Go API ([backend.md](backend.md)) with a Cognito ID token, signing up and signing in against the same user pool as the PWA with its own screens (`src/auth/`) over the Cognito module both apps share (`shared/auth/cognito.ts`).
- **The gate.** After sign-in, `Gate` (`src/app/Gate.tsx`) calls `GET /me/finance` and mounts the app only on `200`. A `403` (not on the finance allowlist) shows "no access" with a retry and sign-out, a `401` signs out, and a `503` or network failure offers a retry. The gate only saves an outsider a screen of failing requests: the API's `403` on every `/me/finance` route is the control.
- **Its own notifications.** Settings subscribes the device with `PUT /push/subscription` and `app: "revenue"`, stored in `push_subscriptions.app` ([data model](data-model.md)), so Bill reminders reach Revenue's subscriptions, not the PWA's.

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

## How it is built and deployed

- **A workspace member.** The root `package.json` is an npm workspace of `bedrock`, `revenue` (`@homeowner/revenue`) and `web`, so `npm ci` at the root links `@homeowner/bedrock` into Revenue from source and one `package-lock.json` covers them. Commands run from the root with `-w @homeowner/revenue` (`docs/development.md`). Revenue uses Bedrock's components and tokens ([ADR 0022](../adr/0022-a-shared-bedrock-design-system-amends-0007-and-0009-for-adopting-apps.md)), as the PWA does.
- **Build-time settings** (`src/config.ts`, checked at start and in the build): `VITE_API_URL`, `VITE_COGNITO_REGION`, `VITE_COGNITO_CLIENT_ID` and `VITE_PASSWORD_POLICY`, plus the optional `VITE_ENVIRONMENT` (`staging` or `local` shows a badge naming it; see [CI/CD](infrastructure.md#cicd)). A missing or malformed one fails with its name. Locally they come from `revenue/.env.local`; in AWS from the `outputs` job's Terraform outputs. `npm run dev` serves on port 5175 (`strictPort`, because Compose's `CORS_ALLOWED_ORIGINS` allows only that port).
- **Deploy.** `deploy-revenue.yml`, a reusable workflow that `deploy-staging.yml` and `deploy-production.yml` call after their `outputs` job (only when `revenue/`, `shared/`, `bedrock/`, the root package files or `infra/` changed, or on a manual run), builds Revenue and publishes it to `module "revenue_web"`'s bucket, invalidates the distribution and smoke tests it ([infrastructure](infrastructure.md)).
- **Checks.** `revenue-check`, which runs its job on pull requests changing `revenue/`, `shared/`, `bedrock/`, `.oxlintrc.json` or the root package files and is skipped otherwise (see Tests and checks below).

## Sign-in and the gate

Revenue has its own sign-up ([ADR 0034](../adr/0034-revenue-offers-sign-up-into-the-shared-pool-amends-0023.md), which amends 0023): a person can make their account here or in the Homeowner PWA, into the same pool. An account is not access: the API's finance allowlist still decides who gets in, so a new account off the list signs in and lands on "no access".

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

- **Cognito** (`src/auth/cognito.ts`) is only wiring: it calls `createCognito` from `shared/auth/cognito.ts` with this build's `VITE_COGNITO_REGION` and `VITE_COGNITO_CLIENT_ID` and re-exports the calls. The PWA wires the same module (`web/src/domains/auth/api/cognito.ts`); admin keeps its own sign-in-only copy ([admin.md](admin.md)). The module calls Cognito with `fetch` and the public `X-Amz-Target` API, no SDK: `SignUp`, `ConfirmSignUp` and `ResendConfirmationCode`; `InitiateAuth` for sign-in (`USER_PASSWORD_AUTH`) and refresh (`REFRESH_TOKEN_AUTH`); and `ForgotPassword` then `ConfirmForgotPassword`. Cognito's own messages are never shown: each failure maps to a `CognitoFailure` kind (`already-registered`, `not-confirmed`, `wrong-code` and the rest) the screen words.
- **The signed-out screens are component state, not routes.** `App.tsx` holds which one shows (`sign-in`, `sign-up`, `confirm`, `done` or `forgot`) and the email carried between them; signed out, every path shows them. `shortcut:` the phone's Back button leaves the app instead of stepping back; routes come only if that matters.
  - **Sign-in** (`SignIn.tsx`): email, password with a show toggle, "Esqueci a senha" and "Criar conta". When Cognito answers `not-confirmed` (an account whose code was never entered), sign-in asks Cognito to resend the code, because a refused sign-in sends none, and opens Confirm; Back from there returns to sign-in with the email.
  - **Sign-up** (`SignUp.tsx`): email, a password and its confirmation (`PasswordFields.tsx`, one toggle for both), with the pool's rules as a checklist (`PasswordRules.tsx`, over `evaluate` from `shared/auth/passwordPolicy.ts` and `VITE_PASSWORD_POLICY`). A password that misses a rule is refused before the request; Cognito stays the authority.
  - **Confirm** (`Confirm.tsx`): the emailed code as six boxes over one real input (`CodeField.tsx`), and "Mandar outro código" always on offer. One request at a time. Back returns to the screen it came from.
  - **Account created** (`SignUpDone.tsx`): a celebrating step whose list ends "Falta só o administrador liberar o acesso", then sign-in with the email filled in. Revenue does not sign the person in by itself.
  - **Forgot password** (`ForgotPassword.tsx`): email, then the code and a new password with the same `PasswordFields` and checklist, then done. It never says whether an email has an account.
- **The entry frame.** Every signed-out screen and no-access is drawn on `EntryPage.tsx`: Bedrock's `EntryLayout` ([bedrock.md](bedrock.md#the-entry-layout)) with Revenue's illustration (`EntryIllustration.tsx`: the app's name and a stack of coins with a sprout, theme tokens only, and an optional `pin` icon naming the step, such as the mail on Confirm and the lock on no-access), and an optional Back. Sign-in and sign-up add `EntrySettings.tsx` to the footer: `Preferences` (language and theme) folded under a closed "Configurações" (a native `<details>`), so it stays out of the form's way. The other entry screens have none. Revenue uses the entry tokens' defaults, the brand colours. Each step passes its own `stepKey`, so focus moves to the new heading.
- **No access** (in `Gate.tsx`): "Seu acesso ainda não foi liberado", with the signed-in email read from the ID token's `email` claim (`tokenEmail.ts`; display only, never a decision) beside its initials, "Já liberaram, tentar de novo" (reads `GET /me/finance` again) and sign out. It has no link to the Homeowner PWA, on purpose. The Gate's error state (`503` or network) stays on `src/shared/CenteredCard.tsx`.
- **The session** (`shared/auth/session.ts`, shared with admin, keyed by `src/api/client.ts`) is the ID token, the refresh token and the expiry in this origin's `localStorage` under `revenue.session`, so Revenue and the PWA never share a session even for the same User. `AuthProvider` clears the query cache when the session ends.
- **The API client** (`shared/auth/client.ts`, wired in `src/api/client.ts`, one Axios instance, [ADR 0013](../adr/0013-own-server-state-with-tanstack-query-over-one-axios-client.md)) adds the bearer token, refreshes it a minute before expiry, and on a `401` refreshes and retries once; a refused refresh clears the session, which shows sign-in.
- **The gate** is described above. On `200` it also sends a first-time User to Onboarding (below).

## Onboarding

`/onboarding` (`src/domains/onboarding/`) is a four-step first run in its own frame, outside the Shell and the navigation: Pluggy credentials (`PUT credentials`), connect banks (`POST connect-token`, Pluggy Connect, `POST items`; each bank a row with its `BankLogo`, its product count and an "Importando", "Conectado" or "Reconectar" badge), Monthly income and the monthly saving (`PUT income`, then `PUT contribution` with the saved share or the default 50%, `DEFAULT_SHARE` in `goals/logic/savings.ts`; the saving starts with the saved one, if any; leaving it empty writes nothing, and emptying a saved one clears it, as Settings does), done ("Você pode gastar em {mês}", the Overview hero's figure read through the Overview's own `commitments` query; without a Monthly income a line pointing to Settings, and a failed read shows nothing rather than R$ 0). Each step says why it asks and can be skipped; the same actions live on Sources and Settings. The Gate sends a User there only when they open `/`, `GET /me/finance` reports no Sources, the Monthly income read answers none, and this device has not finished it (`revenue.onboarding.done` in `localStorage`, also kept in memory when storage is refused). A failed income read shows the app instead. `shortcut:` the done flag is per device, so a User who skipped on another device sees it once here.

## Language and theme

- **Language** (`src/shared/i18n/`): two typed catalogs, `pt-BR` and `en`, with pt-BR the default. The stored choice (`revenue.locale`) wins; otherwise English only when the browser's first language is English, else pt-BR. Chosen in Settings (`src/shared/Preferences.tsx`, also folded under "Configurações" on sign-in and sign-up, and on the Gate's error card).
- **Theme** (`src/shared/theme/`): System, Light or Dark, stored as `revenue.theme` (System removes the key). An inline script in `index.html` sets `<html data-theme>` before first paint from the same key, the system appearance, else dark, Bedrock's default; Bedrock swaps its tokens on that attribute.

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

- **Manifest and service worker** (`vite.config.ts`, `vite-plugin-pwa` with `injectManifest`; `src/sw.ts`). The manifest names the app "Revenue" (or "Revenue Staging", with the icons from `staging-icons/`, in the staging build; see [CI/CD](infrastructure.md#cicd)), standalone, with its own icons in `public/`. The worker precaches the built app shell only and serves `index.html` for navigations, so deep links and an offline start work. It has no runtime caching and no fetch handler: API calls (they carry the token) and Cognito calls are never cached. `autoUpdate`, `skipWaiting` and `clients.claim()` move an open page to a new version. `tsconfig.sw.json` type-checks the worker without the DOM.
- **Install.** `InstallBanner` (`src/app/`) offers Chromium's install prompt, or on iPhone and iPad the Share-menu steps; dismissing hides it for the session (`revenue.install-dismissed` in `sessionStorage`).
- **Opting in.** The Notifications card in Settings is off until the User turns it on; only then is the permission asked (`enableReminders` in `src/domains/settings/logic/reminders.ts`). It subscribes with the API's VAPID key (a subscription made with another key is replaced) and saves it with `app: "revenue"`. On iOS in a browser tab it shows the install steps first, because Safari allows push only from the Home Screen app. Turning it off unsubscribes in the browser and calls `DELETE /push/subscription`. On every launch the Shell renews an existing subscription and never prompts or re-subscribes a device that turned notifications off. A Bill reminder reaches a User only when they have a Revenue subscription.
- **Bill reminders.** The finance job sends `bill_due_today`, `bill_due_soon` and `bill_overdue` ([backend](backend.md)) with `url` `/bills`. The worker (`src/sw/payload.ts`) words the three kinds in the device language (English when the device prefers it, else pt-BR; the in-app choice is not readable in a worker), never naming a Bill or an amount. Anything else, including an empty or broken payload, shows a generic "Revenue" notification, because iOS revokes a subscription whose pushes show nothing. A tap focuses an open window and navigates it to the same-origin `url`, or opens one.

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

Every path in the diagram is under `/me/finance` unless it starts with `/push`. `src/app/screens.tsx` is the one list of screens: `NAV_GROUPS` (Main: Overview, Transactions, Bills to pay, Card bills, Spending Categories, Pantry, Perguntar; Planning: Goals, Net worth, Projection, Sources), `NAV_FOOTER` (Settings), so the Sidebar has twelve items; `TABS` (the phone's four tabs: Overview, Transactions, `PLAN` and `MORE`), `PLAN_ROWS` (Goals, Net worth, Projection, Sources: the rows of the `/plan` screen), `MORE_ROWS` (two cards, Bills to pay, Card bills, Spending Categories and Pantry, then Settings: the rows of `/more`; the chat is in neither, so on a phone the floating button is the way into it) and `ROUTES`, which also holds the four routes outside the Sidebar: `/categories/:category`, `/pantry/list` (reached from the Pantry's "Lista de compras" link), `/plan` and `/more`. The two tab screens get their rows as props, so no page imports `screens.tsx`. Paths are English and stable (`/bills` is used by the deploy smoke test and the reminder payload); labels come from the i18n catalogs.

- **Shell** (`src/app/Shell.tsx`). From 1024px wide (`DESKTOP`, a copy of Bedrock's `--bp-desktop`) a sticky Bedrock `Sidebar` with `SidebarBrand`, the two groups and Settings at the foot, each item with the icon its artboard draws (`Screen.icon` in `screens.tsx`; the Planejar and Mais rows use the same icons). Contas a pagar carries a count badge: the Bills of this São Paulo month still to pay, read with `billsKey(thisMonth)`, the same query as the Bills screen, so marking one paid moves the badge at once; no badge while loading or after a failure, never "0". Above the footer, the note "Atualizado há 2 min", after a refresh icon, comes from `lastSyncedAt` of `GET /me/finance` through `timeAgo` (`src/shared/timeAgo.ts`, `Intl.RelativeTimeFormat`), or "importing" while the first import runs; a one-minute clock keeps it fresh. Below 1024px a sticky `BottomBar` with four tabs, Início, Lançamentos, Planejar and Mais (the Sidebar keeps "Visão geral" for the first; a tab whose artboard draws another icon than the Sidebar's sets `Screen.tabIcon`, so Lançamentos keeps its receipt); it is hidden on `/chat`, whose input sits at the foot instead. Planejar and Mais are routes (`/plan`, `/more`), not sheets, and their tab stays current on the screens their rows open and those screens' drill-downs (a Spending Category, the Shopping list). On a phone the Bills badge (the same `billsKey(thisMonth)` count) sits on the Mais tab and on the Contas a pagar row of the Mais screen; the Sidebar keeps it on Contas a pagar. The "Atualizado há" note also sits at the foot of Mais. On every screen but `/chat`, and on a phone also not on `/pantry/list` (its dock sits where the button would), the Shell draws the floating "Perguntar" button (a Bedrock `Button` linking to `/chat?from=<screen key>`), fixed 16px above the BottomBar on a phone and 32px from the corner on desktop, and gives `<main>` the bottom padding it needs (`ASK_ROOM`), so no screen reserves room for it itself. The Sidebar's Perguntar item carries the same `from`. The Shell also refreshes the device's push subscription on launch.
- **PageHeader** (`src/shared/PageHeader.tsx`). Every screen starts with it: `title` (the `<h1>`) and `subtitle`, then, in this order, `month` (shows `MonthSelect`), `tools` (secondary actions), `action` (the primary action: `{label, icon, onClick, loading?}`) and `hideValues` (shows `HideValuesToggle`, last). `back` (`{to, label}`) puts a 48px round back link before the title below 1024px only, in Bedrock's `back` slot. It goes to a fixed parent route, not history back, because a deep link or a push has no history to return to: the chat to the screen it was opened from (`?from=`), Settings to Mais, the Shopping list to the Pantry. From 1024px it is one row, the tools wrapping to their own row when they do not fit. Below 1024px it is two rows: the title, its subtitle truncated to one line, with the icon buttons at its end (the action a round brand icon button whose label only screen readers read), then the month at full width and 48px tall. Only CSS moves the controls; there is one instance of each.
- **Bank logos** (`src/shared/BankLogo.tsx`). A bank's monogram on its brand colour, found by the first word of a name that is a known bank (accents and case ignored), else the name's initial (`?` when blank) on a neutral tile. Decorative, since the row's title names the bank. `shortcut:` the map holds only the banks the artboards draw, in brand hex rather than tokens; a bank is added when a User's bank shows the fallback. Sources, Onboarding and the Overview's card bills use it; a component that holds only a `sourceId` (the Overview's card bills) reads `bankName` from the `["finance","sources"]` query, which the Shell keeps warm, and falls back to the card's name.
- **The month** (`src/shared/month/`). `useMonthParam()` reads `?month=YYYY-MM`; a missing, malformed or future value is this month, counted in São Paulo (`saoPauloDay`), never on the device. Choosing this month leaves the URL bare, and other params (`?card=`) survive a change. `MonthSelect` is the header's dropdown, with a calendar icon, of this month and the 11 before (an older month already in the URL is added). Screens with a month: Overview, Transactions, Bills, Card bills, Spending Categories. Goals, Net worth, Projection, Sources, Settings, Planejar, Mais, the Pantry, the Shopping list and the chat have none.
- **The Overview hero** (`src/domains/overview/components/HeroCard.tsx`, `logic/hero.ts`). In the current month its amount is the Leftover plus the planned spending ("Você ainda pode gastar"), with the Daily allowance, the Pace and the month's spending; below them, when the month has a Month-end balance, a "Fim do mês na conta" row shows `endBalanceCents` (in the danger colour when negative) and links to `/projection`. Without a Monthly income the hero is an invitation to set one; a past month shows what was spent.
- **The Projection** (`src/domains/projection/`) shows the Month-end balance of each of the twelve months: what the checking Sources will hold when the month ends ([backend.md](backend.md#the-month-outlook-and-the-leftover)). `logic/projectionRow.ts` turns each API month into a `ProjectionRow`, and also works out what the API does not send: the pace chain's start (the previous month's pace end), what the month still pays (`start + income not yet received − end`) and the current month's carried in (`end − Leftover − card bills due later`). The chart (`ProjectionChart`, bars, no amounts on an axis) shows one chain at a time, chosen with a "Pelo plano" / "No ritmo atual" `SegmentedControl`, each with its source line under the title (by plan: each category's limit, else its Usual spending; at pace: the Usual spending of the last 3 months). `MonthDetail` writes the chosen month's chain as a `DescriptionList`: "Saldo no início", the income ("+ Renda", marked "esperada", or "Renda recebida, já no saldo", marked "recebida", without a sign since it is inside the start), "− A pagar no mês" and "Saldo no fim do mês", the big figure, with a "Falta" badge when negative. At the current pace, when a category's pace runs over its plan, another list says why that Leftover differs from the plan's (`paceGaps` in `logic/shortfall.ts`): the plan Leftover, one "− {category} acima do plano" line per category over its plan, "+ Abaixo do plano em outras categorias" for what the categories under their plan give back, and the pace Leftover as the total, so the lines add up. In the current month a further list, "Da sobra ao saldo", bridges the Leftover of the shown chain to that balance: the Leftover, "+ Faturas que vencem depois", "Trazido de meses anteriores" (signed) and the end. A month whose shown balance ends below zero ends the card with a warning `Banner` (`shortfall` in `logic/shortfall.ts`): how much is missing, the Bills this month has that the month before did not (they explain the drop), and what could cover it, the previous month's Leftover when it is large enough, lowering the saving when the month sets some aside, both, or neither. Then the twelve months under a "Próximos meses" `h2` on both widths: `MonthsTable` from 1024px, six columns (month, "Saldo no início", "Renda" marked expected or received, "A pagar", "Fim pelo plano", "Fim no ritmo"); `MonthsList` below. `FarLimits` lists the Spending limits far from their Usual spending, from the response's `limits`, largest gap first: a gap of at least 25% of the larger figure and at least R$ 100 (`logic/farLimits.ts`), the card left out when none is. `PlansInProgress` ("Parcelas em andamento") then lists the Installment plans still running as `ListRow`s with a neutral `CategoryIcon` (an installment line has no category), each with its next and last installment (`logic/plansInProgress.ts`), the card left out when there are none. The chart and the detail are hidden without a Monthly income, which shows an "Informar renda mensal" link to Settings instead; a month without a balance shows dashes. The chosen month and the series are local state, because `useMonthParam` refuses future months.
- **Spending Categories** (`src/domains/categories/`) draws the month day by day: Bedrock's `BarChart` (`DailyChart`) of each day's spending from `transactions?month=` (`logic/daily.ts`, the API's rule: every Expense, refunds offsetting their day, so the days add up to the total), its 7-day trailing average and, with a Spending limit, the limits' daily pace. The chart's axes and tooltip print amounts, so while values are hidden only its table is shown. Each category row's change against last month is a `ChangeBadge`: a rise is a warning, no change neutral, and a decrease positive on a phone and neutral in the desktop rows (`praise`), as each artboard draws it. A limit's bar (`LimitBar`) takes Bedrock's default tones: brand, a warning from 85%, danger only past the limit. Under the categories, "Contas fixas, fora deste gráfico" (`FixedBillsCard`) lists the month's Bills by name and links to Bills to pay (a full-width ghost button on a phone, a link on desktop), and "Sem categoria" (`UncategorisedCard`, hidden when there are none) shows the first uncategorised Expenses with a count badge and a "Categorizar" button to Transactions. The donut is gone from this screen; `SpendingDonut` stays in the folder because the Overview's spending card draws it from 1024px (a phone draws `SpendingShare` instead: a Bedrock `ShareBar` of the top three categories plus the rest, and three category rows).
- **Hide values** (`src/shared/HideValues.tsx`). One toggle in the header masks money on every screen. It is a device preference in `localStorage` under `revenue.hideValues`, kept across sign-out and never sent to the API. Bedrock's `Amount`, `StatCard` and `ListRow` follow it through `useHiddenProps()`, and so does a `DescriptionList` whose values are `Amount`s; chart axes and tooltips (`BarChart`'s included), `DonutChart`'s centre total and amounts inside plain strings (the Planejar and Mais captions among them) do not, so each screen hides those itself. Input fields being edited (Settings) stay visible.
- **The grid.** A screen body is `BODY_GRID` (`src/shared/grid.ts`; 16px gap on the phone, 24px on desktop) with cells `desktop:col-span-{3,4,5,6,7,8,12}`, one column below 1024px. The convention lives in `revenue/CLAUDE.md`; `docs/design/revenue/revenue.css` is not imported.
- **Side panels** are Bedrock's `Sheet`: a side panel from the tablet breakpoint, a bottom sheet on phones.

## The screens

Each screen is a domain folder under `src/domains/<name>/` with the layers of [ADR 0011](../adr/0011-split-each-domain-into-layer-folders.md): `api.ts` (Axios calls through `src/api/client.ts`), `hooks/` (TanStack Query), `logic/` (pure functions, unit-tested) and `components/`.

| Route | Domain folder | Reads | Writes | Sheets |
|---|---|---|---|---|
| `/` Overview | `overview` | `commitments?from=` (the month), `history?to=&months=2` (result and change against last month), `bills?month=` (each Bill carries `spendingCategory`, the category of the Transaction that paid it, or `null`), `transactions?month=` (spending split), `savings` (Goals card), `net-worth?range=30d` (net worth and its month change), `/me/finance` (the card bills' bank names) | none | The bills panel (`BillsAlert`): a side panel with status badges on desktop; on a phone a bottom sheet whose rows end with their amount, a paid Bill marked by a check on its category tile and "paga"; the alert's trigger stacks the tiles of the distinct categories of the unpaid Bills, at most three (`billsAlert`), and keeps a neutral receipt tile when all are paid |
| `/transactions` | `transactions` | `transactions?month=`, and the next two months when `?from=` or `?to=` is set (a card bill's rows can count there) | `PATCH transactions/{id}` | `EditSheet` (detail, no Save: Type and Category are `Select`s that save on change, optimistically, with a "Desfazer" Toast; the "Nota" row's pencil edits the Note in place), the filters sheet (`Toolbar`) |
| `/bills` Bills to pay | `bills` | `bills?month=` for the month and the next, `bill-suggestions` | `POST`/`PUT`/`DELETE bills`, `PUT`/`DELETE bills/{id}/payments/{month}`, `POST bill-suggestions/dismissals` (one per suggestion; on a phone "Ignorar sugestões" sends one for each shown) | `BillFormSheet` (from 1024px opened from a row's menu, which also holds Delete; on a phone a row tap opens it and it holds "Apagar conta") |
| `/card-bills` Card bills | `card-bills` | `commitments?from=` (the month's card lines, leaving out the `manual` ones: a manual card has no Source, rows or closed bills), `/me/finance` (card Sources, limit), `transactions?month=` (the bill's rows), `card-bills?source=` (closed bills and average) | `PUT sources/{id}/bill-days` | none (on a phone the first five rows, then "Ver os N em Lançamentos" linking to `/transactions?month=&source=` with the bill's `from` and `to`) |
| `/categories`, `/categories/:category` | `categories` | `transactions?month=`, `history?to=&months=2` on the list, 6 on one category, `bills?month=` (fixed Bills) | `PUT budgets/{category}` | `LimitsSheet` (every limit, on the list), the one-category limit sheet (`LimitForm`) |
| `/goals` | `goals` | `savings` | Goals (`POST`, `PUT`, `DELETE`, `PUT goals/order`), `PUT reserve`, `PUT contribution` | Goal and setting forms (`SettingSheet`); the reserve's target opens from its card's ⋯ menu |
| `/net-worth` | `net-worth` | `net-worth?range=` (`30d`, `90d`, `1y`), `savings` and `/me/finance` for the row names | none | none |
| `/projection` | `projection` | `commitments?from=` (this month and the ones after) | none | none |
| `/sources` | `sources` | `/me/finance` (Sources, balances, limits, `items[]` with Ok or Reconectar, each Source with its `itemId`), `savings` (Investments), `commitments?from=` (card totals, manual cards included), `manual-cards` (key `["finance","manual-cards"]`) | `POST connect-token` and `POST items` (Pluggy Connect), `POST items/{id}/connect-token` (Reconectar: the same widget opened with `updateItem`, then `POST items`), `DELETE items/{id}` (Remover, behind a confirmation that names every Source of the bank; it invalidates every `finance` query), `PUT sources/{id}/name`, Investments (`POST`, `PUT`, `DELETE`, `PUT investments/{id}/serves`, `POST investments/{id}/use-bank-value`), manual cards (`POST`, `PUT`, `DELETE manual-cards/{id}`; a write also invalidates `commitments`, `savings` and `transactions`, and `sources` when the Pix recipient changed, because the API restarts the import) | Rename (an account row opens it; connected cards have no rename button), the Investment form (a phone row, or the desktop pencil beside it; for a bank Investment it picks reserve or Goals through `PUT investments/{id}/serves` and refuses to save without a pick) and the manual card form (the manual card sheet types the bill of this month and the 11 after it; an empty month repeats the one before) |
| `/settings` | `settings` | `/me/finance` (credentials saved), `commitments` (Monthly income), `savings` (reserve and contribution) | `PUT income`, `PUT`/`DELETE credentials`, `PUT reserve`, `PUT contribution`, `DELETE /me/finance`, `/push/*` | `CredentialsCard`: saved credentials are one row, whose "Trocar" (desktop) or ⋯ button (phone) opens a Sheet that saves new ones and holds "Remover", its error shown inside it |
| `/pantry` Pantry | `pantry` | `pantry` (items with state, unit kind, last price and duration), `pantry/items/{id}` (the item sheet: duration, last price, purchases with their amounts) | `POST pantry/items`, `PATCH`/`DELETE pantry/items/{id}` (`unitKind` from "Medir por"), `POST pantry/items/{id}/run-outs` ("Acabou", optimistic, with "Desfazer" calling `DELETE .../run-outs/latest`; "Foi outro dia" sends `{on}` and waits), `PATCH pantry/items/{id}/run-outs/latest` ("Alterar"), `POST pantry/receipts`, `POST pantry/receipts/photo`, `PUT pantry/receipts/{id}/lines/{n}` (with `gramsPerUnit` from the weight step), `PUT pantry/receipts/{id}/lines/{n}/amount` ("Corrigir") | `ItemDetailSheet` (opened by a row's name: the "Sempre comprar" badge, the duration and last price, the Recharts price line, the purchases with "Corrigir", "Acabou" with "Foi outro dia" for an item in stock or the run-out's day with "Alterar", "Medir por", "Renomear" and "Excluir"), `RanOutDateForm` (the run-out's day), `PurchaseRows` with `AmountForm` (the corrected amount), `ItemSheet` ("Renomear": name, brand, "Sempre comprar"), `AddReceiptSheet` ("Adicionar nota", below) |
| `/plan` Planejar (phone tab) | `plan` | `savings` (Goals progress), `net-worth?range=30d`, `commitments?from=` (the first short month), `/me/finance` (a bank to reconnect); each under its screen's query key, so a row costs no request of its own | none | none |
| `/more` Mais (phone tab) | `more` | `bills?month=` (`billsKey`), `commitments?from=` (open card bills), `transactions?month=` (uncategorised count), `pantry` (ran-out count), `/me/finance` (the "Atualizado há" note) | none | none |
| `/chat` Perguntar | `chat` | none (it reads the cached `savingsKey` for a Goal name, never fetches) | `POST chat` | none |
| `/pantry/list` Shopping list | `pantry` | `pantry/list` (rows, expected total, what is left of the groceries limit) | `PUT pantry/list/{id}` (a quantity in the row's unit, or removed after a confirm) | `QuantitySheet` (phone only, opened by a row's name and quantity: the stepper, the line total and removing the line) |

Built differently from the artboards, as of the design check ([below](#design-check)), which raises each of these until it is fixed in code or the artboard changes by a design ticket first:

- **Blocked on the API**, so the screen leaves the part out: no notifications bell and no "Atualizar agora" (the API has no on-demand sync). The data each such part needs is in the list below.
- **Range limits.** The Card bills average counts closed bills only, and its chart draws them plus the selected month's bill as the highlighted last bar while that bill is still open (the API sends closed bills only). Net worth offers no 7-day or "all" range. Spending Categories has no 7, 30, 90-day or 1-year toggle: the API serves one month of transactions, so the chart shows the chosen month.
- **Words the artboard gets wrong.** Settings keeps its own hint on the delete card: `Settings.dc.html` says the bank connections are undone, which `DELETE /me/finance` does not do.
- **Choices the artboards leave open.** A limit bar turns danger only past the limit, where the artboard turns it at exactly 100%. The Goals row on Planejar shows a percentage the artboard does not define: total saved over total target of all Goals, the reserve left out. The Goals contribution card keeps its "Alterar aporte" button, pending a product decision. Settings shows "Sair" on desktop too, which only `MobileSettings` draws. Sources keeps the manual cards and "Adicionar cartão à mão" on desktop, which only `MobileSources` draws, and shows an edited Investment's bank value as a badge at every width, where the phone artboard draws it as end-column text. The Pantry item's "Renomear" opens the whole item form (name, brand, "Sempre comprar"), the artboard drawing no other place for those.

### Data the artboards draw and the API lacks

Each line is a field or write the API does not have yet, and the screens that leave out what it would draw. A part listed here comes back when a backend ticket adds the data.

| Missing from the API | Screens it affects |
|---|---|
| A User-set Bill category (a Bill's category is only read through the Transaction that paid it, `other` when none did) | Spending Categories: the fixed-bills card lists Bills by name rather than grouping them by category. |
| An installment line's category | Projection: the "Parcelas em andamento" rows draw a neutral icon. |
| A Goal's icon | Overview: the Goals card (only the reserve gets its shield). Goals: the list. |
| The Leftover's "Aportar" and "Agora não" actions | Goals: the leftover card is unchanged (a product decision is pending as well). |
| Opting a category change out of the categorisation rule (the "Usar nas próximas compras" switch), and the bank's raw description | Transactions: the detail panel. |
| The masked Client ID, and notification preferences per kind | Settings: the credentials row and the notifications card's rows. |
| The count of imported transactions, the product kinds of each bank, and an import state per bank | Onboarding: step 4 says what the import does instead of the count; step 2's meta line shows the product count rather than "Conta, cartão e investimentos", and every healthy bank says "Importando" while any bank imports. |
| An Investment's institution and product, the Goal it serves by name, and an on-demand sync | Sources: no bank logo or product meta on an Investment row, no Goal name as its meta, no "Atualizar agora". |
| Adding a Pantry item by name as one write (an item created already ran out) | Shopping list: no add-by-name field. |
| The card bills' change in the month | Net worth: no card-bill delta; the "Como o número é feito" note explains the gap instead. |
| The date of the first balance, when the series starts before the range | Net worth: the "history starts on" note shows only when the series starts inside the range. |

## The Pantry

The Pantry (`src/domains/pantry/`, [backend](backend.md#the-pantry)) lists the User's items in two groups, "Acabaram" and "Na despensa". A row is bare: the item's name (a button that opens the item sheet), its meta line and, for an item in stock, "Acabou"; renaming, deleting and "Sempre comprar" live in the item sheet, and focus returns to the row's name when a sheet or dialog closes. On a phone "Novo item" comes last. One tap on "Acabou" moves an item at once (an optimistic write to the `["finance","pantry"]` cache, rolled back on failure) and offers "Desfazer" in a toast. A row's meta line shows, for an item in stock, the days its duration gives ("dura ~12 dias"). The item sheet shows:

- **The duration** ("Duração"): the amount of the latest purchase that has one and the days it lasts ("500 g duram ~12 dias", the verb agreeing with the amount as shown), or "Marque \"Acabou\" uma vez para calcular." until a cycle counts ([ADR 0033](../adr/0033-a-pantry-items-duration-is-days-per-amount-over-whole-cycles.md)). Beside it the last price, then a price chart once there are two purchases; the forecast is a placeholder ("em breve").
- **The purchases** (`PurchaseRows`), newest first: store and date, the amount in the item's kind ("500 g", "1,5 kg", "2 un") or "Sem peso" while it is missing, the line total, and "Corrigir", which opens `AmountForm` (inline from 1024px, a Sheet below) and corrects the amount only, never the price. A saved correction invalidates the whole `["finance","pantry"]` prefix, so the duration, the row and the Shopping list move with it.
- **The run-out's day.** Beside "Acabou", "Foi outro dia" opens `RanOutDateForm` to pick another day; for an item that ran out, "Acabou em {dia}" with "Alterar" moves the current run-out. Both show only when such a day exists. The form offers the days after the latest purchase up to today in São Paulo (`ranOutBounds`), checks the day before sending, waits for the answer (not optimistic) and shows the API's `on` code inside itself.
- **"Medir por"**, once the item has a purchase and a kind: a `SegmentedControl` of "Peso" and "Unidade" that sends `PATCH {unitKind}`, with the hint that purchases in the other unit lose their weight.

**Adding a receipt** ("Adicionar nota", `AddReceiptSheet` and `useAddReceipt`) offers three ways in, all ending at `POST /me/finance/pantry/receipts`:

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

- **The QR code** is read in the page: `QrScanner` opens the rear camera (`facingMode: "environment"`), draws frames at most 640 pixels wide to a canvas and decodes them with `jsqr`, a dependency imported only when the scanner opens. No frame leaves the device; only the decoded text is sent, and the API keeps only the key in it. Every camera track stops when the scanner closes.
- **The photo** is downsized in the browser (`logic/downsize.ts`: long side 2400 then 1600 pixels, JPEG quality 0.85 to 0.55) until it is under 1.5 MB, and sent as the raw body. Closing the sheet on a draft asks first, because the read cost a model call. The draft is validated in the browser as well (`logic/photoDraft.ts`), and again by the API.
- **Line matching** writes each answer at once (`PUT .../lines/{n}`), so closing the sheet loses nothing; lines the User answered on an earlier receipt arrive already matched. Picking an item whose unit kind the line's unit does not fit (`needsWeight`: a `KG` line on a count item, or any other unit on a weight item) first asks the weight of one unit in grams (1 to 100,000), saved for the product; "Pular" matches without it and the purchase shows "Sem peso".

**The Shopping list** (`/pantry/list`, `ShoppingListPage`) shows the list rows, each quantity in its item's unit (`quantityLabel`: "450 g" or "1,5 kg" for a `KG` row, "2 un" for a `UN` row) with its price per kg or each, or "sem preço ainda" for an unpriced row; on desktop a quantity stepper and a remove button sit in the row, and on a phone the row's name and quantity open `QuantitySheet`, which holds both (saved to the API either way). The stepper moves a weight by 100 g and a count by one unit (`stepFor`); the phone header has a back link to the Pantry, the expected total, and what is left of the month's groceries Spending limit with a bar, or a "Definir" link to set one. Ticking a row off in the store is device-only: the ticked item ids live in `localStorage` under `revenue.pantry.checked` (`logic/checked.ts`), are pruned when their item leaves the list, and are cleared when a new receipt is saved on this device. They never reach the API and never change the Pantry or the expected total, so a second device, or a partner shopping on their own phone, does not see them.

## The chat

"Perguntar" (`src/domains/chat/`, [backend](backend.md#the-finance-chat)) answers a question about the User's own money. It opens at `/chat?from=<screen key>`, from the floating button or the Sidebar item, so the API knows which screen the question came from.

- **Screen keys** (`logic/screenKeys.ts`). `screenKeyOf(pathname)` maps `/` to `overview` and the first path segment to one of the other keys the API accepts (`transactions`, `bills`, `card_bills`, `categories`, `goals`, `net_worth`, `projection`, `sources`, `settings`), anything else (the Pantry included) to `other`; `parseFrom` turns a missing or unknown `from` into `other`, and the back link on a phone returns to that screen.
- **Suggestions** (`logic/suggestions.ts`). Before the first question the page offers two or three questions for the screen key, as i18n keys. On Goals the first names the first Goal when the savings are already in the query cache; the chat never fetches them.
- **The conversation lives in component state**, never in the query cache: `useAsk` is a TanStack mutation with `gcTime: 0`, and the turns are `useState` in `ChatPage`, keyed by `from`, so leaving the route or opening the chat from another screen starts again. Each question sends the newest turns, at most 11 before it, dropping the oldest question and answer together so the first is a question (`requestMessages`), because the API takes at most 12 and the server keeps nothing.
- **Answers are plain text.** Each turn is a `<p>` with `whitespace-pre-wrap`: no Markdown, no link and no image, so nothing in an answer is fetched or run.
- **Limits and failures.** A question is at most 500 code points, counted as the server counts them; the counter shows from 450. After an answer the page shows the questions left today. A `429 chat_daily_limit` shows the limit notice and drops the unanswered question; any other failure (`ask` never throws) shows a retry banner, and a retried or replaced question keeps the turns alternating.

## Where state lives

- **Server state** is TanStack Query ([ADR 0013](../adr/0013-own-server-state-with-tanstack-query-over-one-axios-client.md)). Keys start with `"finance"`. Two are shared on purpose:
  - `billsKey(month)`, `["finance","bills",month,"rows"]` (`domains/bills/hooks/useBills.ts`): the Bills screen, the Sidebar and Mais badges, the Mais row, the Overview and the Spending Categories' fixed Bills read the same cache, so a payment shows everywhere at once.
  - `savingsKey`, `["finance","savings"]` (`domains/goals/hooks/useSavings.ts`): Goals, Sources (Investments), Settings (reserve and contribution), the Overview's Goals card, Planejar's Goals row and the Net worth row names. A write on any of them updates the others.
  - The Pantry: `["finance","pantry"]` (the items; the receipt sheet's item picker reads it too), `["finance","pantry","item",id]` (the item sheet) and `["finance","pantry","list"]` (the Shopping list). A saved receipt invalidates the whole `["finance","pantry"]` prefix, the list included.
  - `GET /me/finance` is read under four keys, each for its own part: `["finance","me"]` (the Gate), `["finance","sources"]` (Sidebar and Mais note, Planejar's Sources row, Sources, Net worth names, the Overview card bills' bank names, Onboarding's banks; polled every 5 seconds while importing), `["finance","status","card-sources"]` (Card bills) and `["finance","status","credentials"]` (Settings).
- **The chat's conversation** is component state only (above): not in the query cache, not in storage.
- **URL state**: `?month=` (shared, above), `?from=` on the chat, `?card=<sourceId>` on Card bills (the first card when absent), `?source=<sourceId>`, `?from=` and `?to=` (`YYYY-MM-DD`, posted on or after `from` and before `to`) on Transactions, set by the Card bills link and cleared by "Limpar tudo", and `?range=` on Net worth (`30d` when absent).
- **Device state** in `localStorage`, never shared with Homeowner: `revenue.session`, `revenue.locale`, `revenue.theme`, `revenue.hideValues`, `revenue.onboarding.done` and `revenue.pantry.checked` (the Shopping list's ticks); and `revenue.install-dismissed` in `sessionStorage` ([development.md](../development.md)).

## Tests and checks

Vitest on jsdom with axe in `revenue/`: page tests per screen against a mocked API, unit tests of each `logic/` folder, the frame's tests (`Shell.test.tsx`, `ShellFrame.test.tsx`, `ShellAsk.test.tsx` for the floating button, `Gate.test.tsx`, `NoAccess.test.tsx` (axe on no-access in both themes and locales), `InstallBanner.test.tsx`), the tab screens' `PlanPage.test.tsx` and `MorePage.test.tsx`, the signed-out screens' tests in `src/auth/` (sign-in, sign-up, confirm, forgot password, the shared Cognito wiring and the token email, with Cognito stubbed by `fakeCognito.ts`), `App.test.tsx` for the hops between them (sign-up to confirm to sign-in, Back, an unconfirmed sign-in sent to the code, a `403` to no-access), the Onboarding page and the worker's `sw/payload.test.ts`. The `revenue-check` workflow runs typecheck, lint, tests and the build on pull requests changing `revenue/`, `shared/`, `bedrock/`, `.oxlintrc.json` or the root package files. The `ui-screenshots` check screenshots a `revenue/` change in pt-BR and dark mode at phone (375px) and desktop (1440px) width against `.github/scripts/revenue-fake-api.mjs`, which must serve every field a screen reads (`.github/scripts/revenue-screenshots.mjs`). It shoots the screens whose domain folder changed; a change under `src/app/` also shoots `/`, `/plan` and `/more`; a change under `src/auth/` shoots every signed-out state and no-access, and a change to `src/app/Gate.tsx` no-access. Each screen is shown as Before (main's build), After and its artboard, with the changed elements outlined in red ([Design check](#design-check)). At 375px it fails when the app's `document.documentElement.scrollWidth` exceeds the viewport, naming the widest element (`overflowOf`); the artboard side is never checked for overflow. `OVERFLOW_EXEMPT` lists the routes that only warn; it holds `/goals` today and only shrinks. Before any shot the same check runs the spacing guard (`.github/scripts/spacing-grid.mjs`): a line the pull request adds under `revenue/`, `web/` or `bedrock/` with a spacing class off the 8px grid fails it ([Design check](#design-check)). `scripts-test` runs the scripts' Node tests (`revenue-screenshots.test.mjs`, `artboards.test.mjs`, `element-diff.test.mjs`, `dc-runtime.test.mjs` and the others in `.github/scripts/`) when `.github/`, `revenue/`, `docs/design/` or Bedrock's `tokens.css` and `bundle.css` change (the `scripts` key of `changed-apps.sh`).

## Design check

A pull request that changes a Revenue screen shows it as Before (main's build), After (the pull request's build) and its artboard, with the elements that changed between Before and After outlined in red and the measured differences between After and the artboard (compared with main's, [ADR 0037](../adr/0037-ui-screenshots-fails-on-a-new-or-worse-measured-difference-amends-0030.md)), and the Claude review compares After with the artboard ([ADR 0028](../adr/0028-render-design-artboards-in-ci-with-a-stand-in-for-the-canvas-runtime.md), [ADR 0030](../adr/0030-measure-design-pairs-by-element-box-matched-through-bedrocks-data-slot.md)). The PWA has the same check, with axe added; its page explains the two choices behind Before (main's app driven by this pull request's harness, and a diff by element rather than by pixel), which hold here too ([web.md](web.md#design-check)). Nothing here runs in AWS: it is GitHub Actions and Playwright only.

```mermaid
flowchart LR
  PR["Pull request changes revenue/"] --> SG["spacing-grid.mjs<br/>added off-grid classes fail"]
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

- **The stand-in runtime.** The artboards in `docs/design/revenue/` load the canvas runtime `support.js`, which the repo does not have. `.github/scripts/dc-runtime.js` implements the subset they use (`{{path}}` holes, `sc-for`, `sc-if`, `helmet`, `dc-import`, `class Component extends DCLogic`) and renders each artboard once in its default props, expanding the template as text. `shootArtboard` in `.github/scripts/artboards.mjs` opens the file from a fake origin (`http://artboard.test`) and answers its requests: `support.js` with the stand-in, `ds/bedrock/*` from `docs/design/bedrock/`, the rest from `docs/design/revenue/`. It fails the check, naming the file, when the render throws, does not finish in 10 seconds, or leaves `{{`, `<sc-if` or `<sc-for` in the page. The repo is the artboards' source ([ADR 0036](../adr/0036-a-designer-agent-owns-the-artboards-in-the-repo-amends-0028.md)): the designer draws them for this stand-in, and an engineer edits one only to make it render as its own CSS declares (ADR 0030).
- **The height guard.** Before the shot, and before `PHONE_CSS` is added, `shootArtboard` fails when an element of the artboard renders at 0 or shorter than the literal px `height` or `min-height` its own CSS declares (`measureHeights`, `undersized` in `artboards.mjs`), naming the element and both heights. `HEIGHT_EXEMPT` (keyed `"<artboard dir>/<file>"`, each with a reason) lists the artboards allowed to stay short; it is empty, may only shrink, and an exempt artboard that renders clean fails until it is removed.
- **The measurement.** On both sides of each pair, at each width, `measureBoxes` reads the x, width, height and gap above of every element of each role in `ROLES` (`artboards.mjs`): the artboard's through its `br-*` classes and Revenue's `rv-head`, `rv-phone__head` and `rv-period` layout classes for the page header and month picker (`rv-phone__head` is measured by its content box, since it carries the page inset as padding), the app's only through Bedrock's `data-slot` attributes ([bedrock.md](bedrock.md#public-interface)); Revenue's rows match as `ListRow`'s `list-row`. The app side is measured before the viewport grows to the page, like the shot. `compareBoxes` matches the elements by role and order and lists every difference over 4px, a different count included ("3 in app, 5 in artboard"). The description gets a collapsed table of them under each pair, at most `MAX_TABLE_ROWS` (20) rows; every box is also saved as `auto-revenue…-<mobile|desktop>-measure.json` beside the shots. `beforePage` is measured against the same artboard, and `measureFailures` labels each difference new, worse, on main or exempt: a new or worse one fails `ui-screenshots` after the description is written, and a route with no Before is held to the full rule. Sheet and Dialog states are not shot, so they are not measured. Revenue's lists are not Bedrock `List` yet, so that role shows as a count mismatch, exempt in `MEASURE_EXEMPT` until #1130.
- **The spacing guard.** `spacing-grid.mjs` reads only the lines a pull request adds and fails on a padding, margin, gap, space or inset class off the 8px grid: an odd step other than `1`, a fractional step, or an arbitrary px value that is neither 4 nor a multiple of 8. It runs even when the shots are skipped ([development.md](../development.md), Spacing grid).
- **Before and After.** The workflow builds main (`HEAD^1`) in a second worktree with the same `VITE_*` values as the pull request's build (`.github/scripts/revenue-build-env.sh`), so the same fake API answers both, and serves it on port 4176. `newContext` gives Before its own browser context with the same options, session, clock and fake. Requests main makes that the fake does not answer go to their own list and are only logged, while the pull request's unanswered requests still fail the check. A route missing from main's `ARTBOARDS` (read from main's `revenue-screenshots.mjs`, before main is opened, because its preview answers any path) is a new screen: After and Artboard only. A route main fails to open, or whose page throws, says "state not on main" and the check passes. The Before shots come last per route, after the clean `-app.png`, the artboard and the measurement, and the outlines come from `diffElements` (`element-diff.mjs`) as on the web. Each row's caption is its width (`375px`, `1440px`).
- **The signed-out states.** Sign-in, forgot password (both steps), sign-up, confirm, account created and no-access have no URL, so `STATES` in `revenue-screenshots.mjs` names a pseudo-route for each (`/sign-in`, `/forgot-password`, `/forgot-password/code`, `/sign-up`, `/confirm`, `/sign-up/done`, `/no-access`) with how to reach it from `/`: `openRoute` opens `/` and clicks through, pressing buttons by their pt-BR text read from `catalogs.ts` (main's catalog for Before, so a reworded label still opens main's screen; a missing first button means the state is not in that build and is skipped). The signed-out states get their own browser context with no stored session, since an init script cannot be removed. Cognito is faked on the context: `cognitoAnswer` in `revenue-fake-api.mjs` answers `SignUp`, `ConfirmSignUp`, `ResendConfirmationCode`, `ForgotPassword` and `ConfirmForgotPassword`, and any other target is an unanswered request. No-access is shot signed in, with a session whose ID token carries the artboards' email, and a page route answering `GET /me/finance` with `403` (`forbid403`; the CORS preflight still goes to the fake), removed after the shot. The two headings share the description's budget (65,536 characters less the rest of the description and a 2,000-character margin); rows past it are left out with "N more states not shown".
- **The phone frame.** The phone artboards draw a fixed 390 x 844 frame with an inner scroller. After the render, `PHONE_CSS.revenue` in `artboards.mjs` lets the frame grow to the page, so the artboard is shot at the app's 375px and full height.
- **Route to artboard** (`ARTBOARDS` in `revenue-screenshots.mjs`; "none" shows as "no artboard" in the table and no design image is shot):

  | Route | Mobile | Desktop |
  |---|---|---|
  | `/` | `MobileOverview` | `Main` |
  | `/transactions` | `MobileTransactions` | `Transactions` |
  | `/bills` | `MobileBillsList` | `Bills` |
  | `/card-bills` | `MobileCardBills` | `CardBills` |
  | `/categories` | `MobileCategories` | `Categories` |
  | `/categories/:category` | none | none |
  | `/goals` | `MobileGoals` | `Goals` |
  | `/net-worth` | `MobileNetWorth` | `NetWorth` |
  | `/projection` | `MobileProjection` | `Projection` |
  | `/sources` | `MobileSources` | `Accounts` |
  | `/pantry` | `MobilePantry` | `Pantry` |
  | `/pantry/list` | `MobileShoppingList` | `ShoppingList` |
  | `/chat` | `MobileChat` | `Chat` |
  | `/settings` | `MobileSettings` | `Settings` |
  | `/plan` | `MobilePlan` | none |
  | `/more` | `MobileMore` | none |
  | `/onboarding` | none | `Onboarding` |
  | `/sign-in` (state) | `MobileSignIn` | `SignIn` |
  | `/forgot-password` (state) | `MobileForgotPasswordEmail` | `ForgotPasswordEmail` |
  | `/forgot-password/code` (state) | `MobileForgotPassword` | `ForgotPassword` |
  | `/sign-up` (state) | `MobileSignUp` | `SignUp` |
  | `/confirm` (state) | `MobileConfirm` | `Confirm` |
  | `/sign-up/done` (state) | `MobileSignUpDone` | `SignUpDone` |
  | `/no-access` (state) | `MobileNoAccess` | `NoAccess` |

  Each name is a `.dc.html` file in `docs/design/revenue/`. A `scripts-test` test checks that every route in `src/app/screens.tsx` and `App.tsx` has an entry, that every named file exists, and that every `STATES` key has one.
- **The frozen date.** `TODAY = "2026-11-11"` in `.github/scripts/revenue-fake-api.mjs`, the day the desktop artboards are drawn on. The fake dates its answers from it, and `context.clock.setFixedTime` freezes the browser at midday São Paulo time on that day (`FIXED_TIME`, time zone `America/Sao_Paulo`). The clock is set on the browser context and the artboard opens in a second page of the same context, so both sides show November 2026 whatever day the check runs.
- **The shared household.** The fake API serves the desktop artboards' sample data: the same names, amounts, Bills and Goals. Where a phone artboard's data differs, the desktop one wins. The fake's data is design data, so changing it means changing the artboards by a design ticket first.
- **The review.** `.github/scripts/design-pairs.sh`, a step of the Claude Code Review workflow, waits up to 10 minutes for the newest `ui-screenshots` run on the head commit. When it succeeded and the `screenshots/<head branch>` commit names that commit, it downloads the `auto-*-app.png` and `auto-*-design.png` files into `.design-pairs/` (never the outlined `-before.png` and `-after.png`); otherwise it leaves none and the review skips the comparison. `REVIEW.md` has the reviewer raise one inline finding per visible difference, on the route's page file, in re-review rounds too, and none of the measured differences, which the check fails on. A difference in a role marked `bedrock: true` in `ROLES` is fixed in the Bedrock component under `bedrock/src/`, not the screen. Smaller differences, wording the glossary or the i18n catalogs own, and font rendering are not raised. A difference is fixed in code, or a design ticket changes `docs/design/revenue/` before the screen's pull request ([`revenue/CLAUDE.md`](../../revenue/CLAUDE.md)).
- **Not compared:** interactive states (a Revenue screen's artboard is shot in its default props; only an artboard-only pull request renders the other states, see [development.md](../development.md), Artboard-only pull requests), light mode and English.
