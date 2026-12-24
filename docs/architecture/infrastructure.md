# Infrastructure and delivery

Related: [ADR 0002](../adr/0002-mirror-the-work-stack.md), [ADR 0005](../adr/0005-ship-a-react-pwa-not-a-native-app.md), [ADR 0008](../adr/0008-scheduled-jobs-run-as-a-second-lambda-from-the-api-image.md). Terms: **Allocation** in [GLOSSARY.md](../../GLOSSARY.md). Operating it (secrets, first deploy, spend limits): [`infra/README.md`](../../infra/README.md).

Everything here is built unless marked planned: the local stack, two environments on AWS defined in Terraform under `infra/`, checks on every pull request, a staging deploy on every merge to `main`, and a production deploy when `main` is promoted to the `production` branch.

## Local (built)

`docker compose up` starts Postgres 16 and the API, which migrates on start (in Compose only). The three front ends run with `npm run dev` on ports 5173 (PWA), 5174 (admin) and 5175 (Revenue), the only origins Compose's CORS setting allows.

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
    pbranch(["push to production"]) -- "OIDC sub ref:refs/heads/production or environment:production" --> oidc --> rprod --> prodset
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

### What runs

- **Lambda** runs code on demand and bills per use. The Go code is one container image in ECR, run as three functions with different commands: the API, `events` (the [Allocation job](allocation.md), every 15 minutes) and `finance-events` (the [finance sync](backend.md), every hour). The deploy builds and pushes one image.
- **Neon** is hosted Postgres reached over the internet with the normal Postgres protocol, so there is no VPC and no NAT Gateway.
- **The two jobs have no URL.** They are not behind the HTTP API, and only their EventBridge rule may invoke them. Each has its own role, which may read exactly the SSM parameters it is given, so the Allocation job cannot read the finance encryption key. A failed run is not retried; the next tick covers it.
- **On staging only**, the manual "Replan staging" workflow may also invoke the Allocation job, through the deploy role. The API cannot.

### Web hosting

Each front end is a private S3 bucket behind its own CloudFront distribution (module `web`), on CloudFront's default HTTPS domain; there is no custom domain in v1. CloudFront is the only reader, through Origin Access Control: it signs its requests, so the bucket has no public access.

- **Browser routes.** A path such as `/home` is not a file in S3, so CloudFront answers its 403 and 404 with `/index.html` and status 200, and the app handles the route. The gotcha: **a missing file also answers 200 with HTML**. A missing photo must be caught by the image's `onerror`, not by a status.
- **Old hashed files stay.** A tab still running the previous version loads its screens on demand from files under `assets/`, so a deploy never deletes them. They pile up, small and cheap. A lifecycle rule by age would be wrong: an unchanged file keeps its original date and would be deleted while still in use.
- **The app shell is never cached** (`index.html`, the service worker, the manifest), so a new version is picked up after a deploy.
- **CORS is per environment.** Each API trusts only its own environment's three origins, so staging's admin cannot read the production API from a browser. CORS is not access control: the admin and finance guards are in the API.

### Resident photos

A private bucket, served by the PWA's distribution under `/avatars/*` ([ADR 0012](../adr/0012-serve-resident-photos-from-a-private-bucket-through-the-web-cloudfront.md)). The browser uploads to `pending/<userId>/` with a presigned URL, and the API copies a confirmed photo to `avatars/` under a random name. CloudFront may read `avatars/` only, so an unconfirmed upload is never served, and it expires after a day. Only the API's role can write. A deleted photo can be served from cache for up to a day.

### Sign-in

One Cognito user pool per environment and one app client for the three front ends, with no client secret, because a browser cannot keep one. There is no hosted UI: each app calls Cognito with its own forms, and the API verifies the ID token. ID and access tokens last 60 minutes, refresh tokens 30 days. The pool has deletion protection, because changing its sign-in attribute replaces it and deletes its users.

The password rules are written only in the pool. The deploy carries them into the builds, so the sign-up screen shows exactly what the server enforces, with no runtime fetch (Revenue gets them the same way):

```mermaid
flowchart LR
    pool["user pool<br/>password_policy block"] --> mod["module.auth output<br/>password_policy"]
    mod --> stg["infra/staging output<br/>cognito_password_policy"]
    stg --> api["deploy-staging.yml<br/>outputs job"]
    api --> env["web job build env<br/>VITE_PASSWORD_POLICY"]
    env --> bundle["web bundle<br/>read by passwordPolicy.ts"]
```

### Secrets and settings

Secrets are SSM `SecureString`s. A human creates the VAPID private key, the Anthropic key and the finance encryption key with the AWS CLI, **so their values never enter Terraform's state**. The database URLs are different: Terraform writes the ones Neon gives it, so the state holds them, in a private, encrypted bucket. A function gets the parameters' names and reads them all in one call at cold start. A call that fails stops the start. What happens without one:

