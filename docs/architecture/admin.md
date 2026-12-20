# The admin dashboard

Related: [ADR 0017](../adr/0017-operate-through-a-separate-admin-app-per-environment.md), [ADR 0013](../adr/0013-own-server-state-with-tanstack-query-over-one-axios-client.md), [ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md). Terms: **Allocation**, **Day Plan**, **Home**, **Completion** in [GLOSSARY.md](../../GLOSSARY.md).

The admin dashboard is how the maintainer sees whether Homeowner is working: how many Homes are planned each day, whether Residents complete what their Day Plan proposes, how the LLM services behave and what they cost, and where the daily pipeline loses Homes. It is built. It has two halves: a small React app in `admin/`, and a read-only set of `/admin/` routes in the Go API (the `admin` package, see [The Go backend](backend.md#packages)).

## What the app is

`admin/` is a separate Vite and React app, not part of the PWA ([ADR 0017](../adr/0017-operate-through-a-separate-admin-app-per-environment.md)):

- **Desktop-first and English only.** It has no localization, no service worker, no manifest and no push. Its tokens are its own, `admin/src/tokens.css` (once a copy of the PWA's old token file, which the PWA dropped for [Bedrock](bedrock.md)), and `src/index.css` overrides their values with its own slate palette. Its design system is `admin/design-system/homeowner-admin/MASTER.md`, started from ui-ux-pro-max. Fira Sans and Fira Code are self-hosted with `@fontsource`.
- **Same sign-in as the PWA.** It signs in against the same Cognito user pool and app client, calling Cognito's public API with `fetch` through its own sign-in-only `src/auth/cognito.ts`. It does not use `shared/auth/cognito.ts` or `shared/auth/passwordPolicy.ts`, which the PWA and Revenue share for sign-up, sign-in and password reset. Its tokens live in this origin's `localStorage` under `admin.session`, so staging and production never share a session. The session store is `shared/auth/session.ts`, shared with Revenue; `src/api/client.ts` passes it the key.
- **One Axios client and TanStack Query**, like the PWA ([ADR 0013](../adr/0013-own-server-state-with-tanstack-query-over-one-axios-client.md)): it adds the ID token, refreshes it shortly before it expires, and on a 401 refreshes and retries once. The client is `shared/auth/client.ts`, one copy for admin and Revenue (plain source with no `package.json`); `src/api/client.ts` is only the wiring (the `admin.session` key, `config.apiUrl`, this app's `refreshSession`) and re-exports it. Admin installs on its own, so `axios` imported from `shared/` is sent to `admin/node_modules` by `resolve.dedupe` in `vite.config.ts` and `vitest.config.ts` and by `paths` in `tsconfig.json`, and `server.fs.allow` includes `../shared`.
- **Layout.** `src/app/` holds the shell, the gate and the one page table (`pages.tsx`, read by both the nav and the routes). `src/environment/` holds the badge, the switch and the mismatch banner. `src/shared/` holds the `?range=` hook, the page header with the range control, `DataTable` (semantic tables of numbers) and `TrendChart` (daily lines drawn with Recharts, the one chart library). Each trend chart has a text summary as its `aria-label`, and its full numbers stay in a `DataTable` next to it. `src/domains/<name>/` holds one page each (`overview`, `ai`, `flow`) and its query.
- **Headline kit** (`src/shared/`), used by both pages for headline numbers:
  - `Sparkline` is a small Recharts line. A `null` day breaks the line, a day alone between gaps gets a dot, an all-zero series sits flat on the baseline, and a wrapper with `role="img"` and an `aria-label` is its text alternative.
  - `delta.ts` compares with the `previous` block, which is optional because an older API build omits it. It shows percentage points for rates, "new" when the previous value was 0, and the absolute change for a small base, never an infinite percentage. Count and money deltas carry a "today is partial" label, because the current range includes a day that is not over.
  - `thresholds.ts` holds the fixed rules as pure functions on integers: the month-to-date spend against the monthly limit (warn above 80%, bad above 100%, neutral with no limit) and `MIN_PROPOSED` (20), the fewest proposed Tasks before the Resident outcome rates are shown; below it the state is neutral "Not enough data". They are not editable from the UI.
  - `StatusBadge` always shows a text label and a distinct icon as well as colour, with a border for forced-colours mode.
  - `Collapsible` is a native button with `aria-expanded` and `aria-controls` over a region that stays mounted with `hidden`.
  - **Token choice.** ok uses `accent`, bad uses `danger`, neutral uses `muted`. Its tokens have no amber, and the category pastels in `admin/src/tokens.css` must not carry status, so warn uses an admin-only `--color-warning` pair (light and dark) in `admin/src/index.css`. A test checks all four badge colours at 4.5:1 on `surface-raised` in both themes.
- **Overview opens with the worth headline** ("Is the AI worth it?"), built from `GET /admin/worth` with this kit: three cards. **Resident outcome** shows the completion rate and the refuse rate (a lower bound) of the Tasks the planned runs proposed, each with its change against the previous range and a sparkline, and the number of proposed Tasks; under 20 proposed Tasks both rates show "Not enough data". **Cost** shows month to date against the monthly limit with its status badge, and links to the AI usage page for the split by service; it has no delta or sparkline, because it is a calendar month and not a range. **Explanation share** shows the share of Day Plan explanations written by the LLM, with its delta and sparkline, and the share written from the template. `headline.ts` holds the divisions, each guarding a zero denominator, so no figure is `NaN`. `WorthHeadline` owns its own query and its own loading, error (with Retry) and empty states, so it loads and fails independently of the daily numbers below it: the totals, the active Homes and Residents ("Active means a Completion in the range"), a trend chart of Runs and Completions, and the full per-day table in a collapsed section.
- **AI usage headline.** The page opens with four key numbers (`src/domains/ai/headline.ts`, pure functions over `days[]` and the optional `previous` block, and `Headline.tsx`): total LLM calls, failure share, the explainer's estimated cost, and month to date. Each except month to date shows its change against the previous range and a sparkline; month to date has no previous value. Only month to date carries a status badge; the other numbers are neutral. Below them come the month's estimated cost against the limit with the per-Home daily cap, a trend chart of calls per day for the explainer, voice, receipt, chat and insight services, the daily tables in a collapsed `Collapsible`, and "Who wrote the explanation" (LLM against template, and why the template was used).
  - **Calls** are the non-skip outcomes (`accepted`, `rejected_by_referee`, `invalid_response`, `timeout`, `error`) summed over the explainer, voice, receipt, chat and insight services. The Categorizer is left out.
  - **Failure share definition.** `(timeout + error + skipped_cap)` over all attempts (every outcome, skips included), summed over the same five services. A cap skip is not a call, so calls cannot be the denominator. It is a rate delta with no badge.
- **Checked on pull requests** by `admin-typecheck.yml` (typecheck, lint, Vitest, build).

| Page | Path | Calls |
|---|---|---|
| Overview | `/` | `GET /admin/overview` |
| AI usage | `/ai` | `GET /admin/ai` |
| Flow | `/flow` | `GET /admin/flow` |

Every page keeps its range in the URL (`?range=7d` or `?range=30d`; anything else becomes `7d`), so a reload, a shared link and the environment switch keep it.

## How it is built and deployed

There is one admin app **per environment**. Each one is built with its own settings and served from its own bucket, so a staging build can only ever talk to the staging API.

Settings are read at build time from `VITE_*` variables (`src/config.ts`). A missing or malformed value fails the build and names the variable:

| Variable | Meaning |
|---|---|
| `VITE_ENVIRONMENT` | `local`, `staging` or `production`. Drives the badge. |
| `VITE_API_URL` | The API's base URL. |
| `VITE_COGNITO_REGION`, `VITE_COGNITO_CLIENT_ID` | The pool's region and the PWA's app client id. Public identifiers, not secrets. |
| `VITE_ADMIN_URLS` | Optional JSON from environment name to admin origin, for the switch. Empty is valid. |

The deploy is the reusable workflow `deploy-admin.yml`, called as the `admin` job by `deploy-staging.yml` and by `deploy-production.yml`. It runs after the `outputs` job (`needs: [changes, outputs]`), alongside the `web` job, only when `admin/`, `shared/` or `infra/` changed (or on `workflow_dispatch`), and receives from the `outputs` job's Terraform outputs the API URL, the Cognito ids, and `admin_url`, `admin_bucket_name` and `admin_distribution_id`. It uses the caller's own deploy role, so the staging run cannot touch production. The job:

1. Builds `VITE_ADMIN_URLS` from the repository variables `ADMIN_URL_STAGING` and `ADMIN_URL_PRODUCTION`, with this environment's own URL taken from Terraform. A variable not set yet is left out, and the switch then says "not configured".
2. Runs `npm run build`, then uploads hashed `assets/` as immutable, other files for an hour, and `index.html` last with `no-cache`.
3. Deletes stale objects except `assets/`, so a tab on the previous version can still load its old files.
4. Invalidates CloudFront and waits.
5. Smoke tests: the root and a deep link (`/ai`) return the app, the API answers CORS for the admin origin, and `GET /admin/me` without a token answers 401.

Locally the app runs with `npm run dev` on port 5174 (strict, because Compose's `CORS_ALLOWED_ORIGINS` allows only that port); see `docs/development.md`.

```mermaid
flowchart LR
    browser(["Maintainer's browser"])
    subgraph stg["staging"]
      scf["Admin CloudFront, default HTTPS domain"]
      ss3[("S3 admin bucket, private")]
      sapi["HTTP API, API Lambda"]
      scog["Cognito user pool, super-admin group"]
      sneon[("Neon: staging branch")]
      scf -- "Origin Access Control" --> ss3
      sapi -- "read-only SQL" --> sneon
      sapi -- "fetch signing keys" --> scog
    end
    subgraph prod["production"]
      pcf["Admin CloudFront, default HTTPS domain"]
      ps3[("S3 admin bucket, private")]
      papi["HTTP API, API Lambda"]
      pcog["Cognito user pool, super-admin group"]
      pneon[("Neon: production branch")]
      pcf -- "Origin Access Control" --> ps3
      papi -- "read-only SQL" --> pneon
      papi -- "fetch signing keys" --> pcog
    end
    browser -- "load the app" --> scf
    browser -- "sign in" --> scog
    browser -- "GET /admin/*, CORS" --> sapi
    browser -- "load the app" --> pcf
    browser -- "sign in" --> pcog
    browser -- "GET /admin/*, CORS" --> papi
    scf -- "switch link: a full page load of the other app" --- pcf
```

The two environments share nothing: each page talks only to its own API and its own Cognito pool. The only line between them is not a request; it is the switch link the maintainer follows, which loads the other environment's app from scratch.

## Who may see it

The admin bundle is public static code. Access control is the API, never the app:

- Every `/admin/` route sits behind `requireSuperAdmin`: no token or a bad one is `401`; a valid token whose `cognito:groups` claim lacks `super-admin` is `403`.
- The `super-admin` group is created by Terraform in each environment's pool (`infra/modules/auth`). **Membership is granted by hand** with the AWS CLI, once per environment, so no code or config names a person; see "The super admin role" in `docs/development.md`. A grant shows after the next sign-in; a revoke takes effect when the ID token next refreshes, up to 60 minutes.
- There is no IP allow-list or basic auth on the distribution, on purpose. CORS only tells browsers which origins may read responses; it is not access control.

```mermaid
sequenceDiagram
    actor M as Maintainer
    participant App as Admin app
    participant C as Cognito
    participant API as API /admin/
    M->>App: open the admin URL
    App->>C: sign in with email and password
    C-->>App: ID and refresh tokens
    App->>API: GET /admin/me with the ID token
    alt token not valid
        API-->>App: 401
        App-->>M: session ended, back to sign-in
    else not in the super-admin group
        API-->>App: 403
        App-->>M: not allowed here, with Sign out
    else super admin
        API-->>App: 200 with the environment
        App->>API: the page's report, for example GET /admin/overview?range=7d
        API-->>App: 200 aggregates
        App-->>M: the page
    end
```

`Gate` (`src/app/Gate.tsx`) mounts the pages only after `GET /admin/me` answers 200, so a non-admin does not see a screen of failing requests. It is a convenience; the server's 403 is the control.

## The environment badge, the cross-check and the switch

Acting on production while thinking it is staging is the mistake this app is designed against.

- **Badge.** The header on every page, sign-in and the not-allowed screen included, shows the build's environment as a text badge (`PRODUCTION`, `STAGING`, `LOCAL`). Production is the danger colour; colour is never the only cue.
- **Server cross-check.** `GET /admin/me` returns the API's `ENVIRONMENT` setting. When it differs from `VITE_ENVIRONMENT`, a persistent alert says "This build says X but the API says Y". The app stays usable so the maintainer can see what is wrong.
- **Switch.** A plain link to the other environment's admin, keeping the path and query (`/ai?range=30d` stays `/ai?range=30d`). Staging offers production and production offers staging; local offers whichever the map lists. With no URL configured it shows "`<Environment> URL not configured`" instead of a broken link.

## The routes

All five are `GET`, super admin only, read-only, and return aggregates and opaque counts: no email, name, user id or Chore title (a test walks the response keys). The response shapes are the Go types in [`backend/internal/admin/dto.go`](../../backend/internal/admin/dto.go); [backend](backend.md#routes) lists every field.

| Route | Query | Returns |
|---|---|---|
| `/admin/me` | none | `{"environment"}`: which deployment answered (`local`, `staging` or `production`). |
| `/admin/overview` | `range=7d` or `30d`, required | Totals of Users, Homes, Residents and Chores; the active Homes and Residents in the range (those with a Completion on a date in the range); per-day runs, rejected runs, Completions, Refuses, Takes and push outcomes. A `previous` block holds the same range totals (and the active Homes and Residents) for the N days before the window, with no daily rows. |
| `/admin/ai` | `range`, as above | Per-day and per-service (explainer, categorizer, voice, receipt, chat, insight) LLM call outcomes, latency, tokens and estimated cost; the month-to-date estimate against the configured spend limit; the daily cap; and who wrote the explanations (LLM or template, with the template's reasons). A `previous` block holds the range totals of the N days before the window: the same per-service figures and the explanation share (no month to date). |
| `/admin/flow` | `range`, as above | The daily pipeline as nine funnel steps of range totals: Homes due, runs, rejected runs, explanations by LLM and by template, and Day Plan ready pushes by outcome. Counts only; the page divides. |
| `/admin/worth` | `range`, as above | The counts behind the overview's headline, for the range (`current`), for the same number of days right before it (`previous`, with its own `from` and `to`) and per day (`days`, zero-filled, oldest first). Per set: the Resident outcome of the planned runs (`outcome`: `proposed`, `completed`, `refused`) and the explanations (`explanations`: `llm`, `template`); plus the same `monthToDate` as `/admin/ai`. Counts only; the page divides. |

A missing or unknown `range` is `400 {"error":"invalid range"}`; there is no default on the server. Every report runs in one `READ ONLY` transaction with a 5 second statement timeout, so it cannot write and a slow query cannot hold one of the Lambda's two database connections for long.

## Approximate metrics

Some numbers are approximations by design. This is the wording from the DTO comments, which is what the code means:

- **The previous window is all full days, the current one is not.** `previous` on `/admin/overview` and `/admin/ai` covers the N dates just before the window (`Range.Previous`), built from the same single reading of the clock. The current window includes today, which is partial, so a count delta against `previous` leans down and rates barely move. The server sends plain counts and the page divides. The block is always present, all zeros when the window has no data (latencies are `null` with no call), and has no month to date, because that is a calendar month and not a range. Older admin builds ignore the unknown key. The current window sends daily rows only, so the page sums `days[]` to compare.
- **The day window and Home-local dates.** A range is the last 7 or 30 UTC dates ending today. Dates are the stored Home-local date where a table has one (`plan_date`, `completed_on`, `local_date`), otherwise UTC. A Home east of UTC can be a day ahead: its rows are not clamped into the last day, they are outside the window until UTC reaches that date, and then appear on their own day.
- **Homes due.** There is no stored source: the job computes it in memory and a Home whose planning failed leaves no row. So it is defined as the Homes that existed at the end of each day of the range (`homes.created_at` on or before the day, in UTC), summed over the days: a count of Home-days. The gap between Homes due and runs is "not planned": a failed planning, an unknown timezone, or a Home created after its Allocation time that day. The UTC day approximates the Home-local day, so a Home created near midnight can count one day early or late.
- **Refuses are a lower bound.** Refuses and Takes are current state, not an event log: a refused Task that someone later Takes leaves the pool, so Refuses is a lower bound. A replanned day (staging only) is deleted and recreated, so it counts once.
- **Active means a Completion.** A Resident is active when they share a Completion recorded on a date in the range (`completion_residents`), and a Home is active when one of its Residents is. Residents who left a Home are gone (their rows cascade), so the counts describe current Residents only.
- **Delivered means accepted by the push service**, not shown on a phone. `unknown` is a null outcome: a row from before the column, a crash, or a send dropped by the tick's deadline. The overview counts every nudge kind, "Day Plan ready" (`day_plan_ready`) and the weekly insight's (`weekly_insight`, one per stored insight, dated the Monday it was written), while the flow counts `day_plan_ready` only, so on a Monday the overview's push counts are higher than the flow's.
- **Estimated cost.** Every cost is an estimate (`costIsEstimate: true`); the Anthropic Console is the source of truth. Money is integer micro-USD, priced from the table in `backend/internal/llmalloc/pricing.go`. Calls with no estimated cost (an unknown model, or no usage reported, as after a timeout) are counted in `uncostedCalls` and add nothing, so the cost is a lower bound. The month-to-date figure is the UTC calendar month, whatever the range. The limit beside it is `LLM_MONTHLY_SPEND_LIMIT_USD`, shown only: the Anthropic Console enforces it, and the value must be kept equal to the Console's by hand.
- **Explanations "written", not "shown".** The LLM share counts stored LLM texts; a stored text whose fingerprint later mismatches is shown as the template but still counts. Assignments change after planning (Take), so the template count is approximate.
- **What `/admin/worth` counts.** The page does the division; these are the definitions it relies on.
  - *Proposed*: the distinct (run, Task) pairs of the Day Plan whose assignment reason is not `taken`, plus the run's refused pool entries. A two-person Task has two assignment rows and counts once. Only planned runs count; a rejected run has no assignments and an empty pool.
  - *Completed*: a proposed Task with a Completion recorded on the plan date. The same day, not "any time before the window closes".
  - *Refused*: the refused entries in the run's pool. A lower bound: a refused Task that is later Taken leaves the pool.
  - *Explanations*: the same counts as the explanation share of `/admin/ai`, per plan date: `llm` is the stored LLM texts of the planned runs, `template` the other (run, Resident) pairs holding an assignment.
  - *Previous* is the N days right before the window, with its own `from` and `to`. Every number is a sum of per-day counts, so `days` add up to `current`.
  - An assignment row from before Swap was removed may say `swapped`; it is not `taken`, so it counts as proposed.
  - Runs from before [ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md) may have been planned by the LLM allocator (`allocation_runs.allocator = 'llm'`). The counts do not split by allocator, so a 30-day range that reaches back before it mixes both.

## Where the data comes from

The admin routes only read tables the rest of the system writes. Two were added for them:

- `llm_call_events` (migrations `0022` and `0023`): one row per explainer attempt, written best effort by the Allocation job after the planning transaction commits. See [Daily Allocation](allocation.md) and [Data model](data-model.md).
  - Rows with `service = 'allocator'` are history from the removed LLM allocator ([ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md)); nothing writes them now. The per-day and per-service queries of `/admin/ai` skip them, and only the month-to-date cost, which is the bill, still sums them.
  - Migration `0063` lets it hold `insight` rows, one per weekly insight call of the Allocation job, with ids, numbers, outcome and cost only ([ADR 0041](../adr/0041-the-weekly-insight-sends-names-chore-titles-and-the-readers-own-week-to-the-model.md)). `/admin/ai` returns them under `services.insight`, they count toward month to date, the headline's calls and failure share include them, and the AI usage page shows them in the last section, "Insight (writes each Resident's weekly insight)", after Chat.
  - Migration `0032` lets it hold `voice` rows, one per voice command call, with ids, numbers and fixed vocabulary only ([ADR 0020](../adr/0020-voice-commands-send-chore-titles-and-the-residents-words-behind-a-confirmation.md)). `/admin/ai` reports them under `services.voice`, and the month-to-date estimate already sums every service. `POST /home/voice/interpret` writes them, best effort, one per call including `skipped_cap` (see [Voice commands](backend.md#voice-commands)).
  - `categorizer` rows (migration `0027`) are returned under `services.categorizer` and count toward month to date, but the admin page has no section for them.
  - Migration `0055` lets it hold `receipt` rows, one per Pantry receipt photo read, cap skips included, with counts, latency and cost only and no Home or User ([ADR 0026](../adr/0026-read-grocery-receipts-from-sefaz-with-an-ai-read-photo-as-a-confirmed-fallback.md)). `POST /me/finance/pantry/receipts/photo` writes them, best effort. `/admin/ai` reports them under `services.receipt`, and the AI usage page shows them in their own section, "Receipt (reads a photographed receipt)", after Explainer and Voice.
  - Migration `0056` lets it hold `chat` rows, one per finance chat model call (up to 5 for one question), plus one `skipped_cap` row for a question refused at the daily limit, with counts, latency, tokens and cost only and no Home or User ([ADR 0027](../adr/0027-the-finance-chat-sends-a-users-own-finances-to-the-model-through-read-only-tools.md)). `POST /me/finance/chat` writes them, best effort (see [The finance chat](backend.md#the-finance-chat)). `/admin/ai` reports them under `services.chat`, and the AI usage page shows them in their own section, "Chat (answers questions about Finances)", after Receipt; its zeros show whenever any service had a call in the range.
- `nudges.outcome` (migration `0021`): what the push service answered for each nudge.

Planned: pruning old `llm_call_events` rows (about one explainer row per Home per day) is deferred.
