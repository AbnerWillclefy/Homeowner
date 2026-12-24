# The React PWA

Related: [ADR 0005](../adr/0005-ship-a-react-pwa-not-a-native-app.md), [ADR 0006](../adr/0006-localize-with-a-small-typed-module.md), [ADR 0007](../adr/0007-tailwind-and-radix-for-an-accessible-calm-ui.md) and [ADR 0022](../adr/0022-a-shared-bedrock-design-system-amends-0007-and-0009-for-adopting-apps.md). Terms such as **Resident** and **Home** are in [GLOSSARY.md](../../GLOSSARY.md).

The PWA is one Vite app in `web/`, installed to the Home Screen. A *PWA* (progressive web app) is a website that can be installed and work offline. Its *service worker*, a script the browser runs beside the page, keeps a copy of the built files and never caches an API answer.

This page holds what spans several files: who owns what, how data and navigation flow, and the rules that must hold. What one component, hook or function does is in its doc comment.

## Modules

| Folder | What it owns |
|---|---|
| `src/shared/` | Code of no domain ([ADR 0010](../adr/0010-organise-the-pwa-by-domain-module.md)): `i18n/`, `theme/`, `navigation/` (going up without pushing history), `query/` (the cache's rules), `api/` (the plain HTTP client), `undo/` (Desfazer) and `ui/` (what Bedrock has no part for). |
| `src/app/` | The routes and their guard, the Shell with its four tabs and dialogs, the signed-in session's state, lazy loading, the launch reads and the health check. |
| `src/domains/auth/` | Sign-up, sign-in, password reset, the session and its tokens, and the one authenticated API client. |
| `src/domains/onboarding/` | The walk a new User takes before the dashboard. |
| `src/domains/home/` | The Home tab, the no-Home screen, the gate Home-dependent tabs sit behind, and Today's composition. |
| `src/domains/dayplan/` | Today's hero card and Day Plan, with the actions on a Task. |
| `src/domains/startchoice/` | The one-time choice after onboarding: Tasks now, or with the next daily plan. Unanswered, it stays on the device under `homeowner.startChoice`. |
| `src/domains/chores/`, `src/domains/catalog/` | The Chores tab, and the questionnaire that suggests Chores. |
| `src/domains/residents/` | The Home's Residents, a Resident's page, the Home history and its corrections. |
| `src/domains/invite/` | Joining a Home from a link, rating its Chores after, and sharing a link. |
| `src/domains/profile/` | The User's name and photo, Baseline, Preferences, Restrictions and Away period. |
| `src/domains/ranks/` | Points, Tiers, the rank-up moment and the global Ranking. |
| `src/domains/insight/` | The weekly insight on Today and its history. |
| `src/domains/voice/` | Voice commands. |
| `src/domains/push/` | The Web Push subscription and its settings. |
| `src/domains/settings/` | Me's rows for appearance, language and voice confirmation. |
| `src/sw.ts`, `src/sw/` | The service worker. |

Boundaries:

- Nothing in `shared/` imports a domain. A domain may import another's `api/` or `logic/`: Ranks' Tier names are drawn by Residents and Profile.
- Every domain, and `src/app/`, splits into the same layers ([ADR 0011](../adr/0011-split-each-domain-into-layer-folders.md)): `components/`, `hooks/`, `api/` (HTTP and cache keys) and `logic/` (pure functions, no React). Rules live in `logic/`, where a test needs no browser. A test sits next to its file.
- The Cognito calls and the password policy are in the repository's `shared/auth/`, used by the PWA and [Revenue](revenue.md). `domains/auth/api/cognito.ts` only passes this build's region and client id. Every email goes to Cognito in lowercase, because the pool's usernames are case sensitive; the screens show it as typed.
- Bank data is not here: the bank screens moved to Revenue.

## End-to-end tests

Playwright (Chromium) drives the built app with the server faked in the browser: no backend, no AWS and no secrets. Vitest covers the pure modules, the cache and single components.

| Folder | What it holds |
|---|---|
| `e2e/specs/` | One file per flow. |
| `e2e/pages/` | Page actions and locators only. They import nothing of the fakes, so a run against a real deployment could reuse them. |
| `e2e/mocks/` | The fakes: a router over every request that leaves the app, a stateful fake API with one group of handlers per domain, and the fake Cognito, photo storage and session. |
| `e2e/pairs/` | The design pairs (below). |
| `e2e/mutation/` | The browser half of the [mutation check](../development.md#mutation-check): it runs the specs against the mutants vitest left. |

- **An unmocked request fails the test.** A screen that starts reading something new breaks its specs until a handler exists. A spec that opens Today with a session needs the handlers of every [launch read](#launch-reads), with or without a Home.
- **Playwright does not build.** Rebuild with `npm run build:e2e` after changing `src/`.
- **The service worker is blocked**, except in `held-write-reload.spec.ts`, which proves that a write sent as the page goes away arrives.

Commands are in [development.md](../development.md#web).

## Design check

The `ui-screenshots` check shoots each changed screen beside its artboard, measures the two and scans the screen with axe contrast. What it shoots, what fails it, its exemption lists and how to run it are in [development.md](../development.md#the-ui-screenshots-check). It shares its artboard code with [Revenue's](revenue.md#design-check) ([ADR 0028](../adr/0028-render-design-artboards-in-ci-with-a-stand-in-for-the-canvas-runtime.md), [ADR 0030](../adr/0030-measure-design-pairs-by-element-box-matched-through-bedrocks-data-slot.md), [ADR 0037](../adr/0037-ui-screenshots-fails-on-a-new-or-worse-measured-difference-amends-0030.md)).

```mermaid
flowchart LR
  PR["Pull request changes web/"] --> SG["spacing-grid.mjs<br/>added off-grid classes fail"]
  PR --> MAIN["worktree of main (HEAD^1)<br/>npm ci, build:e2e,<br/>vite preview on port 4174"]
  PR --> CAP["pairs.capture.ts<br/>(playwright.pairs.config.ts)"]
  CAP -->|"pull request's build, e2e fakes,<br/>pt-BR, dark, 390px"| APP["auto-web-…-app.png<br/>boxes, overflow, axe contrast, h1 count"]
  CAP -->|"shootArtboard + height guard"| DES["auto-web-…-design.png<br/>boxes"]
  MAIN -->|"same openScreen, fakes and openers<br/>(this pull request's harness)"| BEF["main's screen"]
  APP --> DIFF["measureElements on both pages<br/>diffElements (by element)"]
  BEF --> DIFF
  DIFF -->|"red outlines"| BA["auto-web-…-before.png<br/>auto-web-…-after.png"]
  APP --> M["compareBoxes and measureFailures<br/>(app and main against the artboard)"]
  DES --> M
  M --> RES["one JSON per artboard<br/>web/pairs-results"]
  BA --> RES
  RES --> WS["web-screenshots.mjs<br/>fails on overflow, h1 or axe contrast"]
  WS --> DESC["Description under pt-BR:<br/>Before / After / Artboard table,<br/>captions, differences over 4px"]
  APP --> BR["branch screenshots/head-branch"]
  DES --> BR
  BA --> BR
  M --> BR
  BR -->|"design-pairs.sh downloads<br/>-app.png and -design.png"| REV["Claude Code Review<br/>(REVIEW.md)"]
```

Choices a newcomer would not expect:

- **Before is main's app driven by this pull request's harness.** Main is built in a second worktree and opened with this pull request's fakes, openers and clock. So a difference between Before and After comes from the app, not the harness. The cost: when the pull request changes a fake, main may not reach the same state. That is logged and never fails the check.
- **The diff is by element, not by pixel.** It compares each element's text, size and distance from the one before. A block that grows marks itself, not everything under it, and font rendering makes no noise. No Before and After difference fails the check.
- **Elements are matched through Bedrock's `data-slot`** in the app and through the design's classes on the artboard ([Bedrock](bedrock.md#public-interface)). A part drawn without Bedrock shows as a missing element.
- **Shots are fresh by commit, not by event.** Editing the description right after a push cancels that push's run, so the edit's run has to shoot.
- **The reviewer gets only clean shots,** never the outlined ones, and none while the check is red. The check owns the measured differences; the review adds only the visible ones.

An artboard is changed only by the designer, or by an engineer to make it render as its own CSS declares ([ADR 0036](../adr/0036-a-designer-agent-owns-the-artboards-in-the-repo-amends-0028.md)).

## Localization

The languages are the closed set `en-US` and `pt-BR`. Components import only from `src/shared/i18n/index.ts`, never from a catalog.

```mermaid
flowchart TD
    MAIN[main.tsx] --> PROV[I18nProvider]
    NAV[navigator.languages] --> RES[resolveLocale]
    PROV --> RES
    RES --> PROV
    PROV -->|sets html lang| DOC[document]
    PROV --> TR[translate]
    EN[catalog en-US] --> TR
    PT[catalog pt-BR] --> TR
    TR -->|t key, params| SCREENS[screens via useI18n]

    LS[AppearanceRow language control, Me] -->|setLocale| PROV
    PROV -->|setLocale writes| LST[localeStorage]
    LST --> STORE[(localStorage homeowner.locale)]
    STORE -->|stored choice at startup| RES
    STORE -->|storage event, other tab| PROV
    SWNAV[self.navigator.languages, worker] --> SWRES[resolveLocale]
    SWRES --> SWPAY[sw/payload.ts]
    SWFB[fallback.ts] --> SWPAY
    SWFB --> LOC[locales.ts]
    BE[users.locale, backend follow-up] -.-> LOC

    classDef planned stroke-dasharray: 5 5,color:#666
    class BE planned
```

- **Order of choice:** the stored choice, else the first device language that is Portuguese or English, else `en-US`.
- **`en-US` defines the keys.** A `pt-BR` catalog with a missing key fails the type check.
- **State holds keys, never sentences.** A screen keeps a failure's kind or a message key and translates at render, so a language switch re-words what is already showing.
- **Text that is not in the catalogs:** what the server writes in both languages (the day's explanation, the weekly insight), and dates and lists, which come from `Intl`.
- **Both catalogs ship in the main bundle,** so both languages work offline.
- **The service worker cannot read the choice.** Workers have no `localStorage`, so it follows the device's language and imports only the pure files.

### Language choice

The choice is stored on the device under `homeowner.locale`, only when someone picks one. There is a control in Me and one on sign-in and sign-up. Syncing it per User through the API (`users.locale`) is planned; until then a choice made in Safari does not reach the installed app (see `localeStorage.ts`).

## UI layer

Styling is Tailwind CSS v4 over [Bedrock](bedrock.md)'s tokens and components. [ADR 0022](../adr/0022-a-shared-bedrock-design-system-amends-0007-and-0009-for-adopting-apps.md) lists the parts of [ADR 0007](../adr/0007-tailwind-and-radix-for-an-accessible-calm-ui.md) that still hold: `rem` sizes, native HTML first, semantic tokens, motion only behind `motion-safe`. Contrast, touch size and large text stay required, WCAG 2.2 AA does not ([ADR 0042](../adr/0042-the-pwas-use-wins-over-wcag-amends-0007-and-0022.md)).

### Tokens

- `src/index.css` imports Bedrock's tokens and declares no colour of its own ([token flow](bedrock.md#token-flow)). Its spacing step is in `rem` and grows with the phone's text size up to 1.25vw: the type is in px, so at large text the cap leaves the words room.
- Components use semantic names (`bg-surface`). There are no `dark:` variants: Bedrock swaps the values on `data-theme`. `semanticClasses.test.ts` fails on either mistake, and Bedrock's `tokens.test.ts` checks contrast.
- `domains/chores/logic/choreCategory.ts` is the one map from a Category to its colour and icon. An unknown id reads as "other", and the Category is always written beside its colour.

### Theme

```mermaid
flowchart TD
    SCRIPT[inline script in index.html] -->|before first paint| HTML[html data-theme and theme-color]
    STORE[(localStorage homeowner.theme)] --> SCRIPT
    STORE --> PROV[ThemeProvider]
    MM[matchMedia prefers-color-scheme] --> SCRIPT
    MM -->|change events, only while System| PROV
    PROV -->|applyTheme| HTML
    SET[AppearanceRow appearance control, Me] -->|setChoice| PROV
    PROV -->|writes| STORE
```

- System is the absence of the stored key. What is applied is always a concrete `light` or `dark`, and dark when the device states no preference.
- The inline script repeats `resolveTheme` because it runs before any module loads. `inlineScript.test.ts` keeps the two in step.
- No Content-Security-Policy is set today. If one is added, that script needs a hash.

### Settings

Appearance, language and voice confirmation are per device, in `localStorage`, and apply with no request. Me has a row for each. Sign-in and sign-up fold the first two under "Configurações". Onboarding has none: it follows what is stored, else the device.

### Type, layout and components

- Everything visual comes from `@homeowner/bedrock` and `@homeowner/bedrock/home`. `shared/ui/` holds a few web-only pieces and the behaviour below.
- **The page frame.** One centred column of `32rem` that keeps the safe-area insets. Page spacing is set once: under the Shell, `TabHeader` and `TabBody` own it, and a screen adds none of its own. Every state of every screen has exactly one `h1`.
- **Signed-out screens and onboarding** are full screen, outside that column. The first are drawn on Bedrock's [entry layout](bedrock.md#the-entry-layout).
- **Toasts and Desfazer** ([ADR 0029](../adr/0029-undoable-task-and-chore-actions-are-sent-when-their-toast-closes.md)). `ToastProvider` sits above the router, so a toast survives navigation. `shared/undo/` owns the two undoable kinds. A *held* write (refuse, complete, delete a Chore) shows as done and is sent when its toast closes: after 3s, which hover or focus pauses, except a Chore delete, which has no timer. A *change* (a setting, a Preference, a correction) is sent at once, and Desfazer writes the old value back. Only one write is held at a time. Leaving the tab, hiding the page or signing out sends it, and so does any other write, before its own request.
- **Submits** go through `useSubmitOnce`, which also ignores a repeated Enter in the same tick.
- **Loading skeletons.** *Loading* means there is no data yet: a skeleton shows, after 300 ms. *Fetching* means a read runs over data already on screen: the content stays and a small indicator turns in the header. `PageLoading` gives each page one spoken status, however many sections load. Today also reserves its layout from the first frame, so nothing moves.

## Data layer

Everything the app reads from the API lives in one TanStack Query cache, and every call goes through one Axios client ([ADR 0013](../adr/0013-own-server-state-with-tanstack-query-over-one-axios-client.md)). A *query* is a cached read named by a *query key*, such as `["home","day-plan"]`. A hook subscribes to it, and the screen renders what the cache holds instead of keeping a copy.

```mermaid
flowchart TD
    SCREEN["Screen: TodaySection, ChoresSection, MeProfile, ..."] --> HOOK["Hook: useDayPlan, useChores, useProfile, useHome, ..."]
    HOOK -->|"read: useQuery"| CACHE[("QueryClient cache: shared/query/queryClient.ts")]
    CACHE -->|"no data, or stale on mount and focus"| QFN["queryOptions and queryFn: domains/d/api/queries.ts, toQueryData"]
    QFN --> API["api.ts: result union ok, none, offline, error, not-signed-in"]
    HOOK -->|"action"| API
    HOOK -->|"action writes answer: setQueryData, invalidate, remove"| CACHE
    API --> AUTHED["authedRequest and apiClient: domains/auth/api/client.ts, interceptors, token keeper"]
    AUTHED --> ADAPTER["fetchAdapter: shared/api/fetchAdapter.ts, global fetch"]
    ADAPTER --> SERVER["Homeowner API"]
    HEALTH["HealthProvider: app/api/healthApi.ts, outside React Query"] -->|"GET /healthz"| HTTP["httpClient: shared/api/http.ts, no token"]
    QFN -->|"inviteQuery, signed out"| INV["invite api.ts: GET /invites/token"]
    INV --> HTTP
    PUSH["push api.ts, outside React Query"] -->|"GET /push/vapid-public-key"| HTTP
    HTTP --> ADAPTER
    COG["auth api/cognito.ts, wiring over shared/auth/cognito.ts"] -->|"plain fetch"| COGNITO["Cognito"]
    PHOTO["profile api/photoApi.ts: putToStorage"] -->|"plain fetch, no Authorization"| S3["Presigned storage URL"]
```

- **Results, then data.** A domain's `api.ts` answers a union (`ok`, `none`, `offline`, `error`, `not-signed-in`). `toQueryData` turns it into data, `null` for "none", or a thrown `ApiFailure` the screen words.
- **One view of a query.** `viewOf` gives every hook the same three states. Data on screen stays when a later read fails, with no alert.
- **The token goes only to the API.** The authenticated client refuses absolute URLs, adds the token, refreshes it when it is near expiry, and on a 401 refreshes and retries once. Requests that need a refresh together share it.
- **What stays outside that client:** `GET /healthz`, the signed-out Invite lookup (signed in, it sends the session) and the VAPID key, which carry no session; Cognito, which takes no bearer token; and the photo upload to S3, where an `Authorization` header would leak the token and break the presigned signature.

### Defaults

- **Stale at once.** Opening a screen or bringing the app back reads the server again. This is also how "today" moves on, since no key carries a date.
- **No background retry.** A failure shows Retry. Reads that failed offline are the exception: they run again when the connection returns.
- **Requests run even when the browser says it is offline,** so they fail and the offline message shows, instead of a skeleton that never ends.
- **Memory only.** Nothing is persisted, and the cache is emptied when a session ends, so the next person on the phone sees nothing of the last one.

The reasons are on `createQueryClient` and in `reconnect.ts`.

### Launch reads

When the app opens on Today with a stored session, `main.tsx` starts everything Today needs before the first render ([ADR 0016](../adr/0016-start-todays-reads-at-launch-not-in-route-loaders.md)): `meQuery`, `onboardingQuery`, `homeQuery`, `dayPlanQuery`, `rankQuery`, `currentInsightQuery`, `residentsQuery` and `demandsQuery`.

One request, `GET /boot`, answers them all, which also avoids starting several cold Lambda instances.

```mermaid
sequenceDiagram
    participant M as main.tsx
    participant B as boot.ts
    participant C as Query cache
    participant API
    M->>B: start
    B->>API: GET /boot
    M->>C: prefetch the eight queries
    C->>B: take(request), waits for the boot
    API-->>B: sections, one status and body per path
    B-->>C: the section as a ready response
    Note over C,API: No section, a 5xx one, a second read or a boot over 10 s old:<br/>the query calls its own endpoint
```

- A launch read sets `refetchOnMount: refetchUnlessSucceeded`, so mounting its screen does not repeat it. The cost: coming back to Today from another tab does not read again. Window focus, an action or a failure does.
- A User with no Home gets "none" from the Home reads, and that counts as success. Whoever creates a Home must drop those answers (`homeCreated`).
- `/boot` also carries Revenue's sections for a User on the finance allowlist ([backend](backend.md)). The PWA never asks for them.

### Query keys

A key is defined next to its query, never typed inline. A key under `["home", …]` belongs to one Home and is dropped on a leave and on a join. The endpoint is the key's own path unless noted.

| Key | Endpoint | Note |
|---|---|---|
| `["me"]` | `GET /me` | Launch read; `useAuth` joins it |
| `["me","profile"]` | `GET /me/profile` | |
| `["me","onboarding"]` | `GET /me/onboarding` | Launch read |
| `["me","rank"]` | `GET /me/rank` | Launch read. Under `me`: Points follow the User across Homes |
| `["home"]` | `GET /home` | Launch read; `null` is no Home |
| `["home","day-plan"]` | `GET /home/day-plan` | Launch read |
| `["home","insights","current"]` | `GET /home/insights/current` | Launch read |
| `["home","insights","history"]` | `GET /home/insights` | Paged by cursor |
| `["home","chores"]` | `GET /home/chores` | Prefix of the next key, so its writes are `exact` |
| `["home","chores","settings"]` | `GET /home/chores/settings` | |
| `["home","residents"]` | `GET /home/residents` | Launch read; prefix of the next key |
| `["home","residents",id]` | `GET /home/residents/{id}` | |
| `["home","completions",filters]` | `GET /home/completions` | Paged by cursor |
| `["home",homeId,"invite",count]` | `POST /home/invites` | The link being shared. `count` is the number of Residents, so a used link is not shown again |
| `["ranking"]` | `GET /ranking` | |
| `["categories"]` | `GET /categories` | |
| `["demands"]` | `GET /demands` | Launch read |
| `["invites",token]` | `GET /invites/{token}` | Signed out; a dead Invite is data, not a failure |

To add a screen: define the key and `queryOptions` in the domain's `api/queries.ts`, put it under `["home", …]` if it belongs to one Home, read it with `useQuery` and `viewOf`, and add a row here.

### Writes

Most writes answer with the new state, so the writer puts that answer in the cache instead of reading again. It first cancels any read of the same key in flight, so an older answer cannot land after the newer one. *Invalidate* marks an entry stale and reads it again if it is on screen, *remove* drops it, and *reset* empties it and reads it again if it is on screen.

| Action | Cache update |
|---|---|
| Refuse, take or complete a Task; "Plan now" | Write the plan; invalidate the rank and the Residents. After a 409, only write the plan read again. One sent as the page goes is noted for the tab, and the next page reads the plan and the rank again |
| Record a Completion for others; apply voice actions | Once settled, even on failure: invalidate the Day Plan, the rank and the Residents, and for voice the Chores |
| Correct a Completion | Write the caller's own page; invalidate the Day Plan, the rank, the history and the other Residents |
| Create, edit or delete a Chore | Write the list; invalidate it if it was never loaded |
| Create a Home | Remove everything under the Home, then write it |
| Change the Home's settings | Write the Home |
| Leave the Home | Remove everything under it, then write `null` |
| Join a Home | Reset the Home, everything under it and the onboarding position |
| Name or photo | Write `["me"]`; invalidate the Residents, who show them |
| Baseline, Preferences, Restrictions, ratings | Optimistic. A failure puts back only the field it touched |
| Away period | Write the profile after the 204; invalidate the Day Plan and the Residents |
| Nickname | Write `["me"]` and the caller's row after the API confirms; invalidate the Ranking |
| Rank-up moment seen | Raise `seenTier` after the API confirms |
| Dismiss the insight | Write `null`; invalidate the insight history |
| An onboarding step | Write the position the API answers |
| Sign out, or a session the API ends | Clear everything |

A join resets rather than invalidates, because the old Home's data would stay on screen while the new one loads. It does not remove, because a screen left on a removed query has nothing to make it read.

## Navigation

`react-router` (declarative, with no loaders) gives the app real routes, all under one `Guard` ([ADR 0009](../adr/0009-navigate-with-a-bottom-tab-router-and-amend-the-look.md)).

| Route | Screen | Tab bar |
|---|---|---|
| `/`, `/chores`, `/home`, `/me` | Today, Chores, Home, Me | Yes |
| `/home/residents/:id` | A Resident's page | Yes, on Home |
| `/me/insights` | The weekly insights | Yes, on Me |
| `/me/edit`, `/chores/catalog`, `/ranking`, `/ranking/nickname` | Name and photo, the Catalog, the Ranking, the Nickname form | No |
| `/signin`, `/signup`, `/confirm`, `/forgot-password`, `/invite` | Signed out | No |
| `/welcome/<step>` | Onboarding | No |

```mermaid
flowchart TD
    MAIN[main.tsx: Theme, I18n, PendingInviteProvider] --> HP["HealthProvider: one /healthz per app load"]
    HP --> BR[BrowserRouter]
    BR --> AUTH[AuthProvider: useAuth]
    AUTH --> GUARD[Guard: resolveRoute]
    GUARD -->|signed in| SES[SessionProvider: onboarding, usePush, flow flags]
    GUARD -->|render| AL[AuthLayout: signin, signup, confirm, forgot-password, invite]
    GUARD -->|render| WL[WelcomeLayout: /welcome/step]
    GUARD -->|render| SH["Shell: useHome, useRank, RankUpHost, BottomBar, dialogs"]
    SH --> T[Today]
    SH --> C[Chores]
    SH --> H[Home]
    H -->|a Resident's row| R[Resident: /home/residents/:id]
    SH --> M[Me]
    M --> ME["/me/edit"]
    M --> MI["/me/insights"]
    M --> RK["/ranking, /ranking/nickname"]
    C --> CT["/chores/catalog"]
```

- **The guard** is one pure function, `app/logic/resolveRoute.ts`, tested as a table that also proves no redirect loops. In order: wait for the session; a signed-out person reaches only the signed-out screens; a pending Invite goes to Today before onboarding is even read; unfinished onboarding goes to its saved step; the rest renders, and an unknown path goes to Today. When the onboarding read fails it shows "Try again" and never guesses.
- **The wanted path** of a signed-out person lives in router state and is kept only if it is a safe path of this app, so it can never become an open redirect.
- **Where state lives.** `AuthProvider` holds the session. `SessionProvider` holds what must survive the move from onboarding to Today, mounts only while signed in, and vanishes on sign-out. `Shell` mounts the Home, the Residents, the User and the rank once and shares them. The data itself is in the query cache.
- **Focus.** Declarative routing does not announce a change, so the Shell moves focus to the new page's heading.
- **Dialogs over Today.** At most one, picked by `dialogToShow`: a pending Invite, then the start choice once the Home has Chores (kept for the User and the Home for a day, or until it is answered, they sign out or leave). Today opens nothing else over itself but the rank-up moment.
- **Going up.** Back links and saves that leave a form go up without pushing history (`shared/navigation/`), so the device's Back never reopens the screen just left.
- **Lazy screens.** Only Today and the signed-out screens are in the first download. Every other screen is its own chunk behind its own `LazyPage`; a boundary shared by two routes would keep the old tab on screen.
- **A chunk that cannot load.** After a deploy CloudFront answers a deleted file with `index.html`, so the import fails. The app reloads once to get the new version; a second failure shows an alert in the screen's place, with the tabs still working.
- **Health.** One `/healthz` check per load feeds a banner, shown only when the API cannot be used. It runs again when the connection returns, and never polls.
- **Offline.** Every chunk is precached, so an installed app opens every screen offline, each with its own offline message; that is checked by hand. An offline start stops at "Try again", because onboarding is read from the API.

## Onboarding

A new User answers five screens before the dashboard: the Home, Baseline, Restrictions, Preferences, and one that installs the app and asks for reminders. Someone who joined by Invite never sees the Home screen.

```mermaid
flowchart TD
    SES[SessionProvider: useOnboarding GET /me/onboarding] --> GUARD[Guard: resolveRoute]
    GUARD -->|loading or failed| MSG[message and Try again, never a guess]
    GUARD -->|done| SHELL[Shell: Today, Chores, Home, Me]
    GUARD -->|any other step| ONB["/welcome/step: Onboarding"]
    ONB --> PUSH[session usePush, shared]
    ONB --> PROF[useProfile, once]
    ONB --> WALK[useWalk: Next calls PUT then navigates, Back navigates]
    ONB -->|home step| CH[OnboardHomeFields, useOnboardHome]
    CH -->|onSaved or onRecovered 409: position done| GUARD
    CH -->|onJoined, a pasted link: recordJoin, homeJoined| GUARD
```

- **Progress lives on the server** (`users.onboarding_step`). On iOS, installing means leaving Safari for an app with its own storage, so nothing on the device would survive.
- **The server stores six steps for five screens:** `install` and `reminders` share the last one.
- **Next waits for the server.** It moves only after the step is saved, raising the stored step and the address together, or the guard would bounce it back. Back never lowers the stored step, and never returns to the Home screen, since the Home exists by then.
- **Permission is asked only on a tap,** never on load.
- Every screen offers "Entrar com outra conta", the only way out in the middle of the walk.

### Baseline levels

The Baseline is picked as Low, Normal or High and saved as points: 4, 8 or 14 of the API's 0 to 20. `profile/logic/baselineLevels.ts` holds the reasons.

## Home

The Shell loads the Home. `HomeGate` wraps Today, Chores, the Home tab and a Resident's page, and shows the wait, a failure or the no-Home screen in their place.

```mermaid
flowchart TD
    SEC[Shell, HomeGate on Today, Chores and Home] --> UH[useHome: GET /home]
    UH -->|none, 404| CREATE[NoHome]
    UH -->|ok| ROW[HomeSettingsRow: Ajustes do lar Sheet]
    UH -->|ok| HIST[HistoryRow: Histórico Sheet, see Residents]
    UH -->|offline or error| RETRY[message and Try again]
    CREATE --> FIELDS[OnboardHomeFields and useOnboardHome, shared with onboarding]
    ROW --> FORM[useHomeSettingsForm: name, Allocation time, timezone]
    FORM -->|undoableChange: PUT /home, Toast with Desfazer| API[api/api.ts]
    CREATE -->|createOrLoad, no Chores| API
    API -->|409 already-resident| LOAD[getHome, then show the existing Home]
    SEC -->|ready| LEAVE[LeaveHome: Bedrock Dialog, useLeaveHome]
    LEAVE -->|leaveHome: DELETE /home/residents/me| API
    LEAVE -->|ok or none| UH
    FORM -->|409, or 404: read again| UH
    LEAVE -->|409: read again| UH
```

- **Any Resident can change the Home's settings.** `PUT /home` replaces every field, so Desfazer sends the whole old Home back.
- **A write names the Home on screen.** A User who moved on another device may leave a screen open, so the settings save and the leave send that Home's id, and the API refuses (409) one that is no longer theirs.
- **Allocation times are quarter hours,** because the Allocator job runs every 15 minutes.
- **Creating a Home that exists** (a 409, from another device or a double tap) loads that Home and says so.
- **Leaving cannot be undone.** The dialog says what is lost and what stays, and tells the last Resident that the Home, its Chores and its history go too. After it, everything cached under the Home is gone.
- **No Home** shows the onboarding Home step's fields under a bar whose "Eu" still reaches Me. While an Invite is pending a missing Home reads as loading: joining is how that person gets one.

## Catalog

The Catalog and its rules are Go code ([backend](backend.md)). The PWA asks the questions and shows the suggestions.

```mermaid
flowchart TD
    CS[ChoresSection] -->|+ then Do Catálogo| PICK[CatalogPage at /chores/catalog: questions, then review]
    PICK -->|the checked Chores| API[api/api.ts: createChore, POST /home/chores]
```

- **Suggestions are advice.** Asking writes nothing. Each checked Chore is then created on its own, and after a partial failure only the unsaved ones stay on the page, so a retry never duplicates one.
- **Names are built here.** The API does not know the language, so it sends a stable `catalogId` and the PWA stores the name in the Resident's language. An unknown id keeps the API's English name.

## Chores

The Chores tab lists the Home's Chores by Category, with a search and Category chips. A row opens a Sheet to edit or delete one, and `/chores?edit=<id>` opens it from elsewhere.

```mermaid
flowchart TD
    HS[Chores tab, HomeGate, Home ready] --> CS[ChoresSection]
    CS --> UC[useChores: categories, demands, GET /home/chores]
    CS --> TOOLS["TabHeader: count, + Menu: Novo afazer, Do Catálogo"]
    CS --> SF[SearchField and Category chips: filter.ts, local state]
    SF --> GR[groups.ts: one List per Category]
    GR --> ITEM["ChoreItem: Bedrock Row asChild button,<br/>ChoreIcon, name, choreRowMeta caption"]
    ITEM -->|tap| SHEET["ChoreForm in a Sheet<br/>(also ?edit=id)"]
    TOOLS -->|Novo afazer| SHEET
    TOOLS -->|Do Catálogo| CAT[CatalogPage at /chores/catalog]
    SHEET --> UF[useChoreForm]
    UF -->|toChoreInput| MAP[form.ts]
    UF -->|createChore or updateChore| API[api/api.ts]
    UF -->|choreSubmit.ts: setResponsible or clearResponsible, ordered around the save| API
    SHEET --> SUG[suggestion.ts: suggestTwoPerson]
    SHEET --> FE[fieldErrors.ts: field.code to message key]
    SHEET -->|⋯ menu: Excluir afazer| DEL["useChores.destroy: held write,<br/>Toast with Desfazer"]
    DEL -->|Toast closes, tab change, page hidden,<br/>or another undoable action| API
```

- **The API validates.** The form sends what was typed and shows the API's error beside each field. Every field code has a message in both catalogs.
- **Who is responsible is a separate call** ([ADR 0025](../adr/0025-responsibility-binds-allocation-not-residents.md)), ordered so that neither fails because of the other: after the save for a new Chore, before it for an edit (`choreSubmit.ts`).
- **Delete asks nothing** and is held for Desfazer. The cache changes only when the server answers.
- **The two-person suggestion** never blocks a save.

## Today (the Day Plan)

Today asks the Resident nothing. A Day Plan is a proposal, and its Tasks are refused, taken or completed.

```mermaid
flowchart TD
    HS["Today tab, HomeGate, Home ready"] --> HD[HomeDay]
    HD --> TH["TabHeader: logo, hidden h1 Hoje, TodayTools"]
    HD --> UD["useDayPlan: GET /home/day-plan, run an action"]
    HD --> HERO["TodayHero: N de M feitas, or what the day is"]
    HERO --> DV["dayView.ts: before, rescue, tasks, all-done, refused, rescue-refused, rest, nothing-proposed, without-you"]
    HD --> TS["TodaySection: labelled by the header"]
    TS --> PV["PlanView: rejected line, empty state, Suas tarefas, Concluídas hoje, Dos outros, Ainda por fazer"]
    PV --> DV
    PV --> TC["TaskCard: Bedrock Home TaskCard, Recusar and Concluir, the ⋯ menu"]
    TC --> AC["actions.ts: actionsFor task and role"]
    TC -->|tap| SH["TaskSheet: why, facts, ⋯ menu, actions"]
    TC -->|"Recusar, Pegar, Concluir"| UD
    PV --> DT["DoneToday: dashed cards with Desfazer"]
    PV --> OL["OthersList and PoolList: compact lists"]
    OL -->|"another Resident's open Task"| OS["OtherTaskSheet: Registrar conclusão, Quem fez?, Salvar"]
    OS --> RC["useRecordCompletion: POST /home/chores/id/completions"]
    UD -->|409| FM["failureMessages.ts: code to message"]
    TC --> CC["choreCategory.ts: tone and icon"]
    TC --> R["reasons.ts: reason id to message key"]
    UD --> API[api/api.ts]
```

- **One swap.** Today shows its skeleton until the Day Plan and the weekly insight have answered, with data or a failure, and then shows everything in one render. The rank is not part of it: its chip has a reserved place in the header.
- **The day has one name.** `dayView` derives from the plan alone what the hero card and the section say: before the plan, rescue, Tasks, all done, refused (checked before the other empty days), rest, nothing proposed, or planned without you.
- **The plan changes only from the server's answer.** Refuse and Complete are drawn over the cached plan while they are held; the cache keeps the server's version. Take is sent at once.
- **A held action is sent before the Home's midnight,** because the server dates it by arrival.
- **A 409 means the screen was stale.** The plan is read again in place and a message says what happened.
- **"Today" is the Home's day,** from the Home's timezone, never the device's.
- **Parsing is lenient where a field explains and strict where it acts.** A missing Category or explanation is left out; a malformed Task fails the plan.
- **"Registrar conclusão"** records another Resident's Task as done, by any Resident, for whoever did it. It has no Desfazer: a mistake is corrected in the history.
- **The explanation** on a Task's Sheet says in words whether the model or a template wrote it.

### Rescue days

The Allocation proposes a long-overdue Task alone on its rescue day ([allocation.md](allocation.md)). The PWA computes none of this. It words two reasons: `rescue_day` on your Task, and `awaiting_rescue` in the pool, where the Task has no Take, but can still be completed from its Sheet.

## Residents

```mermaid
flowchart TD
    LAR[Home tab, Lar group] --> HR[HistoryRow: prefetches page 1]
    HR -->|tap| HS[HistorySheet: Resident, Category and Chore filters]
    HS --> UH[useHistory: infinite query, key home, completions, filters]
    UH -->|"GET /home/completions?before=cursor"| API[api/api.ts]
    HS -->|editable entry| ES[EditCompletionSheet: time and Quem fez]
    ES -->|"undoableChange: only the changed fields"| CC[useCorrectCompletion]
    CC -->|"PATCH /home/completions/id"| API
    CC -->|ok| W[writeMovedCompletion: caller's detail, then Day Plan, rank, history and Residents stale]
    W -.->|read again| UH
```

- **What housemates see:** name, photo, Tier, how many Tasks were done, and Completions. **Never** Points, Energy, Baseline, Preferences, Restrictions, Away dates or an email. Nothing ranks or compares the Residents of a Home.
- **The Day Plan names Residents by id.** The shared list turns an id into a name, and every screen has words for an id it does not hold (still loading, or someone who left).
- **Days and times are the Home's.** Headings count from the date the API answers, never from the device's clock.
- **Any Resident can correct any recent Completion** ([ADR 0031](../adr/0031-any-resident-can-correct-a-completions-time-and-residents.md)): its time, within 30 days, and who did it. Only the changed fields are sent, so correcting the time keeps a Resident who has left. The history is read again, never patched.

## Me

Me opens with the person's row, then the Ranking and the Away period, "how the plan knows you" (Baseline, Preferences, Restrictions, the weekly insights) and the app's rows. Each control saves on its own.

The photo takes three calls, and the current one changes only after the last:

```mermaid
sequenceDiagram
    participant P as PWA
    participant API
    participant S3
    P->>P: crop to a 512px square, WebP or JPEG
    P->>API: POST /me/photo/uploads (type, size)
    API-->>P: key, presigned URL, headers
    P->>S3: PUT the photo, only those headers, no token
    P->>API: PUT /me/photo (key)
    API-->>P: the public photo URL
```

- **Nothing leaves the device until Save.** A retry asks for a new URL, because one lasts five minutes. An upload never confirmed expires by itself.
- **Photo first, then the name.** If the photo fails, the name is not sent.
- **The API judges the name.** The form counts characters as the server does, only to stop a long name early.
- **Away dates** are Home days, and housemates never see them.

## The weekly insight

Once a week the Allocation job writes each Resident a short reading of their past week and one recommendation ([ADR 0041](../adr/0041-the-weekly-insight-sends-names-chore-titles-and-the-readers-own-week-to-the-model.md), [backend](backend.md#the-weekly-insight)). It shows as a card on Today until dismissed, on every device, and stays in the history under Me.

- The texts are the model's: shown as plain text, never as HTML.
- The recommendation is advice, so the card has no button for it.
- Parsing is strict, and a failed read on Today shows nothing.

## Ranks

Points and Tiers ([ADR 0038](../adr/0038-points-follow-the-day-plan-and-settle-after-the-correction-window.md)) and the Ranking ([ADR 0039](../adr/0039-the-global-ranking-is-opt-in-under-a-nickname.md)) are computed by the backend. The PWA words them, and never says a Resident lost anything.

```mermaid
flowchart LR
    BOOT["GET /boot section /me/rank"] --> RQ[("rankQuery: [me, rank]")]
    RQ --> SH["Shell: useRank(hasHome)"]
    SH --> CHIP["TodayTools: RankButton, Bedrock TierChip"]
    CHIP --> SHEET["RankDialog in a Sheet"]
    SH --> UP["RankUpHost: useRankUp, RankUpMoment"]
    UP -->|"played"| SEEN["POST /me/rank/seen"]
    SH --> MEH["MeHeader: TierFrame"]
    ME["Me: RankingEntryRow"] --> RP["/ranking: RankingPage"]
    RP --> NP["/ranking/nickname: NicknamePage"]
    RP --> RKQ[("rankingQuery: [ranking]")]
    NP -->|"PUT or DELETE /me/nickname"| CW["saveNickname, clearNickname"]
    CW --> RKQ
    CW --> MEQ[("meQuery: [me], nickname")]
```

- **The rank-up moment** plays once per Tier, and the server remembers it, not the device. If saving that fails, it plays again on the next launch.
- **The Ranking is opt-in.** A Nickname in `GET /me` is what "joined" means. The form says first what becomes public: the Nickname, the Tier, the Points and the place. Leaving is immediate.
- **A stranger's row holds only those.** The parser drops every other field, so one added to the API cannot reach a screen.

## Invites

The link is `https://<app>/#invite=<token>`. The token is in the *fragment*, the part after `#`, which a browser never sends to a server, so it stays out of every log. It must never move to a query string.

```mermaid
flowchart TD
    START[main.tsx, before BrowserRouter] --> CAP[PendingInviteProvider: captureInvite]
    HASH[hashchange with an Invite token, app running] --> CAP
    CAP -->|store in localStorage homeowner.invite, replaceState strips the fragment| TOK{pending token?}
    TOK -->|signed out| SOI["/invite: SignedOutInvite, GET /invites/token"]
    SOI -->|404, used, expired| DEAD[say so, Continue forgets it]
    SOI -->|valid or lookup failed| FLOW["Criar conta e entrar no lar: /signup<br/>Já tenho login: /signin"]
    TOK -->|signed in| JOIN["JoinInvite dialog over Today: GET /home and GET /invites/token with the session"]
    JOIN -->|404, used, expired| GONE[say so, Continue forgets it]
    JOIN -->|valid, lives in that Home| HERE[say so, Continue forgets it]
    JOIN -->|valid or lookup failed, no Home| BTN[Join this Home]
    JOIN -->|valid or lookup failed, has a Home| WARN[leave warning]
    BTN -->|POST accept, confirmLeave false| ACC[acceptInvite]
    WARN -->|POST accept, confirmLeave true| ACC
    ACC -->|409 leaves current home| WARN
    ACC -->|200| RATE[RatingStep, a page, then the StartChoice dialog]
    ACC -->|409 already_here| NOTE[Toast, said once]
    PASTE[link pasted on the onboarding Home step] -->|Continue: POST accept, confirmLeave false| ACC
```

- **The token is captured above the router,** before the router first reads the address, and kept in `localStorage`: the Cognito email can open a new tab, and the token must survive sign-up and sign-in. It is cleared on a join, when the person already lives in that Home, or when they dismiss it.
- **Signed out, the API says nothing of the Home,** only when the link stops working. Signed in, it adds only whether the caller already lives there, so that Resident is never warned about leaving.
- **Joining never leaves a Home silently.** The warning shows before anything is sent, and the API asks again with a 409 (`confirmLeave`).
- **The API has the last word.** A lookup that fails does not block the join.
- **Sharing** makes a single-use link, reused until it expires or someone joins. A new link stops the old one.

## Voice commands

A Resident taps the microphone on Today and says what they want: create or edit a Chore, take or refuse a Task, or say what was done. The browser recognises the speech, the API proposes actions ([backend](backend.md#voice-commands)), and the PWA applies them through the routes the screens already use ([ADR 0020](../adr/0020-voice-commands-send-chore-titles-and-the-residents-words-behind-a-confirmation.md), [ADR 0035](../adr/0035-voice-actions-may-apply-after-a-visible-timer-amends-0020.md)).

```mermaid
flowchart TD
    TB["TodayTools: voice slot, only if recognitionCtor(window), online and not hidden"] --> MB["MicButton: useVoice().open on the tap"]
    MB --> L["logic/speech.ts listenOnce: Web Speech API, app locale, one utterance"]
    L -->|transcript, at most 500 characters| I["api/api.ts interpret: POST /home/voice/interpret with the conversation as history"]
    I -->|"200 ok or partial, parsed strictly"| C["logic/conversation.ts reply: the answer replaces the pending list"]
    I -->|"nothing_understood, too_many, 429, 503, 502/504, offline"| MSG["VoicePanel message"]
    C --> R["VoicePanel review: remove, pick a Chore, Task or person"]
    R -->|"speak again"| L
    C --> T["logic/timer.ts timerReducer: gated, or running for 3 s plus 1 s per extra action"]
    T -->|"setting, Chore, partial: Aplicar"| A
    T -->|"time is up, or Aplicar agora"| A["logic/apply.ts applyPending + logic/send.ts sendAction"]
    A -->|"one at a time"| EX["createChore, updateChore, takeTask, refuseTask, recordCompletion"]
    EX --> RES["VoicePanel results: done, or the reason in the app's own words"]
    A -->|settled| INV["invalidate chores, day-plan, rank, residents"]
```

- **Privacy.** The audio never reaches Homeowner: it stays with the browser's speech service. Only the transcript is sent. The conversation lives in memory until it is applied or the Sheet closes.
- **The model is not trusted.** An answer outside the closed set of actions is an error. The kind and the ids pick the API call, never a path from the server. Names come only from the Home's Residents, and the model's own words are never shown.
- **What applies by itself.** Task actions and Completions apply when a visible timer ends: 3 seconds, plus 1 for each extra action. A Chore change, a half-understood command or the "Confirm voice actions" setting waits for a tap, and so does an open pick, whose timer starts once it is made. Touching the list pauses the timer; hiding the page or going offline stops it.
- **Actions run one at a time,** after any held write, because the Day Plan locks the Home for each request. One failure does not stop the rest.
- **Where it shows.** Only where the browser has speech recognition (not Firefox) and is online. Safari starts listening only inside the tap.

## Service worker

- **It precaches the build and nothing else.** No API call or sign-in goes through it, so a token or a password can never be cached. Do not add a catch-all route.
- **Writes skip it.** `POST` and `DELETE` go straight to the network, or one sent as the page closes would be lost ([ADR 0029](../adr/0029-undoable-task-and-chore-actions-are-sent-when-their-toast-closes.md)).
- **A new version takes over open pages at once.** A page still running the old one fetches its old chunks from the network, which is why a deploy keeps old files ([infrastructure](infrastructure.md)).
- **Every push shows a notification,** even a broken one, or iOS revokes the subscription.
- **The worker words the pushes it knows** (`day_plan_ready`, `weekly_insight`) in the device's language, because the server has no language per User. The text is generic: no names, Tasks or insight text, since it can show on a locked phone. Any other push shows as sent. Bill reminders go to [Revenue](revenue.md).
- **Tapping one** opens its `url`, always a path of this app.
- **The subscription** is renewed on every launch, after the first screen has settled, unless the Resident turned reminders off on that device. Signing out removes it from the browser and the server, for that device only, and the next sign-in makes it again. Push is best effort ([ADR 0005](../adr/0005-ship-a-react-pwa-not-a-native-app.md)).
