# System context and containers

Related: [ADR 0002](../adr/0002-mirror-the-work-stack.md), [ADR 0005](../adr/0005-ship-a-react-pwa-not-a-native-app.md), [ADR 0023](../adr/0023-move-finances-into-a-second-installable-app-named-revenue.md), [ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md). Terms: **Resident**, **Home**, **Allocation**, **Day Plan** in [GLOSSARY.md](../../GLOSSARY.md).

## Context

There are three front ends. Residents use the Homeowner PWA for the housework. A User on the finance allowlist also uses Revenue, a second installable app, for their own money and their Pantry. The maintainer uses the admin dashboard to see how the system is doing. All three talk to the same backend: one API, one Cognito user pool and app client, one Postgres database.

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

A container here is a piece that runs separately. All of them are built. [Bedrock](bedrock.md) is not one: it is a component library the PWA and Revenue are built on, and nothing runs from it on its own.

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

| Container | What it is, and the rule to know |
|---|---|
| React PWA | The app for the housework, in `web/` ([the PWA](web.md)). Its service worker has no runtime caching, so it never sees tokens or passwords |
| Revenue app | The finance app, in `revenue/` ([Revenue](revenue.md)). Same API, accounts and User row as the PWA. The finance allowlist, not the account, decides access ([ADR 0034](../adr/0034-revenue-offers-sign-up-into-the-shared-pool-amends-0023.md)) |
| Admin app | The maintainer's app, in `admin/`, one per environment ([admin](admin.md)). It calls only `/admin/` routes, and the control is the API's 403 for anyone outside the `super-admin` group |
| Go API | One HTTP server ([backend](backend.md)): Docker locally, Lambda behind API Gateway on AWS. Every route needs a Cognito ID token, except `/healthz`, the VAPID public key and looking up an Invite by its token |
| Allocation job | The API's binary run as `api events` in a second Lambda, every 15 minutes ([ADR 0008](../adr/0008-scheduled-jobs-run-as-a-second-lambda-from-the-api-image.md)). It plans each due Home once a day, then writes the texts and sends the pushes, best effort ([Daily Allocation](allocation.md)) |
| Finance sync job | The same binary run as `api finance-events` in a third Lambda, every hour. It imports each allowlisted User's banks from Pluggy, then sends the Bill reminders ([backend](backend.md)) |
| Postgres | Docker Compose locally, a Neon branch per environment on AWS |
| Cognito | One user pool and app client for the three front ends, each calling it directly. The API checks the ID token against the pool's public keys and never sees a password |
| Pluggy | The Open Finance aggregator. It is called with the User's own credentials, stored encrypted and opened only in memory ([ADR 0019](../adr/0019-take-bank-data-from-pluggy-with-per-user-credentials-encrypted-by-the-app.md)) |
| Pluggy Connect script | A third-party script Revenue loads only when a User connects a bank. It runs in Revenue's origin, so the exact URL and `integrity` hash are the guard |
| Anthropic API | Writes texts, sorts merchants, reads commands and photos, and answers questions. It never plans. Every use has a limit on its calls. The explanations, the insight and the Categorizer share one switch, voice has another, and all need an API key |
| SEFAZ consultation | The state tax authority's public receipt pages ([ADR 0026](../adr/0026-read-grocery-receipts-from-sefaz-with-an-ai-read-photo-as-a-confirmed-fallback.md)). The host comes from a fixed table in Go (`nfce.Hosts`, only Ceará today), so a URL a User types or scans is never fetched, and a redirect to another host is refused |
| Browser speech recognition | Turns a voice command into text. The audio goes only to the browser's own speech service; only the text reaches the API, which neither stores nor logs it |
| S3 photo bucket | A private bucket ([ADR 0012](../adr/0012-serve-resident-photos-from-a-private-bucket-through-the-web-cloudfront.md)). The browser uploads to a URL the API signs for five minutes, for one type and exact size. The API then checks the file's first bytes before it copies it to its public key |
| Web Push | Best effort, at most once ([ADR 0005](../adr/0005-ship-a-react-pwa-not-a-native-app.md)). Each device is registered for one app, and only gets that app's pushes. No push carries a name, a title, an amount or insight text |

