# Infrastructure and delivery

Related: [ADR 0002](../adr/0002-mirror-the-work-stack.md), [ADR 0005](../adr/0005-ship-a-react-pwa-not-a-native-app.md). Terms: **Allocation** in [GLOSSARY.md](../../GLOSSARY.md).

## What is built

Built: the local stack, pull request checks, staging and production environments on AWS defined in Terraform under `infra/`, a deploy pipeline that runs on every merge to `main`, and a production deploy that runs when `main` is promoted to the `production` branch. Staging has the API (Lambda behind API Gateway), a Neon database branch, an account-wide budget alert, the web app (S3 behind CloudFront), the maintainer's admin app (its own S3 bucket behind its own CloudFront, see [The admin dashboard](admin.md)), and the Revenue finance app (a third S3 bucket behind a third CloudFront, see [Revenue](revenue.md)). Web Push sending is built in the API and in the Allocation job (both need the VAPID keys above). Sign-in is built: a Cognito user pool per environment, verified by the API. The daily Allocation job is built: an EventBridge rule every 15 minutes invokes a second Lambda from the API image ([ADR 0008](../adr/0008-scheduled-jobs-run-as-a-second-lambda-from-the-api-image.md)). A third, the hourly finance sync, imports and refreshes Transactions, balances, card bills and Investments the same way, and sends the Bill reminders to Revenue's devices.

## Local (built)

