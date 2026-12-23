# The admin dashboard

Related: [ADR 0017](../adr/0017-operate-through-a-separate-admin-app-per-environment.md), [ADR 0013](../adr/0013-own-server-state-with-tanstack-query-over-one-axios-client.md), [ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md). Terms: **Allocation**, **Day Plan**, **Home**, **Completion** in [GLOSSARY.md](../../GLOSSARY.md).

The admin dashboard is how the maintainer sees whether Homeowner is working: how many Homes are planned each day, whether Residents complete what their Day Plan proposes, how the LLM services behave and what they cost, and where the daily pipeline loses Homes. It is built, in two halves: a small React app in `admin/`, and a read-only set of `/admin/` routes in the Go API (the `admin` package, see [The Go backend](backend.md#packages)).

## What the app is

`admin/` is a separate Vite and React app, not part of the PWA ([ADR 0017](../adr/0017-operate-through-a-separate-admin-app-per-environment.md)):

- **Desktop-first and English only**, with no service worker, manifest or push. It has its own tokens (`admin/src/tokens.css`) and design system (`admin/design-system/homeowner-admin/MASTER.md`), and is not on [Bedrock](bedrock.md).
- **Same sign-in as the PWA**: the same Cognito pool and app client, through its own sign-in-only `src/auth/cognito.ts`. The session store and the Axios client are shared with Revenue in `shared/auth/`. Its tokens live in this origin's `localStorage`, so staging and production never share a session.
- **Its own install.** `admin/` is outside the npm workspace, with its own lockfile, so `axios` imported from `shared/` is resolved to `admin/node_modules` (`resolve.dedupe` in `vite.config.ts`).
- **Folders.** `src/app/` holds the shell, the gate and the one page table. `src/environment/` holds the badge, the switch and the mismatch banner. `src/shared/` holds the range control, tables, charts and headline parts. `src/domains/<name>/` holds one page each.

| Page | Path | Calls | Answers |
|---|---|---|---|
| Overview | `/` | `GET /admin/worth`, `GET /admin/overview` | Is the AI worth it? How much is the app used? |
| AI usage | `/ai` | `GET /admin/ai` | How do the LLM services behave, and what do they cost? |
| Flow | `/flow` | `GET /admin/flow` | Where does the daily pipeline lose Homes? |

The two Overview queries load and fail independently. The range lives in the URL (`?range=7d` or `30d`), so a reload, a shared link and the environment switch keep it. The server sends counts only and the page divides, guarding zero (`headline.ts` in Overview and AI usage, `funnel.ts` in Flow).

## How it is built and deployed

There is one admin app **per environment**, built with its own `VITE_*` settings and served from its own bucket, so a staging build can only talk to the staging API. A missing or malformed setting fails the build ([the settings](../development.md#admin)). `deploy-admin.yml`, called by both deploy workflows, builds and publishes it with that environment's own deploy role; see [CI/CD](infrastructure.md#cicd).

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

The two environments share nothing. The only line between them is not a request: it is the switch link the maintainer follows, which loads the other environment's app from scratch.

## Who may see it

The admin bundle is public static code. Access control is the API, never the app:

- Every `/admin/` route sits behind `requireSuperAdmin`: no token or a bad one is `401`; a valid token without the `super-admin` Cognito group is `403`.
- Terraform creates the group; **membership is granted by hand**, once per environment, so no code or config names a person ([the super admin role](../development.md#the-super-admin-role)). A revoke takes effect when the ID token next refreshes, up to 60 minutes.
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

`Gate` mounts the pages only after `GET /admin/me` answers 200. It is a convenience; the server's 403 is the control.

Acting on production while thinking it is staging is the mistake this app is designed against. Every page, sign-in included, shows the build's environment as a text badge. `GET /admin/me` returns the API's own `ENVIRONMENT`, and when the two differ a persistent alert says so. The switch keeps the page and range.

## The routes

`/admin/me`, `/admin/overview`, `/admin/ai`, `/admin/flow` and `/admin/worth`. All are `GET`, super admin only and read-only, and return aggregates and opaque counts: **no email, name, user id or Chore title** (a test walks the response keys). The shapes, with what each count means, are in [`backend/internal/admin/dto.go`](../../backend/internal/admin/dto.go).

Every report runs in one `READ ONLY` transaction with a 5 second statement timeout, so it cannot write and a slow query cannot hold one of the Lambda's two database connections for long. The `admin` package runs SQL over tables other domains own and imports none of them; the ids it repeats name their source.

## Approximate metrics

Some numbers are approximations by design. The definitions are the comments in `dto.go` and `range.go`; these are the ones that surprise a reader:

- **Today is partial.** The range includes today and the previous range is all full days, so a count compared with it leans down. Rates barely move.
- **Dates are Home-local** where the table stores one, otherwise UTC. A Home east of UTC can be a day ahead; its rows appear once UTC reaches that date.
- **Homes due is derived.** The job leaves no row for a Home whose planning failed, so it counts the Homes that existed each day. The gap to the runs is "not planned".
- **Refuses are a lower bound**: a refused Task that someone later takes leaves the pool.
- **Delivered means accepted by the push service**, not shown on a phone. The overview counts every kind of push, the flow only Day Plan ready.
- **Every cost is an estimate** and a lower bound (a call with no known price adds nothing). The Anthropic Console is the source of truth and enforces the limit; `LLM_MONTHLY_SPEND_LIMIT_USD` is only shown, and must be kept equal to it by hand.
- **Explanations are counted as written, not as shown**: a stored text that no longer matches its plan shows as the template and still counts as the LLM's.

## Where the data comes from

The admin routes only read tables the rest of the system writes. Two sources were added for them:

- **`llm_call_events`**: one row per attempt to call the model, from each service that calls it: the explainer and the weekly insight (Allocation job), the Categorizer (finance sync), voice, receipt photos and the finance chat (API). Rows hold ids, numbers and fixed vocabulary, never a prompt or an answer, and receipt and chat rows name no Home or User. They are written best effort. `allocator` rows are history from the removed LLM allocator ([ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md)); only the month's cost still counts them.
- **`nudges.outcome`**: what the push service answered for each nudge.

The Categorizer counts toward the month's cost, but the AI usage page has no section for it.

Planned: pruning old `llm_call_events` rows is deferred.