CORS (cross-origin resource sharing) is how the API tells a browser which origins may call it: its own environment's three front ends, from `CORS_ALLOWED_ORIGINS`. **CORS is not access control.** The `super-admin` check protects the admin routes and the finance allowlist the finance routes.

## What leaves for the model

Two uses send no names, titles or user text:

- **The Day Plan explanations** send opaque ids, numbers and fixed vocabulary: one call per planned Home a day, under a daily cap per Home.
- **The Categorizer** sends merchant keys: the letters of a bank description, up to 100 in a call, at most 10 calls per User a day. Never an amount, date, account or id, and never a key that holds PIX, TED, DOC or a TRANSF word, because those can hold a person's name.

Four uses send more, each with its own ADR. Read the ADR's lists before changing what one sends.

### The weekly insight

([ADR 0041](../adr/0041-the-weekly-insight-sends-names-chore-titles-and-the-readers-own-week-to-the-model.md); `insight.Facts` is exactly what is sent.)

```mermaid
flowchart LR
    DB[("Postgres: the reader's Home and week")] -->|"insight.Facts: names, Chore titles, the reader's own Energy, Restrictions, points earned and tiers, counts; no ids"| J["Allocation job, one call per Resident each Monday"]
    J -->|"Messages API call"| A["Anthropic API"]
    A -->|"summary and one recommendation, en-US and pt-BR"| J
    J -->|"validated text"| W[("weekly_insights, read only by that Resident")]
```

- **Sent**, one call a week about one Resident:
  - the display names of the reader and their housemates, and the week's dates;
  - the titles and Categories of the Chores done, left in the pool or left open, and the titles of the refused ones, per Home and never as who refused;
  - for each Resident, the Tasks and Effort done; for the reader only, the Tasks proposed and taken;
  - the reader's own Energy, lasting Restrictions, points gained and tiers. Never a loss of points.
- **Never sent:** emails, photos, Preferences, nicknames, row ids, a housemate's Restrictions, Energy or points, Finances, the Pantry, or anything of another Home.
- **Kept:** the checked text, read only by that Resident and deleted with them. The prompt is never stored or logged. The push that announces the insight carries no text.

### Voice commands

([ADR 0020](../adr/0020-voice-commands-send-chore-titles-and-the-residents-words-behind-a-confirmation.md), amended by [ADR 0035](../adr/0035-voice-actions-may-apply-after-a-visible-timer-amends-0020.md); [how the prompt is built](backend.md#voice-commands).)

- **Sent**, only when a Resident speaks and only for their own Home: what they said (at most 500 characters), today's date, the Residents (id and display name), the Chores with their settings, today's open Tasks and how each relates to the speaker, and up to 4 earlier turns of the conversation.
- **Never sent:** emails, Energy, Restrictions, Preferences, who holds a Task, past Completions, or anything of another Home.
- **Kept:** nothing. Transcripts are neither stored nor logged; the database holds a daily count and rows of numbers.
- **Limit:** 20 calls per Resident a day.

### Receipt photos

([ADR 0026](../adr/0026-read-grocery-receipts-from-sefaz-with-an-ai-read-photo-as-a-confirmed-fallback.md).)

- **Sent**, only when a User takes a photo of a receipt: that one photo, at most 1.5 MB. The answer's schema has no field for the consumer's CPF (tax number), so it is not asked for.
- **Kept:** not the photo, which is never stored or logged. The receipt is saved only after the User confirms the draft.
- **Limit:** 10 photos per User a day.

### The finance chat

The widest one, and the only place the model sees a User's amounts, dates and descriptions ([ADR 0027](../adr/0027-the-finance-chat-sends-a-users-own-finances-to-the-model-through-read-only-tools.md); [how the API enforces it](backend.md#the-finance-chat)).

- **Sent**, only for a User on the allowlist who asks: their own Transactions, the names of their Sources, Bills, Goals and Investments, their Notes, and the conversation, through read-only tools scoped to the token's User.
- **Never sent:** transfer descriptions and Manual card names (fixed labels go instead), row ids, credentials and bank connections, the Pantry, or anything of another User or of a Home.
- **Kept:** nothing. Questions, answers and tool results are neither stored nor logged; the database holds a daily count and rows of numbers.
- **Limits:** 20 questions per User a day, with at most 4 tool rounds and 20 seconds each.
