# System context and containers

Related: [ADR 0027](../adr/0027-the-finance-chat-sends-a-users-own-finances-to-the-model-through-read-only-tools.md) (what the finance chat sends the model), [ADR 0002](../adr/0002-mirror-the-work-stack.md), [ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md), [ADR 0005](../adr/0005-ship-a-react-pwa-not-a-native-app.md), [ADR 0023](../adr/0023-move-finances-into-a-second-installable-app-named-revenue.md). Terms: **Resident**, **Home**, **Allocation**, **Day Plan** in [GLOSSARY.md](../../GLOSSARY.md).

## Context

There are three front ends. Residents use the Homeowner PWA for the housework. A User on the finance allowlist also uses Revenue, a second installable app, for their own money and their Pantry. The maintainer uses the admin dashboard to see how the system is doing. All three talk to the same backend (one API, one Cognito user pool and app client, one Postgres database), which depends on a few outside services. Dashed lines are planned.

```mermaid
flowchart LR
    R([Resident])
    U([User on the finance allowlist])
    MT([Maintainer])
    S[Homeowner system]
    N[(Neon Postgres)]
    C[Cognito]
    A[Anthropic API]
    P[Web Push services]
    B[(S3 photo bucket)]
    PL[Pluggy, Open Finance]
    SF[SEFAZ NFC-e consultation pages]

    R -->|"uses the PWA on phone"| S
    U -->|"uses Revenue, phone or desktop"| S
    S -->|"accounts and balances, transactions, card bills and Investments, with the User's own credentials (Revenue)"| PL
    MT -->|"reads usage, AI cost and flow, on desktop"| S
    S -->|presign, check, promote photos| B
    S --> N
    S -->|sign-in| C
    S -->|"NFC-e receipts by access key, for the Pantry (Revenue)"| SF
    S -->|"LLM calls: Day Plan explanations, weekly insights, categories, voice commands, receipt photos, the finance chat"| A
    S -->|Web Push| P
    P -->|"notification: Day Plan ready and weekly insight ready to the PWA"| R
    P -->|"notification: Bill reminders to Revenue"| U
```

## Containers

A container here is a separately running piece. The PWA, the admin app, the Revenue app, the API, the Allocation job, the finance sync job and Postgres run today; Cognito is an AWS-managed service. [Bedrock](bedrock.md), in `bedrock/`, is a shared component library that Revenue and the PWA are built on, not a container: nothing runs or is deployed from it on its own.

```mermaid
flowchart LR
    R([Resident])
    MT([Maintainer])
    PWA["React PWA, web/"]
    API["Go API, backend/cmd/api"]
    DB[("Postgres: Docker locally, Neon on AWS")]
    ALLOC["Allocation job, backend/cmd/api events"]
    COG["Cognito user pool"]
    LLM["Anthropic API"]
    PUSH["Browser push services"]
    S3["S3 photo bucket"]
    PLUGGY["Pluggy API (api.pluggy.ai)"]
    PCDN["Pluggy Connect script (cdn.pluggy.ai)"]

    API -->|"HTTPS JSON, X-API-KEY: POST /auth, /connect_token, GET /items/{id}, /accounts"| PLUGGY
    R --> PWA
    PWA -->|HTTPS JSON + CORS| API
    API -->|pgx| DB
    API -->|Web Push, VAPID| PUSH
    API -->|presign, head, copy, delete| S3
    API -->|"interpret a voice command as tool calls, when switched on; read a receipt photo and answer a finance chat question with read-only tools, when a key is set"| LLM
    SEFAZ["SEFAZ NFC-e consultation (one fixed host per state; Ceará today)"]
    API -->|"POST the access key, plain HTTP, 10 s timeout, 1 MB cap"| SEFAZ
    PWA -->|presigned PUT| S3
    SPEECH["Browser speech recognition (Web Speech API)"]
    PWA -->|"microphone audio, voice commands only"| SPEECH
    ADMIN["Admin app, admin/, one per environment"]
    MT --> ADMIN
    ADMIN -->|"HTTPS JSON + CORS, /admin/ routes"| API
    ADMIN -->|sign in| COG
    REV["Revenue app, revenue/"]
    U([User on the finance allowlist])
    U --> REV
    REV -->|"HTTPS JSON + CORS, /me/finance (Pantry included) and /push routes"| API
    REV -->|"sign up, sign in, forgot password"| COG
    REV -->|"script, loaded on the tap, pinned by SRI"| PCDN
    PUSH --> REV
    PUSH --> PWA
    PWA -->|sign up, sign in| COG
    API -->|fetch signing keys| COG
    ALLOC -->|pgx| DB
    ALLOC -->|"explain the plan and write weekly insights, when switched on"| LLM
    ALLOC -->|Web Push, VAPID| PUSH
    FSYNC["Finance sync job, backend/cmd/api finance-events"]
    FSYNC -->|pgx| DB
    FSYNC -->|"POST /auth, GET /items/{id}, /accounts (balances, limits), /v2/transactions, /bills, /investments"| PLUGGY
    FSYNC -->|"Categorizer, when a key is set"| LLM
    FSYNC -->|"Web Push, Bill reminders, Revenue devices only"| PUSH
```