| Parameter (`/homeowner/<env>/...`) | Read by | Without it |
|---|---|---|
| `database-url` | all three | Nothing runs |
| `vapid-private-key` | all three | With no public key set either, push is off and everything else runs. With only one of the two, nothing starts |
| `anthropic-api-key` | the API; the two jobs when `llm_explainer_enabled` is on | Voice, receipt photos and the finance chat answer 503, or the function refuses to start if voice or the explanations are switched on. With the switches off, every Day Plan is still planned |
| `finance-encryption-key` | the API and the finance job | The finance routes answer 503. **Never overwrite one in use**: saved bank credentials become unreadable |
| `finance-allowlist` | the API and the finance job | Terraform creates it with a value that allows nobody, and ignores later edits |

Two switches, independent of each other: `llm_explainer_enabled` (a repository variable) turns on the explanations, the weekly insight and the Categorizer; voice is on in both environments, set in each root. The monthly LLM limit is display-only and must be kept equal to the Anthropic Console's by hand; the daily caps are enforced in code.

### Terraform layout

`infra/bootstrap` is applied once by a human with local state: the state bucket, the GitHub OIDC provider and one deploy role per environment. **A deploy that needs a new permission waits for a human to re-apply it.** Shared modules are in `infra/modules`. `infra/staging` and `infra/production` wire them together, each with its own state key. Planned module: `push`.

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

### Which checks run

Every check workflow starts on every pull request. A first job runs `.github/scripts/changed-apps.sh`, the one table mapping paths to apps, and the check runs only when its app changed. A skipped job counts as passed for branch protection and for the automatic merge; a workflow-level `paths:` filter would report nothing, and a required check would wait forever. The script fails safe: when it cannot tell what changed, everything runs.

Some checks belong to no single app:

- **`stale-mentions`** and **`word-limits`** keep the docs true and short ([development](../development.md#stale-mentions)).
- **`mutation`** mutates the source lines a pull request changes and warns about each mutant no test catches; in `web/`, the browser specs also judge what vitest left. It is not a required check yet, and fails only when a run breaks ([development](../development.md#mutation-check)).
- **`ui-screenshots`** shoots each changed screen beside its artboard, for the reviewer and the description ([development](../development.md#the-ui-screenshots-check)).
- **`release-order`** runs only on pull requests into `production` and stops a destructive migration from going out before the code it depends on ([expand then contract](../../infra/README.md#migrations-expand-then-contract)).

`web-typecheck` also fails when the first download grows more than 10% over a recorded size (`web/scripts/check-bundle-budget.mjs`), so growth is a decision, not an accident.

### Which deploys run

The deploy's `changes` job runs the same script against the last **successful** deploy, not the previous commit, so what a failed run left out deploys next time. A manual run deploys everything. A change to `infra/` deploys every front end, because Terraform outputs are baked into the bundles. Repository variables that feed Terraform apply only on a deploy that runs `api`.

- **Order.** The `api` job applies Terraform, builds the image, runs the migrations and only then swaps the function, so every migration must work with the previous release. The front ends follow, each built against the API already live and smoke tested.
- **Access.** GitHub assumes an AWS role through OIDC, with no stored keys. The production role trusts the `production` branch and the GitHub Environment of the same name, which accepts only that branch, and a ruleset there requires the maintainer's approval, so agents that can deploy staging cannot deploy production.
- **Telling them apart.** Staging builds carry an amber icon, "Staging" in the name and a badge on every screen.

The remaining workflows (`agent-*.yml`, `claude*.yml`, `pr-risk.yml`, `merge-by-risk.yml` and others) run the team's pipeline, described in `CLAUDE.md` ([ADR 0015](../adr/0015-merge-agent-pull-requests-by-risk-tier.md), [risk tiers](../agents/pr-risk.md)).

## Cost against $20 a month (estimate)

Both environments together. Nothing bills while idle; figures are estimates, not measurements.

| Item | Expected | Why |
|---|---|---|
| Lambda, API Gateway, EventBridge | cents | Pay per request |
| S3 and CloudFront, three small apps and the photos | cents | A few MB each, on top of the free tier |
| Cognito, SSM | free | Few users; standard parameters |
| Neon | free tier | One project per environment, scales to zero |
| Anthropic API | a few dollars at most | Daily caps in code for each use, and a monthly limit set in the Anthropic Console, which the AWS Budget does not see |

Rejected because they bill while idle: ECS Fargate with a load balancer, and a NAT Gateway (about $33 a month). Two AWS Budget alerts are built: $10 for the whole account and $5 for production.
