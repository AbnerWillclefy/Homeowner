# Development reference

Day-to-day commands for working on the code: tests, migrations, builds and configuration.
To get the whole app running from a fresh clone, start with
[Run everything locally](../README.md#run-everything-locally) in the README.

## Backend

The Go module is in `backend/`.

### Run locally

```sh
docker compose up
curl localhost:8080/healthz   # {"status":"ok"}
```

Compose starts Postgres 16 and the API; the API migrates on start
(`MIGRATE_ON_START=true`, set in Compose only). No `.env` is needed.

### Tests

```sh
docker compose up -d db
cd backend
go vet ./...
go run github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.16.0 run ./...
go test -race ./...
```

The lint command checks formatting (`gofmt`) and a small set of linters, configured in `backend/.golangci.yml`. `backend-test` runs the same command. The version is pinned here and in `.github/workflows/backend-test.yml`: change both together when you bump it. Suppress a hit with `//nolint:<linter> // <why>` on the reported line; a suppression with no reason, with no linter named, or that silences nothing fails.

Tests use `TEST_DATABASE_URL` (default
`postgres://postgres:postgres@localhost:5432/postgres?sslmode=disable`). They
fail loudly if Postgres is unreachable. Each API test gets its own database
cloned from a migrated template. The harness pins the test databases and the
test process to UTC, so the host time zone does not matter.

A native Postgres on port 5432 (for example Homebrew's) takes `127.0.0.1:5432`
before Docker's published port, so `localhost` reaches it instead of Compose's
`db`. Either stop it (`brew services stop postgresql@16`), or publish Compose's
`db` on another port (`DB_PORT=5433 docker compose up -d db`) and set
`TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/postgres?sslmode=disable`.

### Migrations

SQL files in `backend/migrations/` (goose, `NNNN_description.sql`). Run them
with one command:

```sh
DATABASE_URL=postgres://... go run ./cmd/api migrate
```

`migrate` reads `MIGRATE_DATABASE_URL` and falls back to `DATABASE_URL`. On
Neon, set `MIGRATE_DATABASE_URL` to the direct (non-pooled) URL: pooled
(PgBouncer, transaction mode) URLs can break migrations that use session
locks. Never enable `MIGRATE_ON_START` on Lambda: every cold start would race.

### Configuration

`DATABASE_URL` (required), `PORT` (8080), `MIGRATE_ON_START` (false),
`MIGRATE_DATABASE_URL`, `DB_MAX_CONNS` (5), `CORS_ALLOWED_ORIGINS` (comma-separated browser origins
allowed to call the API; empty sends no CORS headers), `ENVIRONMENT` (`local`,
`staging` or `production`; default `local`; any other value stops the API at
start; `GET /admin/me` reports it), `LLM_MONTHLY_SPEND_LIMIT_USD` (optional,
positive decimal dollars; the Anthropic Console's monthly limit, shown by
`GET /admin/ai` and never enforced; unset shows no limit), `PLUGGY_BASE_URL`
(default `https://api.pluggy.ai`; tests point it at the fake, never at Pluggy),
`VOICE_ENABLED` (default false; turns on `POST /home/voice/interpret` and `GET /home/voice`, which
answers 503 while off; needs `ANTHROPIC_API_KEY` and uses `LLM_MODEL`).

### The super admin role

Every `/admin/` route needs an ID token whose `cognito:groups` claim contains
`super-admin` ([ADR 0017](adr/0017-operate-through-a-separate-admin-app-per-environment.md)).
Terraform creates the group in each environment's pool (`infra/modules/auth`);
membership is granted by hand, once per environment, and no code names a person.

Find the pool id with `aws cognito-idp list-user-pools --max-results 10`, or
the `user_pool_id` output of `module.auth`.

```sh
# Grant, then check
aws cognito-idp admin-add-user-to-group --user-pool-id <pool id> --username <email or sub> --group-name super-admin
aws cognito-idp admin-list-groups-for-user --user-pool-id <pool id> --username <email>

# Revoke, then check
aws cognito-idp admin-remove-user-from-group --user-pool-id <pool id> --username <email or sub> --group-name super-admin
aws cognito-idp admin-list-groups-for-user --user-pool-id <pool id> --username <email>
```

A grant shows up after the person signs in again. A revoke takes effect when
their ID token next refreshes, up to 60 minutes (`id_token_validity = 60` in
`infra/modules/auth`); until then `GET <api>/admin/me` still answers 200. After
that it answers 403.

### The finance allowlist

Only Users whose verified email is on the allowlist see Finances; every
`/me/finance` route answers 403 to anyone else, and to everyone when the list is
empty. `GET /me` tells the app with `finance: true` or `false`. There is no
admin screen: the list is one SSM `StringList` per environment,
`/homeowner/<env>/finance-allowlist`, that Terraform creates with the
placeholder `none` (which allows nobody) and never overwrites. Emails match
ignoring case. Locally, set `FINANCE_ALLOWLIST` in `.env`.

Edit it (`<env>` is `staging` or `production`):

```sh
aws ssm put-parameter --name /homeowner/<env>/finance-allowlist \
  --type StringList --value 'a@x.com,b@y.com' --overwrite
aws ssm get-parameter --name /homeowner/<env>/finance-allowlist   # check it
```

The API reads the list once, at start-up, so a change applies at the next cold
start. Force new instances with any configuration change on the function:

```sh
aws lambda update-function-configuration --function-name homeowner-<env>-api \
  --description "allowlist $(date +%F)"
```

Then sign in as an allowlisted User and check that `GET /me` answers
`finance: true`.

### Replan a staging Home

To see a fresh Day Plan for one Home on staging without waiting for the next
Allocation, run the workflow by hand: GitHub, Actions, "Replan staging", Run
workflow (branch `main`), paste the Home id (a UUID) and run. It invokes the
allocation function and prints the outcome in the run summary; a bad id, an
unknown Home or a failed replan fails the run with the reason. The LLM daily cap
still applies, so a second replan of a day often gets a baseline plan.

## Web

The React PWA is in `web/` (Vite, TypeScript, `vite-plugin-pwa`). Node 22 (`web/.nvmrc`).

### Run locally

```sh
docker compose up -d        # the API, at localhost:8080
npm ci                      # at the root: web is a workspace member
npm run dev -w web          # http://localhost:5173 shows the API status
```

### Typecheck and build

```sh
npm run typecheck -w web
npm run lint -w web          # the two react-hooks rules (see below)
npm run knip -w web         # files and exports nothing in src/ imports (production mode)
npm run build -w web        # typecheck, then a production build with the service worker
npm run preview -w web      # serve the build to test the manifest and install
```

CI runs `npm ci`, `npm run typecheck`, `npm run lint`, `npm run knip`, `npm test`, `npm run build` and `npm run check:bundle` on every pull request.

Lint is oxlint, configured in `/.oxlintrc.json` for all four apps: only `react-hooks/exhaustive-deps` and `react-hooks/rules-of-hooks` are on, and later rules go in that file. A suppression needs a reason (`// eslint-disable-next-line react-hooks/exhaustive-deps -- why`) and must silence something: an unused one fails.
The Cognito client and the password policy live in `shared/auth/`, shared with Revenue, so a change under `shared/` runs the web checks and redeploys the PWA too; their tests run from `web/` (`web/src/domains/auth/api/cognito.test.ts`, `web/src/domains/auth/logic/passwordPolicy.test.ts`).

### Stale mentions

The `stale-mentions` check (`.github/scripts/stale-mentions.sh`) fails a pull request that removes a name the docs still mention. A name
is a camelCase or PascalCase identifier on a removed code line that no code uses any more, the basename of a deleted file that no other
file has, or an i18n key removed from a catalog. A mention is a line in Markdown, an artboard under `docs/design/` or a code comment.
ADRs and `CHANGELOG.md` are skipped, since they are history. When the ticket's parent issue is an `epic`, mentions under
`docs/architecture/` are only listed, because the epic's last ticket updates that folder. To keep a mention on purpose, write
`mention-ok: <reason>` on its line (`<!-- mention-ok: kept as history -->`); without a reason it does not count. A false positive
blocks the automatic merge until it is fixed or marked. Run it with `.github/scripts/stale-mentions.sh <base-sha>` and its tests with
`.github/scripts/stale-mentions.test.sh`.

The check's second step, `.github/scripts/doc-rows.sh`, fails when an ADR has no row in the "Decisions" table of
`docs/architecture/README.md` or a migration has no row in `docs/architecture/data-model.md`, and when a row names a file that does not
exist (a renumbered migration is both). It runs on every pull request. On an epic's ticket it only warns, so after an epic ticket
merges without its rows, the next pull request outside the epic fails until they are added. Its tests are
`.github/scripts/doc-rows.test.sh`.

### Word limits

The `word-limits` check (`.github/scripts/word-limits.sh`) fails a pull request when the rule files (`AGENTS.md` and the
`CLAUDE.md` of `backend/`, `web/`, `admin/`, `infra/` and `revenue/`) together hold more words than the limit in the table at
the top of the script, so adding a rule means deleting, merging or enforcing one. Words are counted outside fenced code
blocks. Each `docs/architecture/` page has its own row, with room for small additions: a page past its limit needs a trim, not
a higher limit, and a page with no row fails. A row whose limit is `-` (`REVIEW.md`, the agent
briefs, `docs/design/method.md`, `docs/agents/domain.md`) is only printed. It also fails when one of the rule files or
`REVIEW.md` cites a pull request (`#` and three or more digits). Run it with `.github/scripts/word-limits.sh` and its tests
with `.github/scripts/word-limits.test.sh`.

### Release order

The `release-order` check (`.github/scripts/release-order.sh`) runs on pull requests into `production` and fails one that would
run a destructive migration before the code it depends on is live; [infra/README.md](../infra/README.md#migrations-expand-then-contract)
says how to split the promotion. Its tests run with `.github/scripts/release-order.test.sh`.

### Mutation check

The `mutation` check changes the source lines a pull request changes, one small change (a mutant) at a time: `<` becomes `<=`, a
condition becomes `true`, an object becomes `{}`. It then runs the tests that reach that line. A mutant no test fails on means the line is
not really tested. Each one becomes a warning on its line, at most 10; the full list and the run times are in the run's summary.
[gremlins](https://github.com/go-gremlins/gremlins) mutates `backend/`, [StrykerJS](https://stryker-mutator.io/) mutates `web/`, `revenue/` and
`admin/`, and `.github/scripts/mutation-report.mjs` picks the lines and writes the report. Tests, generated Go, type declarations and the i18n
catalogs are left out. So are lines that only
changed in the amount of whitespace, such as code re-indented by a new wrapper (`git diff --ignore-space-change`). A line that had no
indentation and gained some still counts.

StrykerJS runs vitest only, so in `web/` a second job, `mutation-web-browser`, runs what vitest left (survived or covered by no test) against
the browser specs, and a warning is left only when neither suite catches the mutant. `web/e2e/mutation/run.ts` builds the app once with all
of those mutants behind a switch, then:

1. runs the specs with no mutant switched on, noting which mutants each test reaches. A failure here breaks the check, and a test catches a
   mutant only if it passed in this run;
2. runs, for each mutant, only the tests that reached it, stopping at the first that fails.

The job has a deadline, `MUTATION_BROWSER_DEADLINE` (10 minutes, counted from the start of `run.ts`). A mutant it did not get to has "no
verdict": it gives no warning, and the summary counts it, so read that number before trusting a quiet result. Code that every screen runs,
such as `Shell.tsx`, is reached by most tests, so its mutants are the likeliest to end that way. A test with `pt-BR` in its title is left out
when the same title exists in `en-US`, since it walks the same code again. `revenue/` and `admin/` have no browser specs in CI, so vitest alone judges them.

For now it only warns. It fails when a run itself breaks, for example because the suite is red. It is not a required check, but the
automatic merge waits for every check that is running, so a long run holds it back, and a broken one stops it.

What it cannot see:

- A pull request that changes only tests: there is no source line to mutate.
- A removed Go statement, such as a bare `cache.Invalidate()`: gremlins has no mutator for it.
- Strings in TypeScript. That mutator is off, because it would mutate every `className` and i18n key.
- A TypeScript mutant that does not fit inside the changed lines, such as a long object with one changed property.
- A TypeScript file that no unit test imports: StrykerJS finds no test to run and the check breaks, even when a browser spec covers it.
- `shared/`, `bedrock/`, `infra/` and the scripts in `.github/scripts/`.

When `main` moved after the last push and changed the same file, a warning can land a few lines off, since the check reads the merge commit.

Some mutants cannot be caught, because the code does the same either way or only production reaches the line. They go in
`.github/mutation-exempt.txt`, one row each: `<path or glob>[:<line>] <reason>`. A row with no reason fails the check.

To run it locally, with your change committed:

```sh
# in backend/, with Postgres up; the first run maps every test and takes several minutes
go install github.com/go-gremlins/gremlins/cmd/gremlins@v0.9.2
gremlins unleash --cross-package --test-selection --workers 2 --diff origin/main .

# in web/, revenue/ or admin/
npx stryker run --mutate "src/path/file.ts:10-20"

# web/ only, from the repository root: what vitest left, against the browser specs. It rewrites mutation.json.
node .github/scripts/mutation-report.mjs --base origin/main --exempt .github/mutation-exempt.txt \
  --left web=web/reports/mutation/mutation.json > web/reports/left.json
(cd web && node e2e/mutation/run.ts reports/mutation/mutation.json reports/left.json)
```

Stryker changes the files in place and puts them back when it ends. If it was killed, take them from `.stryker-tmp/` or `git restore` them.
Do not run both tools at once: a test that fails for lack of a Postgres connection reads as a caught mutant. The report script's tests run
with `node --test .github/scripts/mutation-report.test.mjs`.

### README screenshots

The screenshots in `docs/screenshots/` come from the built app running against the
end-to-end fakes (sample data, a 390x844 phone in the default dark theme, both locales). After a UI change,
capture them again:

```sh
npm run build:e2e -w web
npm exec -w web -- playwright test -c playwright.readme.config.ts  # rewrites docs/screenshots/*.png
```

The capture lives in `web/e2e/readme/`, outside the e2e suite, so CI never rewrites the images.

### Look and feel

Styling is Tailwind CSS v4 over semantic colour tokens (`bg-surface`, `text-muted`; raw
palette classes do not compile and a test fails on them). The appearance is System,
Light or Dark, chosen in Me's appearance and language row or on the sign-in screens, and
remembered on the device under `homeowner.theme`. A new screen must be checked by hand
in both themes and at the largest text size; see
[The React PWA](architecture/web.md#ui-layer) and
[ADR 0007](adr/0007-tailwind-and-radix-for-an-accessible-calm-ui.md) and
[ADR 0042](adr/0042-the-pwas-use-wins-over-wcag-amends-0007-and-0022.md).

### Configuration

`VITE_API_BASE_URL` (required) is the API's base URL. It is read at build time,
so each environment is its own build. `npm run dev` uses `web/.env.development`
(`http://localhost:8080`); override it in an untracked `web/.env.local`. See
`web/.env.example`. The value is public in the bundle: never put secrets in it.
The API must list the web origin in `CORS_ALLOWED_ORIGINS` (Compose already
allows `http://localhost:5173`).

## The ui-screenshots check

The `ui-screenshots` check (`.github/workflows/ui-screenshots.yml`) shoots every UI pull request's screens itself and writes them into the description. Nobody takes screenshots by hand and nobody fills these headings: leave them empty. What it shoots depends on what the pull request changes:

| Change | Headings | Width | Locale, theme | Columns |
|---|---|---|---|---|
| `web/` | `### pt-BR` | 390x844 | pt-BR, dark | Before (main) / After / Artboard, changes outlined in red |
| `revenue/` | `### Mobile`, `### Desktop` | 375, 1440 | pt-BR, dark | the same |
| only `bedrock/src` or `bedrock/showcase` | `### pt-BR`, `### English` | 390x844 | both, light | the changed showcase sections, no Before |
| only artboards in `docs/design/` | `### pt-BR` | the artboard's `$preview` | pt-BR, dark | Before / After per state its props declare |

The spacing-grid guard, with its Revenue wrapping rule, runs on every UI change. Prefer the shorter pt-BR wording when two are equally clear (`DESIGN.md`, The Portuguese First Rule).

### Design pairs

A pull request that changes `web/` gets its screens shot by the `ui-screenshots` check: each screen at 390px, in pt-BR and dark
theme, against the end-to-end fakes, next to its artboard in `docs/design/homeowner/`, as a Before (main) / After / Artboard table with the changed elements outlined in red under `### pt-BR`.
Each row has a caption with the fake-data world and the state. Before is main's build opened by this pull request's capture, fakes and openers;
an artboard main's `screens.ts` lacks is a new screen (After and Artboard only), and a state main cannot open says "state not on main". Rows past the
description's size limit are left out and named in "N more states not shown". A visual difference never fails the check; a measured one can (below)
([architecture](architecture/web.md#design-check)).
Nobody takes web screenshots by hand any more. `web/e2e/pairs/screens.ts` maps each artboard to a path, a fake-data setup and a state
(`openers.ts` opens the Sheet or Dialog), or says why it has no screen yet. An artboard whose `view` prop draws more states of one screen
lists them in the entry's `views` (`TaskSheet`'s steps of "Registrar conclusão"): each view is its own pair, shot with the artboard at `?view=<view>`. A screen at 390px that scrolls sideways fails the check
and names the widest element, unless it is in `OVERFLOW_EXEMPT` (that list only shrinks; `screens.test.ts` bounds it by `MAX_EXEMPT`, and raising the bound needs the maintainer).
Each pair also runs axe-core on the page after its opener, so open Sheets and Dialogs are scanned: a serious or critical `color-contrast` or `target-size` violation (`PWA_AXE_RULES`, ADR 0042) fails the
check and names the screen, the rule and the first element, unless the screen is in `AXE_EXEMPT` (it only shrinks too: `MAX_AXE_EXEMPT` bounds it, raising the bound needs the maintainer, and a test fails when an
exempt screen has none left). Moderate and minor violations, and other rules, do not fail it. Like the overflow check, axe runs only when the screenshots are retaken.
A state must also expose exactly one `h1` to assistive technology, or the check fails with `<artboard> (<caption>): <n> h1 exposed, expected exactly one`.
With a Sheet, Dialog or menu open, the page behind has the one `h1` and the dialog none (its title is the `h2`: `…: the open dialog has an h1; its title is the h2`).

To shoot them yourself (all artboards with `PAIRS_ALL=1`, otherwise the files in `CHANGED`, one per line):

```sh
npm run build:e2e -w web
PAIRS_ALL=1 npx -w web playwright test -c playwright.pairs.config.ts
```

The PNGs land in `web/pairs-out/` (`auto-web-<artboard>-mobile-app.png` and `-design.png`, with `-<view>` after the artboard for a view, and `-measure.json` with the boxes of both sides, for reading a gap by hand) and one JSON per artboard in `web/pairs-results/`. Both folders are ignored by git.

Without `PAIRS_BEFORE_URL` and `PAIRS_BEFORE_DIR` the capture shoots After and Artboard only. For the Before column, build main in a worktree,
serve it on port 4174 as the check does, and point the capture at it (an absolute path; `-before.png` and outlined `-after.png` join the PNGs):

```sh
git fetch origin main
git worktree add --detach /tmp/homeowner-main origin/main
(cd /tmp/homeowner-main && npm ci && npm run build:e2e -w web)
(cd /tmp/homeowner-main/web && npx vite preview --outDir dist-e2e --host 127.0.0.1 --port 4174 --strictPort &)
PAIRS_BEFORE_URL=http://127.0.0.1:4174 PAIRS_BEFORE_DIR=/tmp/homeowner-main PAIRS_ALL=1 npx -w web playwright test -c playwright.pairs.config.ts
git worktree remove --force /tmp/homeowner-main   # when done (stop the preview first)
```

Each pair is also measured: `ROLES` in `.github/scripts/artboards.mjs` pairs a design selector with the `data-slot` Bedrock sets, the x, width,
height and gap above of each element are compared by role and order, and the differences over 4px go in a collapsed table under the pair (20 rows, the failure lines in the log have the rest). Main's app is measured against the same
artboard, so each difference is labelled new, worse, on main or exempt. A new or worse one fails `ui-screenshots` after the description is written, naming the
route, element, property and both values; one already on main does not fail. A run by hand has no Before, so it lists every difference. An unfixable gap goes
in `MEASURE_EXEMPT` (`.github/scripts/artboards.mjs`) with its ticket; the list only shrinks (`MAX_MEASURE_EXEMPT`, and raising the bound needs the maintainer). See ADR 0030 and ADR 0037.

### Artboard-only pull requests

A pull request that changes only `docs/design/homeowner/` or `docs/design/revenue/` artboards (no `web/`, `revenue/` or `bedrock/` UI file) gets
`.github/scripts/artboard-screenshots.mjs`: Before (main's copy, served from a worktree of `HEAD^1`) and After of each changed artboard under `### pt-BR`,
in pt-BR and dark mode at the artboard's `$preview` size, with the changed elements outlined in red. Each artboard is shot in its default state, then once per
other enum value and flipped boolean of its props, one prop at a time (`artboardStates`), opened with a query such as `?theme=dark&locale=pt-BR&view=empty`
(`overridesFrom` in `dc-runtime.js`). A caption names the override (`view=empty`). A new artboard, or a state main's props do not declare, shows After only.
An artboard that fails to render fails the check; a visual difference never does. Each state also fails on a serious or critical axe violation, in dark and
in light (a Homeowner artboard only on `PWA_AXE_RULES`, a Revenue artboard on every rule), and on a control under 48px when the artboard is narrower than 768px (Bedrock's exceptions: `SMALL_BY_DESIGN` in the script). Those are listed
after the description is written. An artboard that fails today is in `A11Y_EXEMPT` with its ticket; the list only shrinks. To shoot them yourself, see the
usage at the top of the script.

### Revenue screens

A pull request that changes `revenue/` gets the whole screen at 375px under `### Mobile` and 1440px under `### Desktop`, against the fake API in `.github/scripts/revenue-fake-api.mjs` with the clock frozen on its `TODAY`. It shoots each screen whose `revenue/src/domains/<screen>/` folder changed; a change under `revenue/src/app/` also shoots `/`, `/plan` and `/more`. Beside each screen it shoots its artboard (`ARTBOARDS` in `.github/scripts/revenue-screenshots.mjs`, rendered through the stand-in `.github/scripts/dc-runtime.js`), as Before (main's build, answered by the same fake) / After / Artboard, the changed elements outlined in red. A route missing from main's `ARTBOARDS` is new: After and Artboard only. At 375px the check fails when the page scrolls sideways and names the widest element; routes in `OVERFLOW_EXEMPT` only warn (`MAX_OVERFLOW_EXEMPT` bounds it, and raising the bound needs the maintainer). At both widths it also fails a route that does not expose exactly one `h1` (`/bills at 375px: 0 h1 exposed, expected exactly one`). A screen that reads a new endpoint needs its answer in the fake API (the artboards' household; the desktop artboards win where the phone ones disagree), or the check fails naming the request. A new route needs an `ARTBOARDS` entry, `null` on a side with no artboard (a `scripts-test` test checks it, but runs only when `.github/` changes). To run it by hand, see the usage comment at the top of `revenue-screenshots.mjs`.

### Bedrock-only pull requests

A pull request that changes only `bedrock/src` or `bedrock/showcase` gets the changed showcase sections (`.github/scripts/bedrock-screenshots.mjs`) at 390x844 in the light theme, in both locales: pt-BR under `### pt-BR` and English under `### English`. There is no Before column.

### Spacing grid

The `ui-screenshots` check fails a pull request that adds an off-grid spacing class under `web/`, `revenue/` or `bedrock/`
(`.github/scripts/spacing-grid.mjs`). It reads only the lines the pull request adds, so existing off-grid classes do not block
unrelated work. On padding, margin, gap, space between, inset and the four sides (negatives included) it fails odd steps other than
`1` (`gap-3`, `p-5`), fractional steps (`mt-0.5`) and arbitrary px values other than 4 that are not a multiple of 8 (`px-[12px]`). Step `1`
(4px) passes everywhere, because a static check cannot tell outer spacing from spacing inside a component. A file whose diff GitHub
leaves out for size fails too, naming the file: split the change.

To fix a failure, use the even step: the `--space-*` token, since `--spacing` is `var(--space-4)` (`bedrock/src/tokens.css`). See the
8px grid rule in [`docs/design/bedrock/README.md`](design/bedrock/README.md). By hand, name the files in `UI_FILES`: with none, the script fails. Run the tests with `node --test .github/scripts/spacing-grid.test.mjs`.

### Unwrappable text in Revenue

The same script fails a pull request that adds `truncate` or `whitespace-nowrap` (with or without variants such as `desktop:`, or `!`)
under `revenue/src/`: they cut pt-BR text. To keep one on purpose, write `wrap-exempt: <why>` in a comment on the same line
(`/* wrap-exempt: a month label is one word */` between a tag's attributes); without a reason it does not count. Only added lines are
read, so existing uses pass, but editing a line that has one makes it an added line: remove the class or give the reason. `web/` and
`bedrock/` are not checked, since a Bedrock row's title and caption truncate on purpose.

## Admin

The maintainer's admin app is in `admin/` (Vite, React, TypeScript; Node 22 from
`admin/.nvmrc`). It is desktop-first and English only, with no service worker,
manifest or push. It imports nothing from `web/`. Its design tokens are
`admin/src/tokens.css`, its own file (the PWA's tokens are Bedrock's).

### Run locally

You need a user in the `super-admin` group of the pool your root `.env` points to
(see [The super admin role](#the-super-admin-role)), then:

```sh
docker compose up -d        # the API, at localhost:8080
cd admin
cp .env.example .env.local  # then fill in VITE_COGNITO_REGION and VITE_COGNITO_CLIENT_ID
npm ci
npm run dev                 # http://localhost:5174 (strict port)
```

Sign in with the same account you use in the PWA. A user outside the group sees
"This account is not allowed here" after signing in (the API answered 403).

### Test, typecheck and build

```sh
cd admin
npm run typecheck
npm run lint
npm test                    # vitest, jsdom
npm run build               # typecheck, then a production build
```

CI (`admin-typecheck.yml`) runs `npm ci`, typecheck, lint, tests and build when a pull
request changes `admin/`, `shared/` (or anything under `.github/workflows/` or `.github/scripts/`), and is skipped otherwise.

### Configuration

All values are read at build time and validated on load, so a bad build fails
loudly. Each environment is its own build, and its own origin, so a session
(kept in `localStorage` under `admin.session`) never carries over to another.

| Variable | Meaning |
|---|---|
| `VITE_ENVIRONMENT` | `local`, `staging` or `production`. Shown as the badge. It must match the API's `ENVIRONMENT`; the app shows an error banner if `GET /admin/me` says otherwise. |
| `VITE_API_URL` | Base URL of the API. The PWA's equivalent is named `VITE_API_BASE_URL`; the two differ on purpose, so do not copy one file over the other. |
| `VITE_COGNITO_REGION`, `VITE_COGNITO_CLIENT_ID` | The same pool and app client as the PWA. |
| `VITE_ADMIN_URLS` | JSON object from environment name to that environment's admin origin, for the "Switch to ..." link, which keeps the path and query. Empty or partial is valid: a missing entry shows "<Environment> URL not configured". |

`npm run dev` reads `admin/.env.development` (`local`, `http://localhost:8080`,
`{"local":"http://localhost:5174"}`); put the Cognito values in an untracked
`admin/.env.local`. See `admin/.env.example`. The API must list
`http://localhost:5174` in `CORS_ALLOWED_ORIGINS` (Compose already does).

## Revenue

The app that holds Finances is in `revenue/` (Vite, React, TypeScript; Node 22
from `revenue/.nvmrc`), built on Bedrock ([ADR 0023](adr/0023-move-finances-into-a-second-installable-app-named-revenue.md)).
It is a member of the root npm workspace, so run its commands from the
repository root. It has the same sign-in and sign-up as the PWA (sign-in, sign-up
with the emailed code, and forgot password; [ADR 0034](adr/0034-revenue-offers-sign-up-into-the-shared-pool-amends-0023.md)), then asks `GET /me/finance`: a User on the finance allowlist reaches
the app, anyone else sees "Seu acesso ainda não foi liberado" / "Your access is not granted yet".

```sh
docker compose up -d                          # the API, at localhost:8080
cp revenue/.env.example revenue/.env.local    # fill in the Cognito values and VITE_PASSWORD_POLICY
npm ci
npm run dev -w @homeowner/revenue             # http://localhost:5175 (strict port)
npm run typecheck -w @homeowner/revenue
npm run lint -w @homeowner/revenue
npm test -w @homeowner/revenue                # vitest, jsdom, axe
npm run build -w @homeowner/revenue           # typecheck, then a production build
```

For the gate to open locally, set `FINANCE_ALLOWLIST` (your email) and
`FINANCE_ENCRYPTION_KEY` in the root `.env`; Compose passes both to the API and
allows `http://localhost:5175` in `CORS_ALLOWED_ORIGINS`. CI (`revenue-check.yml`)
runs `npm ci`, typecheck, lint, tests and build when a pull request changes `revenue/`,
`shared/`, `bedrock/`, the root package files, or anything under `.github/workflows/` or
`.github/scripts/`, and is skipped otherwise.

### Configuration

Read at build time and validated on load. The session lives in `localStorage`
under `revenue.session`, the language under `revenue.locale`, the theme under
`revenue.theme` and the hide-values choice under `revenue.hideValues`, none of them shared with Homeowner.

| Variable | Meaning |
|---|---|
| `VITE_API_URL` | Base URL of the API. |
| `VITE_COGNITO_REGION`, `VITE_COGNITO_CLIENT_ID` | The same pool and app client as the PWA. |
| `VITE_PASSWORD_POLICY` | The JSON of Terraform's `cognito_password_policy` output, the same value as the PWA's. The new-password step of "Esqueci a senha" lists the rules from it. |

`npm run dev` reads `revenue/.env.development` (the local API); put the rest in an
untracked `revenue/.env.local`. See `revenue/.env.example`.

## Bedrock

The shared design system package is in `bedrock/`, a member of the root npm
workspace with Revenue (Node 22 from `bedrock/.nvmrc`). Run its commands from the repository root:

```sh
npm ci
npm run dev -w @homeowner/bedrock             # the showcase, http://localhost:5175 (strict port)
npm test -w @homeowner/bedrock
npm run typecheck -w @homeowner/bedrock
npm run lint -w @homeowner/bedrock
npm run build:showcase -w @homeowner/bedrock
```

How an app adopts it, and what `bedrock-check` runs, is in
[`bedrock/README.md`](../bedrock/README.md).