| Container | Status | Notes |
|---|---|---|
| React PWA | Built (skeleton) | See [The React PWA](web.md). It is shown in en-US or pt-BR, chosen from the Language setting, kept on the device, or from the browser language until one is chosen. It is built on [Bedrock](bedrock.md) (its tokens, Tailwind theme and components), and Me's "Aparência e idioma" row holds the appearance choice (System, Light or Dark) and the language, kept on the device; the sign-in and onboarding screens follow what is stored or the device's own setting. It uses `react-router` for four bottom tabs (Today, Chores, Home, Me), full-screen sign-in and onboarding routes, and a route guard (see [The React PWA](web.md#navigation)). The code is organised by domain module, with domain-free code in `web/src/shared/` ([ADR 0010](../adr/0010-organise-the-pwa-by-domain-module.md)); `domains/auth/components/PasswordField` is the password input with a Show password toggle, used on sign-in, sign-up and forgot password. Vite + `vite-plugin-pwa`. It has a manifest (standalone display) and a precaching service worker. A slim banner shows the API's `/healthz` status only when it is unavailable or unreachable. Its screens cover sign-up, email confirmation and sign-in, and, once signed in, the email from `GET /me`, a Sign out button and the reminders controls. It reads `VITE_API_BASE_URL`, `VITE_COGNITO_REGION` and `VITE_COGNITO_CLIENT_ID` at build time, plus `VITE_PASSWORD_POLICY` (the pool's password rules as JSON). The pure module `shared/auth/passwordPolicy.ts` at the repository root (shared with Revenue) parses that value and evaluates a password against it; `config.ts` fails the build and the app at startup if it is missing or malformed, and the sign-up password rules checklist (`domains/auth/components/PasswordRules`, announced through a debounced polite live region), its minimum length and the refused-password text are all derived from it. Sign-in never applies the policy, and Cognito stays the authority. The password policy comes from Terraform (the user pool is the one place the rules are written) through the deploy into the build, with no runtime fetch; see [Infrastructure](infrastructure.md). The `domains/auth/` folder calls the Cognito public API with `fetch` (no SDK) through `shared/auth/cognito.ts`, the module it shares with Revenue, and keeps the ID and refresh tokens in `localStorage`; the one Axios client, `authedRequest` in `domains/auth/api/client.ts` ([ADR 0013](../adr/0013-own-server-state-with-tanstack-query-over-one-axios-client.md); server state is cached with TanStack Query, see [Data layer](web.md#data-layer)), adds the ID token as a bearer header, refreshes it shortly before it expires, and on a 401 refreshes and retries once, signing the person out only when Cognito rejects the refresh token or a fresh token is still refused. The service worker has no runtime caching, so it never sees tokens or passwords. |
| Admin app | Built | The maintainer's own React app in `admin/`, one build and one CloudFront distribution per environment ([ADR 0017](../adr/0017-operate-through-a-separate-admin-app-per-environment.md)): desktop-first, English only, no service worker, manifest or push. It signs in against the same Cognito pool and app client as the PWA, calls only the API's `/admin/` routes (`GET /admin/me` first, and the server's 403 for anyone outside the `super-admin` Cognito group is the real control), and shows the environment on every page, with a link to switch to the other one. It shares no code or tokens with the PWA: its tokens are its own (`admin/src/tokens.css`). Three pages: Overview, AI usage and Flow. See [The admin dashboard](admin.md). |
| Go API | Built (skeleton) | One HTTP server: `GET /healthz`, `GET /me`, `PUT /me/name`, the Home, `GET /home/residents`, Chores, Tasks and profile routes, `GET /home/day-plan` and the `/push/*` routes and the `/me/photo` routes (`POST /me/photo/uploads`, `PUT /me/photo`, `DELETE /me/photo`), the `/me/finance` route group (only for Users on the finance allowlist, 403 for everyone else; it calls Pluggy, the external Open Finance aggregator, through `internal/pluggy` with the User's own credentials, opened in memory only. The base URL is `PLUGGY_BASE_URL`; tests replay a sandbox capture and never call Pluggy), the Pantry's `/me/finance/pantry` routes inside that group, behind the same allowlist (items, ran out, the Shopping list, and receipts read from SEFAZ through `internal/nfce` or from a photo through the Anthropic API; see [the Pantry](backend.md#the-pantry)), `POST /me/finance/chat` inside that group (answers a question about the caller's own Finances through the model and read-only tools; `503` without an Anthropic key, see [The finance chat](backend.md#the-finance-chat)), `POST /home/voice/interpret` and `GET /home/voice` (turns a spoken command's transcript into proposed actions, each a request to an existing route that the PWA sends when its visible timer ends or the Resident confirms, and says how many voice calls are left today; `503` while `VOICE_ENABLED` is off, see [Voice commands](backend.md#voice-commands)), and the read-only `/admin/` routes for the admin app (`/admin/me`, `/admin/overview`, `/admin/ai`, `/admin/flow`), which need a token in the `super-admin` Cognito group. Routes other than `/healthz` and the VAPID key need a Cognito ID token. Runs in Docker locally and on Lambda behind API Gateway in staging and production (see [Infrastructure](infrastructure.md)). |
| Revenue app | Built | The finance app in `revenue/`, on [Bedrock](bedrock.md), with its own build, CloudFront distribution, manifest and service worker, installable on its own ([ADR 0023](../adr/0023-move-finances-into-a-second-installable-app-named-revenue.md)). Finances lives only here: the PWA no longer has it. It uses the same API, the same Cognito user pool and app client (its own screens for sign-up, forgot password and sign-in, over the same `shared/auth/cognito.ts` as the PWA; the allowlist, not the account, decides access, [ADR 0034](../adr/0034-revenue-offers-sign-up-into-the-shared-pool-amends-0023.md)) and so the same Postgres database and User row as the PWA. It mounts only after `GET /me/finance` answers 200, calls the `/me/finance` routes (the Pantry's `/me/finance/pantry` routes included) and the `/push` routes, loads the Pluggy Connect script to connect banks, opens the rear camera to scan a receipt's QR code (decoded in the page by `jsqr`; no frame leaves the device) and posts a downsized receipt photo for the photo fallback, and registers its devices with `app: "revenue"` so Bill reminders reach it. See [Revenue](revenue.md). |
| Postgres | Built | Postgres 16 in Docker Compose locally; a Neon branch per environment in staging and production. |
| Allocation job | Built | The same binary run as `api events` in a second Lambda, started every 15 minutes by EventBridge; it plans each due Home once a day with the baseline allocator, the only one ([ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md)). After planning, the same tick has the LLM write each planned Home's Day Plan explanations (one call per Home, best effort) and the weekly insights that are due, when `LLM_EXPLAINER_ENABLED` is on, then sends the Day Plan ready push and, for each insight it stored, the weekly insight ready push, best effort. On staging, a manual GitHub workflow (`replan-staging.yml`) invokes it to replan one Home; the API does not. See [Daily Allocation](allocation.md) and [ADR 0008](../adr/0008-scheduled-jobs-run-as-a-second-lambda-from-the-api-image.md). |
| Cognito | Built | Sign-up, email confirmation and sign-in. One user pool and one app client serve all three front ends, each calling Cognito directly: the PWA (sign-up, sign-in, forgot password), the admin app (sign-in only) and Revenue (sign-up, sign-in, forgot password). The API verifies the ID token's signature against the pool's public keys; it never sees a password. |
| Finance sync job | Built | The same binary run as `api finance-events` in a third Lambda, started every hour by EventBridge; it imports an allowlisted User's last 12 months of Transactions from Pluggy in resumable monthly windows, then refreshes each User once a day. For each Item it also stores the bank connection status, each account's balance for the day (the history Net worth reads), each card's credit limit, every card's bills from Pluggy `GET /bills`, so a closed bill takes the bank's total ([ADR 0021](../adr/0021-a-closed-card-bill-takes-the-banks-total.md); a connector without `/bills` is logged and skipped, and that card keeps the computed bill), and the Item's Investments from `GET /investments`. After the sync, the same run sends the Bill reminders to the User's Revenue devices. See [the Transaction sync](backend.md) and [ADR 0008](../adr/0008-scheduled-jobs-run-as-a-second-lambda-from-the-api-image.md). |
| Pluggy Connect script | Built | A third-party script Revenue adds to the page only when a User taps Connect banks (on Sources or in Onboarding), from the exact URL and with the `integrity` hash of [ADR 0019](../adr/0019-take-bank-data-from-pluggy-with-per-user-credentials-encrypted-by-the-app.md), `crossorigin="anonymous"` (`revenue/src/domains/sources/logic/pluggyConnect.ts`). It runs in Revenue's origin, so the pin is the guard. The widget it opens talks to Pluggy and hands Revenue an item id, which Revenue registers with the API. See [Revenue](revenue.md). |
| Anthropic API | Built (explanations, weekly insights, Categorizer, voice commands, receipt photos, finance chat) | Called from the Allocation job, the finance sync job and, for voice commands, receipt photos and the finance chat, the API. It never plans: the LLM allocator was removed ([ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md)). The Day Plan explanations: one Messages API call per planned Home per day from the Allocation job, after planning, Claude Haiku 5.5 through the official Go SDK with structured output, off unless `LLM_EXPLAINER_ENABLED` is on per environment, key in SSM, under a per-Home daily cap (3 by default). For the explanations only opaque ids, numbers and fixed vocabulary are sent, never names or Chore titles. The weekly insight, behind the same switch, is the fifth exception: one call per Resident each Monday from the Allocation job, with names, Chore titles and the reader's own week ([ADR 0041](../adr/0041-the-weekly-insight-sends-names-chore-titles-and-the-readers-own-week-to-the-model.md); see [What leaves for the model](#what-leaves-for-the-model) below). The finance sync also uses it as the Categorizer: batches of up to 100 normalised bank merchant keys (letters only; never an amount, date, account or id; never keys starting PIX, TED, DOC or TRANSF), answered as an index and one of 13 category ids, at most 10 calls per User per day. Voice commands are the first exception to "no titles or user text" ([ADR 0020](../adr/0020-voice-commands-send-chore-titles-and-the-residents-words-behind-a-confirmation.md), amended by [ADR 0035](../adr/0035-voice-actions-may-apply-after-a-visible-timer-amends-0020.md)): the API Lambda sends the transcript, today's date and weekday in the Home's zone, the Home's Residents (id and display name, never the email), the caller's own Home's Chore titles, today's open Tasks by their relation to the caller and up to 4 earlier turns of the same conversation, with six tools and a forced tool call, at most 20 calls per Resident per day, through the same client, model and key; never Energy, Restrictions, Preferences, emails or another Home. Task actions and Completions apply in the PWA when a visible timer ends, unless the Resident cancels or a gate asks for Confirm; a Chore create or edit always waits for Confirm. Switched on per environment by `VOICE_ENABLED` (staging only for now). Receipt photos are the second ([ADR 0026](../adr/0026-read-grocery-receipts-from-sefaz-with-an-ai-read-photo-as-a-confirmed-fallback.md), which counts them as the third exception to the models' blindness, after the Categorizer and voice): when SEFAZ cannot be read, a User may send a photo of a grocery receipt, which the API Lambda passes as one JPEG of at most 1.5 MB, with a strict JSON Schema (store, CNPJ, optional access key, date, total and lines; no field for the consumer's CPF), at most 10 calls per User per day (São Paulo date, `finance_pantry_photo_calls`) and a 20 second limit per call, through the same client, model and key. The photo is never stored or logged; the answer is validated in Go and nothing is saved until the User confirms the draft in Revenue. On whenever the API has an Anthropic key, not behind `VOICE_ENABLED`. The finance chat is the fourth exception, and the only place the model sees a User's amounts, dates and descriptions: see [What leaves for the model](#what-leaves-for-the-model) below. |
| SEFAZ NFC-e consultation | Built (Ceará only) | The state tax authorities' public pages that show an NFC-e (a consumer receipt) by its 44-digit access key, free and unauthenticated ([ADR 0026](../adr/0026-read-grocery-receipts-from-sefaz-with-an-ai-read-photo-as-a-confirmed-fallback.md)). Only the API Lambda calls it, through `internal/nfce`, when a User adds a receipt to the Pantry. The host comes from a fixed table in Go keyed by the state code in the key's first two digits (`nfce.Hosts`; today only Ceará, `23`, over plain HTTP because Go does not trust its ICP-Brasil certificate chain), so a URL the User types or scans is never fetched as given; a redirect to another host is refused. A state not in the table answers `422 unsupported_state`, and an unreachable or changed page `502 sefaz_unavailable`, after which Revenue offers the photo. Tests run the real adapter against a fake server replaying a captured page (`nfcetest`) and never call SEFAZ. |
| Browser speech recognition | Built (voice commands) | The browser's own Web Speech API (`SpeechRecognition`, or `webkitSpeechRecognition` in Safari), in the app's locale. The audio goes only to the browser's own speech service; only the transcript reaches our API, and it is neither stored nor logged. Where the browser has none (Firefox) the microphone button is not shown. See [Voice commands](web.md#voice-commands). |
| S3 photo bucket | Built (API side; the bucket is [#230](https://github.com/AbnerWillclefy/Homeowner/issues/230)) | A private bucket for User photos, reached through the API's `photos.ObjectStore` adapter (`PHOTOS_BUCKET`, `PHOTOS_BASE_URL`; both or neither, and the photo routes answer 503 when off). The API signs a 5-minute presigned PUT that binds the type (WebP or JPEG) and exact size (up to 512 KB) to a `pending/<user id>/...` key; the browser uploads straight to the bucket; the API then checks the object (size, type, magic bytes), copies it to a public `avatars/...` key and stores that key on the User. The role that signs must itself hold `s3:PutObject`; the API role holds `s3:ListBucket` on the bucket, so S3 answers 404 (not 403) for a missing key and only a 404 is treated as not found. |
| Web Push | Built | Standard Web Push sent from Go with VAPID keys (private key in SSM), best-effort ([ADR 0005](../adr/0005-ship-a-react-pwa-not-a-native-app.md)). The API stores one subscription per device, owned by a signed-in User, and can send a test notification. Each subscription records the app it was made in (`push_subscriptions.app`, `homeowner` or `revenue`). The Allocation job sends the Day Plan ready and weekly insight ready notifications to every PWA device of the Resident's User (neither carries names, titles or insight text), and the finance sync job sends Bill reminders to the User's Revenue devices only, each with a `kind` that app's service worker words in the device language; sends are at most once and a failure never affects Allocation or the sync. |

## What leaves for the model

The Day Plan explanations send the model only ids, numbers and fixed vocabulary. Five exceptions send more: the Categorizer (merchant keys only), voice commands ([ADR 0020](../adr/0020-voice-commands-send-chore-titles-and-the-residents-words-behind-a-confirmation.md), amended by [ADR 0035](../adr/0035-voice-actions-may-apply-after-a-visible-timer-amends-0020.md)), receipt photos ([ADR 0026](../adr/0026-read-grocery-receipts-from-sefaz-with-an-ai-read-photo-as-a-confirmed-fallback.md)), the finance chat ([ADR 0027](../adr/0027-the-finance-chat-sends-a-users-own-finances-to-the-model-through-read-only-tools.md)), the widest, and the weekly insight ([ADR 0041](../adr/0041-the-weekly-insight-sends-names-chore-titles-and-the-readers-own-week-to-the-model.md)).

The weekly insight, in short (the ADR holds the lists; `insight.Facts` in `backend/internal/insight/insight.go` is what is sent, and [Daily Allocation](allocation.md) shows when):

```mermaid
flowchart LR
    DB[("Postgres: the reader's Home and week")] -->|"insight.Facts: names, Chore titles, the reader's own Energy, Restrictions, points earned and tiers, counts; no ids"| J["Allocation job, one call per Resident each Monday"]
    J -->|"Messages API call"| A["Anthropic API"]
    A -->|"summary and one recommendation, en-US and pt-BR"| J
    J -->|"validated text"| W[("weekly_insights, read only by that Resident")]
```

- **Sent**, once a week for each Resident who was in a day's plan or named on a Completion in the week, in one call about that Resident only:
  - the reader's display name and their housemates' display names (null when unset);
  - the week's dates in the Home's time zone;
  - for the Home: the titles and Categories of the Chores done, pooled or left open in the week, and the titles of the Chores refused in the week. A refusal is recorded per Task with no Resident (`reasons.refuse`), so refusals are sent per Home, never as who refused;
  - for each Resident: Tasks proposed (kept), taken from the pool, done, and Effort done (the code sends taken and proposed for the reader only, done and Effort done for everyone);
  - the reader's own Energy for each day, as the Day Plan used it;
  - the reader's own lasting Restrictions: Demand level (`user_demand_restrictions`, as the Demand's fixed name) and Chore level (`resident_chore_restrictions`, as the Chore title). Day-only Restrictions from a Check-in are not sent.

  - the reader's own ranks (`Reader.Ranks`, #1182): the points the week's days added (gains only, never a loss), and their tier at the end of the day before the week and at its end (`bronze` to `diamond`). Left out when they have no ranks history. The model is told to mention a climb in an encouraging way and never as a loss or a comparison.

  That is only the reader's own Restrictions, Energy, points and tiers, never a housemate's, and no nickname. The ADR also allows the reader's own Check-in levels (removed by #1157, never sent); the job does not send them.
- **Never sent:** emails, photos, Preferences, any housemate's Restrictions, Energy or Check-ins, Finances or Pantry data, anything from another Home, and no row ids. Each call is about one Resident, so the answer needs no id to match.
- **What is kept:** the validated text, in both locales, in `weekly_insights`, deleted with the Resident. The prompt is never stored or logged. `llm_call_events` gets rows with `service = 'insight'` holding ids, numbers and fixed vocabulary only.
- **Shown** only to that Resident, on Today and in Me's weekly insights ([backend](backend.md#the-weekly-insight), [web](web.md#the-weekly-insight)); the push that announces it carries no text.

Voice commands, in short ([ADR 0035](../adr/0035-voice-actions-may-apply-after-a-visible-timer-amends-0020.md) holds the lists; [Voice commands](backend.md#voice-commands) shows how the API builds the prompt):

- **Sent**, only when a Resident speaks a command and only for their own Home: what they said (at most 500 characters), today's date and weekday in the Home's zone, the Home's Residents (id, display name or null, and which one is speaking), the Home's Chores (title and settings), today's open Tasks (ids, people and their relation to the speaker), and up to 4 earlier turns since the last apply (each transcript and its pending actions, as ids, days and people, and for a Chore create or edit its validated body, name included).
- **Never sent:** emails, Energy, Restrictions, Preferences, who holds a Task, past Completions, and anything of another Home. The audio stays with the browser's speech service.
- **Nothing is kept:** the conversation lives in the browser until it is applied or the Sheet closes; transcripts are neither stored nor logged. The database holds a daily count (`voice_calls`) and number-only `llm_call_events` rows.

The finance chat, in short (the ADR holds the exact "Sent" and "Never sent" lists, so read it before changing a tool):

- **Sent**, only for a User on the finance allowlist who asks: their own Transactions (descriptions, amounts, dates, Spending Categories), the names of their Sources, Bills, Goals and Investments as typed, their Notes, and the conversation, through read-only tools scoped to the token's User.
- **Never sent:** transfer descriptions and Manual card names (fixed labels go instead), row ids, credentials and bank connections, the Pantry, and anything of another User or of a Home.
- **Nothing is kept:** the conversation lives in the browser; questions, answers and tool results are neither stored nor logged. The database holds a daily count (`finance_chat_calls`) and number-only `llm_call_events` rows.
- **Limits per User:** 20 questions a São Paulo day, at most 4 tool rounds and 20 seconds a question.

How the API enforces this is in [The finance chat](backend.md#the-finance-chat).

CORS (cross-origin resource sharing) is how the API tells the browser that the PWA's origin, and its own environment's admin and Revenue origins, may call it. The allowed origins come from `CORS_ALLOWED_ORIGINS`. CORS is not access control: the admin routes are protected by the `super-admin` check and the finance routes by the finance allowlist, not by the origin list.