`docker compose up` starts Postgres 16 and the API (built from `backend/Dockerfile`: a Go build stage, then a minimal distroless image). The API migrates on start (`MIGRATE_ON_START=true`, Compose only). The web app runs with `npm run dev` on port 5173, the admin app on 5174 and Revenue on 5175 (`strictPort`, because Compose's `CORS_ALLOWED_ORIGINS` lists exactly these three).

## Staging and production (built)

Production is a second copy of staging in the same AWS account, built from the same modules by `infra/production`. Only names, IAM and its own Neon project separate them:

```mermaid
flowchart TB
    subgraph aws["One AWS account"]
      tf[("S3 bucket for Terraform state<br/>staging/ and production/ keys")]
      oidc["GitHub OIDC provider"]
      subgraph stg["staging, prefix homeowner-staging"]
        stgset["Web, admin and Revenue CloudFront + S3, API Gateway, API, Allocation and finance Lambdas, ECR, Cognito pool, SSM /homeowner/staging/*"]
      end
      subgraph prod["production, prefix homeowner-production"]
        prodset["Web, admin and Revenue CloudFront + S3, API Gateway, API, Allocation and finance Lambdas, ECR, Cognito pool, SSM /homeowner/production/*"]
      end
      rstg["role homeowner-github-deploy-staging"]
      rprod["role homeowner-github-deploy-production"]
      bacct["Budget homeowner-account-monthly, $10, whole account"]
      bprod["Budget homeowner-production-monthly, $5, tag environment=production"]
    end
    nstg[("Neon project homeowner: staging branch")]
    nprod[("Neon project homeowner-production: production branch")]
    main(["push to main"]) -- "OIDC sub ref:refs/heads/main" --> oidc --> rstg --> stgset
    pbranch(["push to production"]) -- "OIDC sub ref:refs/heads/production" --> oidc --> rprod --> prodset
    stgset --> nstg
    prodset --> nprod
```

Each environment is laid out as below (staging shown):

```mermaid
flowchart TB
    user(["Browser"])
    subgraph aws["One AWS account"]
      subgraph stg["staging, prefix homeowner-staging"]
        cf["CloudFront, default HTTPS domain"]
        s3[("S3 bucket, private")]
        photos[("S3 photo bucket, private")]
        apigw["API Gateway HTTP API"]
        fn["API Lambda, container image"]
        ecr["ECR repository"]
        ssm["SSM parameters: database URLs, VAPID private key, Anthropic API key, finance allowlist, finance encryption key"]
        eb["EventBridge rule, rate 15 minutes"]
        alloc["Allocation job Lambda, same image, command events"]
        febr["EventBridge rule, rate 1 hour"]
        fin["Finance Lambda, same image, command finance-events"]
        cog["Cognito user pool + app client, super-admin group"]
        acf["Admin CloudFront, default HTTPS domain"]
        as3[("S3 admin bucket, private")]
        rcf["Revenue CloudFront, default HTTPS domain"]
        rs3[("S3 Revenue bucket, private")]
      end
      bud["AWS Budget, monthly email alert"]
      tf[("S3 bucket for Terraform state")]
    end
    neon[("Neon: staging branch")]
    user --> cf
    cf -- "Origin Access Control" --> s3
    cf -- "/avatars/*, Origin Access Control" --> photos
    user -- "presigned PUT, CORS" --> photos
    fn -- "presign, copy, delete" --> photos
    user -- "fetch, CORS" --> apigw
    apigw --> fn
    ecr -- "image" --> fn
    ecr -- "image" --> alloc
    admin(["Maintainer's browser"]) --> acf
    acf -- "Origin Access Control" --> as3
    admin -- "GET /admin/*, CORS" --> apigw
    admin -- "sign in" --> cog
    eb -- "scheduled event" --> alloc
    alloc --> ssm
    alloc --> neon
    ecr -- "image" --> fin
    febr -- "scheduled event" --> fin
    fin --> ssm
    fin --> neon
    alloc -- "Day Plan explanations and weekly insights, when switched on" --> anthropic(["Anthropic API"])
    gha["GitHub Actions: Replan staging"] -- "manual replan, staging only" --> alloc
    fn --> ssm
    fn --> neon
    fn -- "voice commands when VOICE_ENABLED, receipt photos and the finance chat when the key is read" --> anthropic
    fn -- "Pantry receipts by access key, plain HTTP" --> sefaz(["SEFAZ NFC-e consultation, Ceará"])
    fn -- "Web Push, VAPID" --> push(["Browser push services"])
    fn -- "fetch signing keys (JWKS)" --> cog
    user -- "sign up, sign in" --> cog
    rev(["Revenue User's browser"]) --> rcf
    rcf -- "Origin Access Control" --> rs3
    rev -- "/me/finance/* and /push/*, CORS" --> apigw
    rev -- "sign up, sign in, forgot password" --> cog
    fin -- "Pluggy API" --> pluggy(["Pluggy"])
    fin -- "Web Push, Bill reminders" --> push
```

- **Lambda** runs code on demand and bills per use; the Go code is packaged as a container image in ECR. **Neon** is hosted Postgres reached over the normal Postgres protocol, so there is no VPC or NAT Gateway.
- **Web hosting** (module `infra/modules/web`): a private S3 bucket holds the built PWA. CloudFront is the only reader, through Origin Access Control (CloudFront signs its requests to S3, so the bucket has no public access). The distribution uses CloudFront's default domain and certificate, and redirects HTTP to HTTPS. Because the PWA does its own routing in the browser, a request for a path such as `/home` finds no file in S3; CloudFront maps those 403 and 404 responses to `/index.html` with status 200 so the app can load and handle the route.
- The API allows the CloudFront origin through `CORS_ALLOWED_ORIGINS`.
  - **The deploy keeps old hashed files.** The web job's "Delete stale objects" step runs `aws s3 sync dist s3://<bucket> --delete --size-only --exclude "assets/*"`, and `sync` never deletes an excluded key, so files under `assets/` from earlier builds stay. The PWA loads Chores, Home, Me and the other screens as separate hashed files on demand; a tab still running the previous version asks for its old names, and a deleted file would come back as `index.html` with status 200 (the mapping above), failing the import. The service worker does not cover this: with `autoUpdate` a new worker takes over an open page and drops the old precache. The cost is that old files pile up, small and cheap to store. A lifecycle rule by age is not the answer, because an unchanged file keeps its original upload date and would be deleted while the current build still uses it; if the pile ever matters, prune by what the current build lists instead. Everything outside `assets/` (including `sw.js` and `index.html`) is still pruned.
- **Resident photos** (module `infra/modules/photos`, [ADR 0012](../adr/0012-serve-resident-photos-from-a-private-bucket-through-the-web-cloudfront.md)): a private bucket `homeowner-<environment>-photos-<account id>` (public access blocked, SSE-S3). Two prefixes: `pending/<userId>/<random>` for uploads not yet confirmed, which a lifecycle rule expires after one day, and `avatars/<random>.<webp|jpg>` for served photos. The browser PUTs to a presigned URL, so the bucket's CORS allows `PUT` with the `content-type` header from the web origin only. The web distribution gains a second origin (`photos`, its own Origin Access Control) and an ordered behaviour `/avatars/*` (GET and HEAD, the same `Managed-CachingOptimized` and security-header policies, HTTP redirected to HTTPS). The path is forwarded whole, so `/avatars/x.webp` reads the key `avatars/x.webp`, on the web origin, so images need no CORS. The bucket policy lets only that distribution `s3:GetObject`, and only on `avatars/*`; nothing under `pending/` is served. The module's `photos_origin_domain` input on `web` is optional (empty adds no origin, behaviour or control; the control has a `count`, and a `moved` block maps `photos` to `photos[0]`, so the PWA's control is moved, not replaced), and `infra/staging` and `infra/production` wire it identically. The photos module needs the distribution's ARN and the distribution the bucket's domain; this is not a cycle because Terraform orders individual values. The API role (`lambda-container` input `photos_bucket_arn`, empty adds nothing) gets `PhotosPending` (put, get, delete on `pending/*`) and `PhotosAvatars` (put, delete on `avatars/*`), and `PhotosList` (`s3:ListBucket` on the bucket itself), so a HEAD on a missing key answers 404, not 403. The Allocation job role gets nothing. The API receives `PHOTOS_BUCKET` and `PHOTOS_BASE_URL` (`https://<web domain>/avatars`) as plain environment variables, and reads both or neither. The deploy role can create these buckets only after a human re-applies `infra/bootstrap` (#228).
  - **Gotcha: a missing avatar answers 200 with HTML.** The distribution's 403 and 404 to `/index.html` with status 200 (the SPA fallback) applies to every behaviour. CloudFront's own role (the bucket policy) has no `ListBucket`, so S3 answers 403 to it for a missing key, and CloudFront serves `index.html` as `text/html` with status 200. An `<img>` cannot decode it and fires `onerror`; the Avatar must fall back on `onerror`, not on the status. Scoping the mapping to one behaviour needs Lambda@Edge or a CloudFront Function, which is not worth the cost.
  - Removal is eventually consistent: a deleted photo can be served from cache for up to a day (no invalidations).
- **Admin hosting** ([The admin dashboard](admin.md)): each environment also has `module "admin_web"`, the same `infra/modules/web` with no `photos_origin_domain`: its own private bucket `homeowner-<environment>-web-admin-<account id>` and its own distribution (Origin Access Control, default HTTPS domain, the same SPA fallback to `/index.html`, and no `/avatars/*` behaviour). The bucket name falls under the deploy role's existing `homeowner-<environment>-web-*` grant, so `infra/bootstrap` needs no re-apply. Each API's `CORS_ALLOWED_ORIGINS` gains only its own environment's admin origin, so the staging admin cannot read the production API from a browser, and the reverse. Each API also gets `ENVIRONMENT` (`staging` or `production`; Compose sets `local`), which `GET /admin/me` returns so the app can check it was built for the API it reaches; the Allocation job does not get it. The admin bundle is public static code; access control is the API's 403 for anyone outside the `super-admin` Cognito group ([ADR 0017](../adr/0017-operate-through-a-separate-admin-app-per-environment.md)), so there is no IP allow-list or basic auth. CORS only tells browsers which origins may read responses; it is not access control. The outputs `admin_url`, `admin_bucket_name` and `admin_distribution_id` feed the `admin` deploy job (see [CI/CD](#cicd)). After the first apply a human sets the repository variables `ADMIN_URL_STAGING` and `ADMIN_URL_PRODUCTION` to the two `admin_url` outputs, so each app's environment switch can link to the other; until then the switch says "not configured".
- **Revenue hosting** ([Revenue](revenue.md), [ADR 0023](../adr/0023-move-finances-into-a-second-installable-app-named-revenue.md)): each environment also has `module "revenue_web"` in `infra/staging` and `infra/production`, the same `infra/modules/web` again with no `photos_origin_domain`: a private bucket `homeowner-<environment>-web-revenue-<account id>` and its own distribution (Origin Access Control, default HTTPS domain, the SPA fallback to `/index.html`). The bucket name falls under the deploy role's `homeowner-<environment>-web-*` grant, as the admin's does. Each API's `CORS_ALLOWED_ORIGINS` is the PWA, admin and Revenue origins of its own environment (plus `cors_allowed_origins`), so staging's Revenue cannot read the production API from a browser. The outputs `revenue_url`, `revenue_bucket_name` and `revenue_distribution_id` feed the `revenue` deploy job (see [CI/CD](#cicd)), and the `api` job prints `revenue_url` in the run summary. Revenue signs up and signs in with the same Cognito pool and app client, so it adds no auth resource. Access is the API's `403` for anyone off the finance allowlist, not the origin list.
- **Finance sync job** (`module "finance_job"` in both roots, the `scheduled-job` module): a Lambda `homeowner-<environment>-finance` from the API image with the command `finance-events`, and an EventBridge rule `rate(1 hour)`. Timeout 90 seconds (the sync works at most 60 and starts no window with 10 left), `DB_MAX_CONNS=2`, `AWS_LWA_READINESS_CHECK_PATH=/healthz`. Its role may read exactly `database-url`, `finance-encryption-key`, `finance-allowlist` and `anthropic-api-key` under the SSM prefix; when `llm_explainer_enabled` is true it also gets `ANTHROPIC_API_KEY_SSM_PARAM` for the Categorizer (#427; worst case about $0.25 a month per User, see `infra/README.md`), so the Categorizer still follows the explainer's switch, a leftover of when it was the allocator's; the Allocation job reads the same key under the same switch. The deploy role's `homeowner-<environment>-*` patterns for functions, rules, roles and log groups already cover the new names. Cost: 24 invocations a day, almost all of which find nobody due and end in milliseconds, so it stays inside the free tier and adds nothing that bills while idle.
- **Finance allowlist**: an `aws_ssm_parameter` `finance_allowlist` (`StringList`, standard tier) at `/homeowner/<env>/finance-allowlist` in `infra/staging` and `infra/production`, with the placeholder value `none` and `ignore_changes = [value]` so a human's `aws ssm put-parameter --overwrite` survives the next apply. The API gets `FINANCE_ALLOWLIST_SSM_PARAM` pointing at the resource, so Terraform creates the parameter before the function starts; its role already reads `/homeowner/<env>/*`, so IAM is unchanged. The API reads it once per cold start. A standard parameter bills nothing.
- **Finance encryption key**: a `SecureString` at `/homeowner/<env>/finance-encryption-key` (base64 of 32 random bytes), created by a human with `aws ssm put-parameter` and deliberately not in Terraform, so the value never enters state. Both roots only pass `FINANCE_ENCRYPTION_KEY_SSM_PARAM` (a plain string) to the API, which reads it once per cold start and treats it as optional: without it the finance routes answer 503 and the rest of the API runs. Only the API role may read it. The API role reads `/homeowner/<env>/*`; the Allocation job's role no longer does: the `scheduled-job` module's `ssm_parameter_names` variable (default empty, meaning the whole prefix) lists exactly the parameters it may read, and both roots pass `database-url`, `vapid-private-key` and `anthropic-api-key`. The Finances job (#425) reuses the variable. Never overwrite a key in use: saved credentials become unreadable and Users paste them again. A standard parameter bills nothing.
- **Web Push keys**: the VAPID key pair is generated once by a human (`api vapid`). The private key is a `SecureString` at `/homeowner/staging/vapid-private-key`, created with `aws ssm put-parameter` so it never enters Terraform state; the Lambda reads it at start through `VAPID_PRIVATE_KEY_SSM_PARAM` (its role already reads `/homeowner/staging/*`). The public key and the contact `VAPID_SUBJECT` are the Terraform variables `vapid_public_key` and `vapid_subject`, fed from repository variables in `deploy-staging.yml`. Without the public key the Lambda gets no VAPID settings and push stays off. The Lambda calls browser push services over the internet (no VPC, so no NAT needed).
- **Sign-in** (module `infra/modules/auth`): a Cognito user pool where people sign up with their email and confirm it with a code, and one app client that the PWA, the admin app and Revenue all use (no client secret, because a browser cannot keep one; `USER_PASSWORD_AUTH` and refresh-token flows; ID and access tokens last 60 minutes, refresh tokens 30 days). There is no hosted UI, no domain and no identity pool: each app calls the Cognito public API with its own forms (the PWA and Revenue through `shared/auth/cognito.ts`, admin through its own `src/auth/cognito.ts`). The pool uses Cognito's default email sender (free, about 50 emails a day, may land in spam) and has deletion protection on, because changing the sign-in attribute replaces the pool and deletes its users. The pool has one group, `super-admin`, which the API reads from the ID token's `cognito:groups` claim to guard the `/admin/` routes. Terraform creates the group; membership is granted by hand with `aws cognito-idp admin-add-user-to-group`, once per environment, so no code or configuration names a person (see "The super admin role" in `docs/development.md`). The admin app uses the same app client as the PWA. The API gets `COGNITO_ISSUER` and `COGNITO_CLIENT_ID` as plain Lambda environment variables (they are public identifiers). Without them auth is off and `/me` and the push write routes answer 503. The deploy copies the `cognito_client_id` and `cognito_region` outputs into the web build as `VITE_COGNITO_CLIENT_ID` and `VITE_COGNITO_REGION`. The password rules (minimum length, and whether lowercase, uppercase, numbers and symbols are required) are written only in the pool's `password_policy` block. The module outputs them as one JSON value, `password_policy`; `infra/staging` re-exports it as `cognito_password_policy`, and the deploy copies it into the web build as `VITE_PASSWORD_POLICY`, so the sign-up screen can show exactly the rules the server enforces. The web job prints the value and fails unless it is JSON with the five keys. There is no runtime fetch. The deploy role has `cognito-idp:*` on user pools of the account and region that carry its own `environment` tag, which a human must apply in `infra/bootstrap` before the deploy that creates the pool.

  ```mermaid
  flowchart LR
      pool["user pool<br/>password_policy block"] --> mod["module.auth output<br/>password_policy"]
      mod --> stg["infra/staging output<br/>cognito_password_policy"]
      stg --> api["deploy-staging.yml<br/>outputs job"]
      api --> env["web job build env<br/>VITE_PASSWORD_POLICY"]
      env --> bundle["web bundle<br/>read by passwordPolicy.ts"]
  ```

- **Allocation job** (module `infra/modules/scheduled-job`, wired in `infra/staging`): an EventBridge rule `rate(15 minutes)` (Allocation times are quarter hours, which is why 15 works) targets a second Lambda function, `homeowner-staging-allocate`, built from the API's image and repository with `image_config.command = ["events"]`, so the deploy still builds and pushes one image. In that mode the binary serves only `POST /events` and `GET /healthz`; Lambda Web Adapter forwards the scheduled event to `/events`. The function has no URL and is not behind the HTTP API, and the only `aws_lambda_permission` lets `events.amazonaws.com` invoke it from that rule, so no job route is on the internet. It has its own role (logs, and SSM read of `database-url`, `vapid-private-key` and `anthropic-api-key` under `/homeowner/staging/`), a 90s timeout (set in `infra/staging` and `infra/production`, over the module's 60s default), 256 MB, `DB_MAX_CONNS=2`, `DATABASE_URL_SSM_PARAM` and, when `vapid_public_key` is set, the same VAPID settings as the API (`VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `VAPID_PRIVATE_KEY_SSM_PARAM`; its SSM read policy already covers the key) so the tick can send the "Day Plan ready" and weekly insight pushes (it does not get Cognito or CORS settings). Without the VAPID settings the job logs one warning at start and only plans, so check the function's environment after the deploy. When the Terraform variable `llm_explainer_enabled` is true (repository variable `LLM_EXPLAINER_ENABLED` in staging and `PRODUCTION_LLM_EXPLAINER_ENABLED` in production, default false), the job also gets `LLM_EXPLAINER_ENABLED=true` and `ANTHROPIC_API_KEY_SSM_PARAM` (the API reads the same key for voice commands and receipt photos, below), pointing at the `SecureString` `/homeowner/staging/anthropic-api-key` a human creates (never in Terraform state); it then calls the Anthropic API over the internet. The switch only adds the Day Plan explanations (one call per planned Home, under the per-Home daily cap) and the weekly insights: the baseline plans every Day Plan either way, and the model never plans ([ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md)). The explanation calls have a 15 second budget per tick, the rank settle 10 seconds, the insight calls 15 seconds and the nudges a 30 second deadline, so the worst tick is 70 seconds and stays inside the 90 second timeout. **The deploy fallback**: `deploy-staging.yml` and `deploy-production.yml` set `TF_VAR_llm_explainer_enabled` from `LLM_EXPLAINER_ENABLED` (or `PRODUCTION_LLM_EXPLAINER_ENABLED`) and fall back to the old `LLM_ALLOCATOR_ENABLED` (or `PRODUCTION_LLM_ALLOCATOR_ENABLED`) while the old repository variables are still the ones set; once the maintainer renames them, the fallback can go (see `infra/README.md`). The timeout was raised from 60 because of the explanation step; a timed-out invocation is billed in full and is not retried. The nudges and the weekly insights run in this one function rather than a second one ([Daily Allocation](allocation.md), [ADR 0041](../adr/0041-the-weekly-insight-sends-names-chore-titles-and-the-readers-own-week-to-the-model.md)); the Lambda calls browser push services over the internet, still with no VPC or NAT. Staging only, the manual workflow `.github/workflows/replan-staging.yml` ("Replan staging", run by hand from main with a Home id) invokes this function synchronously with a replan event, using the staging deploy role's OIDC trust, and prints the outcome or fails with the error text. `infra/staging` sets `REPLAN_ENABLED=true` on the job (hard-coded, with no Terraform or repository variable, because staging is the only place it is ever on). The API has no permission to invoke the function and no variable naming it; the `lambda-container` module's optional `invoke_function_arns` input (default empty) stays but nothing passes it. An `aws_lambda_function_event_invoke_config` in `infra/staging` sets `maximum_retry_attempts = 0` on the job so a failed asynchronous invoke is not retried and does not replan a Home twice. The target does not retry: the job plans a Home at or after its Allocation time, and two overlapping invocations are safe because each Home is claimed under a lock. An EventBridge rule and an idle Lambda function bill nothing, there is no VPC, and the cost is about 2,900 short invocations a month. The deploy role needs `events:*` on `rule/homeowner-staging-*`, added in `infra/bootstrap`, which a human must re-apply before the deploy that creates the rule. In `infra/staging` and `infra/production`, a `locals` entry holds the per-Home daily LLM cap (`llm_daily_cap_per_home`, 3) and the monthly spend limit (`llm_monthly_spend_limit_usd`), and both the API and the job get `LLM_DAILY_CAP_PER_HOME` and `LLM_MONTHLY_SPEND_LIMIT_USD` from them, so `GET /admin/ai` shows what the job enforces. The limit is display-only and must be kept equal to the Anthropic Console's spend limit by hand; its value, 10, is a placeholder the maintainer must confirm.
- **Voice commands** ([Voice commands](backend.md#voice-commands)): the API Lambda gets two plain environment variables, `VOICE_ENABLED=true` and `ANTHROPIC_API_KEY_SSM_PARAM` (`/homeowner/<env>/anthropic-api-key`), and from them reads the Anthropic key at cold start and calls the Anthropic API over the internet, so the key is now read by the API too, not only by the Allocation and finance jobs when `llm_explainer_enabled` is on. Staging sets both unconditionally; production adds them only when `local.voice_enabled` in `infra/production/main.tf` is true, and it is `true` since the maintainer checked voice on staging; set it to `false` and the production API neither reads the key nor serves voice (the route answers 503), and Pantry receipt photos and the finance chat switch off with it, because both routes run whenever the API has the key (each answers 503 without one). No IAM changed: the API role already reads the whole `/homeowner/<env>/*` prefix. In staging the parameter already exists (it is required). In production it is now required too: without `/homeowner/production/anthropic-api-key` the API will not start (`config.go` refuses to start with voice on and no key). The voice switch is independent of `llm_explainer_enabled`. Voice adds no resource and nothing that bills while idle; its Anthropic spend is bounded by 20 calls per Resident per day. The Pantry's receipt reads add none either: the API Lambda calls SEFAZ over the internet (no VPC or NAT; the 10 second SEFAZ timeout and the 20 second photo read fit inside the API Lambda's 25 second timeout), and its photo reads are bounded by 10 per User per day. The finance chat adds none: a question is at most 5 model calls within 20 seconds, inside the same 25 second timeout, and questions are bounded by 20 per User per day ([The finance chat](backend.md#the-finance-chat)).
- `sw.js`, `index.html`, `registerSW.js` and the manifest are uploaded with `Cache-Control: no-cache`, so a new service worker is picked up after a deploy despite CloudFront's caching.
- **Terraform layout**: `infra/bootstrap` is applied once by a human with local state (state bucket, GitHub OIDC provider, one deploy role per environment). Shared modules are in `infra/modules`: `lambda-container`, `scheduled-job`, `http-api`, `neon-branch`, `budget`, `web`, `photos` and `auth`. `infra/staging` and `infra/production` are thin folders that wire them together, each with its own state key in S3 with native locking. Planned module: `push`. Details are in `infra/README.md`.
- No custom domain in v1; the PWA uses CloudFront's default HTTPS domain.

## CI/CD

```mermaid
flowchart LR
    PR["Pull request"] --> CH["a changes job per check: changed-apps.sh maps the diff to apps"]
    CH --> BT["backend-test: go vet, golangci-lint, go test -race, Postgres 16 service"]
    CH --> WT["web-typecheck: npm ci, typecheck, build, bundle budget"]
    CH --> E2E["web-e2e: build with dummy config, Playwright on Chromium"]
    CH --> AT["admin-typecheck: typecheck, Vitest, build"]
    CH --> IC["infra-check"]
    CH --> BC["bedrock-check: npm ci, typecheck, Vitest, showcase build"]
    CH --> RC["revenue-check: npm ci, typecheck, Vitest, build"]
    PR --> UI["ui-screenshots: web and Revenue Before / After / Artboard,<br/>changed artboards Before / After, or Bedrock showcase shots"]
    PR --> CR["Claude review"]
    UI -->|"design-pairs.sh waits up to 10 min, downloads the pairs"| CR
    BT --> M["Merge to main, by risk tier: a skipped check counts as passed"]
    WT --> M
    E2E --> M
    AT --> M
    IC --> M
    BC --> M
    RC --> M
    UI --> M
    CR --> M
    M --> DS
    subgraph DS["Deploy staging: one workflow, AWS access through OIDC"]
      direction LR
      chg["changes job: diff against the last successful run"]
      api["api job, if backend/ or infra/ changed: terraform apply, build image, migrate, push, apply, smoke test /healthz"]
      out["outputs job, if any frontend deploys: read-only terraform output"]
      web["web job, if web/ or infra/ changed: build the PWA, sync to S3, invalidate CloudFront, smoke test"]
      adm["admin job, deploy-admin.yml, if admin/ or infra/ changed"]
      rev["revenue job, deploy-revenue.yml, if revenue/, bedrock/ or infra/ changed"]
      chg --> api
      chg --> out
      api --> out
      out --> web
      out --> adm
      out --> rev
    end
    DS --> V["Human verifies staging, merges a promotion pull request from main into production"]
    V --> DP
    subgraph DP["Deploy production: same jobs, production role, homeowner-production-*"]
      direction LR
      pchg["changes job"] --> papi["api job"]
      papi --> pout["outputs job"]
      pout --> pweb["web job"]
      pout --> padm["admin job"]
      pout --> prev["revenue job"]
    end
```

Which checks run: every check workflow starts on every pull request (`release-order`, only on those into `production`, has no changes job), with a first job named `<check>-changes` that runs `.github/scripts/changed-apps.sh` (the one table mapping paths to apps: `backend/` (`backend/migrations/` also marks `scripts`), `web/`, `admin/`, `infra/`, `revenue/` (which also marks `scripts`), `bedrock/` with the root package files (which also mark `revenue` and `web`), `.oxlintrc.json` (the lint config, which marks `admin`, `bedrock`, `revenue` and `web`), `shared/` (which marks `admin`, `revenue` and `web`), `docs/design/homeowner/` for `web` and `scripts`, the rest of `docs/design/` for `scripts`, and any change under `.github/workflows/` or `.github/scripts/` for everything). The check job runs when its app changed, or when the changes job did not succeed, so a broken one cannot read as a skip. A skipped job reports `skipped`, which branch protection and `merge-by-risk.sh` count as passed, so every check is in `required_checks` (`scripts-test` too, for the `scripts` key); a workflow-level `paths:` filter would report nothing and a required check would wait forever. Without a usable base (an unknown commit, a rewritten branch) the script reports every app as changed. `mutation` is the exception to both: its `mutation-changes` job lists the changed source lines itself (`mutation-report.mjs --targets`), its last job fails when an earlier one did, and it is not in `required_checks` yet (#1307).

Which deploys run: the deploy workflows start with a `changes` job that runs the same script against the last successful run of the same workflow on the same branch (`gh run list --status success`), and with no base on `workflow_dispatch` or when no run is found, so everything deploys. `api` runs when `backend/` or `infra/` changed; each frontend runs when its own app or `infra/` changed, and also when `shared/` did (Terraform outputs are baked into the bundles); `outputs` runs when any frontend does. The last-success base, not the push's `before` commit, means a dropped or failed run's changes deploy next time. A docs-only change runs only `changes`. Repository variables that feed Terraform apply only on a deploy that runs `api`, so after changing one, run the deploy by hand.

Built: `backend-test.yml`, `web-typecheck.yml`, `web-e2e.yml`, `admin-typecheck.yml`, `infra-check.yml`, `bedrock-check.yml`, `revenue-check.yml`, `scripts-test.yml`, `stale-mentions.yml` and `mutation.yml` on pull requests, and `release-order.yml` on pull requests into `production` ([expand then contract](../../infra/README.md#migrations-expand-then-contract)). `stale-mentions.yml` holds the two checks with no app. `word-limits` runs `.github/scripts/word-limits.sh` on every pull request and fails when the agents' rule files or one of these pages pass their word limit ([development](../development.md#word-limits)). `stale-mentions` runs `.github/scripts/stale-mentions.sh` on every pull request and fails when the pull request removes a name that Markdown, artboards or code comments still mention ([development](../development.md#stale-mentions)). Its second step runs `.github/scripts/doc-rows.sh`, which fails when an ADR or a migration has no row in these pages, or a row has no file. `mutation` mutates the source lines a pull request changes and warns about each mutant no test catches; in `web/`, its `mutation-web-browser` job first runs what vitest left against the browser specs, under a deadline; it is not a required check yet, and fails only when a run breaks ([development](../development.md#mutation-check)). `revenue-check` runs Revenue's typecheck, lint, Vitest tests and build (from the root npm workspace, `-w @homeowner/revenue`) when a pull request touches `revenue/`, `shared/`, `bedrock/` or the root package files. `admin-typecheck` and `web-typecheck` also run `npm run lint` (oxlint with the two react-hooks rules, `/.oxlintrc.json`). `admin-typecheck`, `web-typecheck` and `web-e2e` also run for `shared/` (`shared/auth/` is the sign-in code the apps share: the session store and API client for admin and Revenue, the Cognito calls and password policy for the PWA and Revenue). `bedrock-check` (typecheck, lint, tests, showcase build) checks the shared design system package when a pull request touches `bedrock/` or the root package files; nothing deploys it ([Bedrock](bedrock.md)). After the build, `web-typecheck` runs the bundle budget (`npm run check:bundle`, `web/scripts/check-bundle-budget.mjs`). The build emits `dist/.vite/manifest.json` (`build.manifest`); the script walks from the entry through static `imports` only (lazy screens are not counted), gzips each JS file at level 9 and sums them. CSS is outside the budget. The check fails when the sum is more than 10% above `RECORDED_GZIP_BYTES`, a constant at the top of the script measured with the `env` of `web-typecheck.yml`. When growth is intended, set the constant to the measured size in the same pull request and say why; lower it after a size win. A missing manifest or entry also fails. The deploy workflows exclude `.vite/*` from the S3 sync, so the manifest is not served. `web-e2e` has no path filter (every check workflow runs on every pull request; see below), needs no secrets (it builds with the public dummy values in `web/.env.e2e`), caches the Chromium download, and uploads the Playwright report only when it fails. `deploy-staging.yml`, named exactly `Deploy staging`, runs on every push to `main`. Its `changes` job picks the jobs to run (see below). Its `api` job applies Terraform, builds the image, runs migrations before the new code goes live, and smoke tests `/healthz`. The `outputs` job (read-only: assume the role, `terraform init`, `terraform output`; no apply and no Neon key) runs after `api`, or alone when `api` is skipped, and exposes the API URL, buckets, distribution ids and Cognito values from the last applied state. The `web` job runs after it (`needs: [changes, outputs]`), so a frontend-only merge builds against the API already live. Because the CloudFront URLs are random, the staging `web` and `revenue` builds name themselves: they copy `staging-icons/` over `public/` (an amber icon) and build with `VITE_ENVIRONMENT=staging`, which appends "Staging" to the manifest name and the `<title>`, and shows a STAGING badge on every screen. `npm run dev` shows a LOCAL badge (`.env.development`). Production sets neither, so it looks as before. The `admin` job also runs after `outputs`, in parallel with `web`: it calls the reusable workflow `deploy-admin.yml` with the environment name, the caller's deploy role and the `outputs` job's outputs (API URL, Cognito ids, `admin_url`, `admin_bucket_name`, `admin_distribution_id`), so each environment's admin is built against its own API and published with its own role. It builds `VITE_ADMIN_URLS` from `ADMIN_URL_STAGING` and `ADMIN_URL_PRODUCTION` (this environment's own URL from Terraform), uploads like the web job, keeps old `assets/`, invalidates the distribution and smoke tests the root, a deep link, the API's CORS answer for the admin origin and a `401` from `GET /admin/me` without a token. The `revenue` job also runs after `outputs`, beside `web` and `admin`: it calls the reusable workflow `deploy-revenue.yml` with the environment, the deploy role and the `outputs` job's outputs (API URL, Cognito ids and password policy, `revenue_url`, `revenue_bucket_name`, `revenue_distribution_id`). It runs `npm ci` and `npm run build -w @homeowner/revenue` from the root (Revenue is a workspace member, beside `bedrock`), uploads hashed `assets/` as immutable and `sw.js`, `registerSW.js`, `workbox-*.js`, the manifest and `index.html` with `no-cache`, deletes stale objects except `assets/`, invalidates the distribution, and smoke tests the root, the deep link `/bills`, the API's CORS answer for the Revenue origin and a `401` from `GET /me/finance` without a token. `admin-typecheck.yml` checks `admin/`. `ui-screenshots.yml` makes every UI pull request show its screens: for a web or Revenue change (both, when both change) it shoots each changed screen as Before / After / Artboard, Before from main's build in a second worktree (`HEAD^1`, its own `npm ci` and build, served on port 4174 for web and 4176 for Revenue); for a change to only Homeowner or Revenue artboards it shoots Before (main's copy) and After of each state, and fails on an axe violation or a phone control under 48px; for a Bedrock-only change it shoots the showcase. It pushes the images to a `screenshots/<head branch>` branch and writes them into the description ([web](web.md#design-check) and [Revenue](revenue.md#design-check) Design checks, [ADR 0028](../adr/0028-render-design-artboards-in-ci-with-a-stand-in-for-the-canvas-runtime.md)). The second build doubled its `timeout-minutes` from 15 to 30; all 45 web pairs took 2m28s locally with Before and 1m37s without. A failure in the step that builds main is sent to `needs-human` by the fix loop, since it is not the pull request's to fix; `ui-screenshots-cleanup.yml` deletes the branch when the pull request closes. The Claude Code Review workflow (`claude-code-review.yml`) first runs `.github/scripts/design-pairs.sh`, which waits up to about 10 minutes for `ui-screenshots` on the head commit and downloads the pairs for the reviewer; when there are none, or the check failed or timed out, the review runs without them. The `agent-*.yml`, `claude*.yml`, `project-sync.yml`, `notify-ready-to-merge.yml`, `pr-risk.yml`, `merge-by-risk.yml` workflows run the team pipeline described in `CLAUDE.md`; the last two label each pull request into `main` with a risk tier and merge the agents' low-risk ones, and medium-risk ones the maintainer approved ([ADR 0015](../adr/0015-merge-agent-pull-requests-by-risk-tier.md), [risk tiers](../agents/pr-risk.md)). `deploy-production.yml`, named `Deploy production`, runs on every push to the `production` branch with the same six jobs against `infra/production`, under the role only that branch can assume. A ruleset on `production` requires the maintainer's approval, so agents that can deploy staging cannot deploy production.

## Cost against $20 a month (estimate)

Both environments together. Production doubles the storage-type items (ECR images, logs, S3) but adds nothing that bills while idle.

| Item | Expected | Why |
|---|---|---|
| Lambda, API Gateway, EventBridge | cents | Pay per request; nothing bills while idle |
| S3 and CloudFront | cents | Small static app |
| Admin app (S3 and CloudFront, per environment) | under 10 cents each | A few MB and a handful of maintainer requests a month, on top of the free tier |
| Revenue app (S3 and CloudFront, per environment) | under 10 cents each | One more bucket and distribution of a few MB, used by the few Users on the finance allowlist; nothing bills while idle |
| S3 photo bucket | fractions of a cent | A few hundred objects of about 100 KB; requests and transfer fit the free tier; pending uploads expire after a day |
| Cognito | free tier | Few users |
| Neon | free tier | One project per environment, scales to zero |
| SSM Parameter Store | free | Standard parameters |
| Anthropic API | a few dollars at most | Capped by a per-Home daily call limit (3 by default, spent by the Day Plan explanation call), a separate limit of 20 voice commands per Resident per day (about $0.0005 a call on Haiku, estimated, so about $1.20 a month for a Home of 4 using every one), 10 receipt photo reads per User per day (Pantry, only when SEFAZ cannot be read), 20 finance chat questions per User per day (each at most 5 calls), and a monthly spend limit set in the Anthropic Console (the AWS Budget does not see it; see `infra/README.md`) |

Rejected because they bill while idle: ECS Fargate with a load balancer, and a NAT Gateway (about $33 a month). Two AWS Budget alerts are built (module `budget`): $10 for the whole account and $5 for production by its `environment` tag. Figures are estimates, not measurements.
