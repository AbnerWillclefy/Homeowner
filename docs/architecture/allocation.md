# Daily Allocation

Related: [ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md) (supersedes the allocation part of [ADR 0004](../adr/0004-ai-allocates-behind-a-deterministic-referee.md)), [ADR 0025](../adr/0025-responsibility-binds-allocation-not-residents.md), [ADR 0001](../adr/0001-chores-come-due-in-flexible-windows.md), [ADR 0005](../adr/0005-ship-a-react-pwa-not-a-native-app.md), [ADR 0041](../adr/0041-the-weekly-insight-sends-names-chore-titles-and-the-readers-own-week-to-the-model.md). Terms: **Allocation**, **Day Plan**, **Task**, **Energy**, **Baseline**, **Restriction**, **Responsible**, **Rescue day** in [GLOSSARY.md](../../GLOSSARY.md).

Everything on this page is built.

## The parts

| Package (`backend/internal/`) | What it does |
|---|---|
| `allocation` | The pure rules: `Plan` (the baseline allocator) proposes a Day Plan and `Check` (the referee) returns every rule a plan breaks. No database, HTTP or clock: the caller supplies "today". |
| `dayplan` | The one orchestrator, `Planner`: loads the state from Postgres, plans, referees, stores the run, and runs the steps after planning. Also the Resident's actions on the plan. |
| `explain` | The pure rules of the explanation: the facts, the template, the check on model text, the fingerprint. |
| `insight` | The weekly insight. |
| `nudge` | The pushes that hang off the tick. |
| `llmalloc` | The Anthropic client the explainer and the insight share. |

`dayplan` reaches the insight, the rank ledger and the pushes only through small interfaces (`Insights`, `Settler`, `Nudger`), so each step can be off, and none can touch a plan.

The rule that matters: **only a plan that passes `Check` is stored, and the baseline is the only thing that proposes one.** The model writes explanations and weekly insights and never decides who does what. A proposal that errors or breaks a rule becomes a `rejected` run with nothing assigned, and the day is taken.

## The flow

```mermaid
flowchart TD
    EB["EventBridge schedule, every 15 min"] --> J["Allocation job: dayplan.RunDue"]
    J --> H{"Home's Allocation time reached in its timezone, and no run for its local date?"}
    H -->|no| X["skip"]
    H -->|yes| R["Lock the Home, then Refresh Tasks for the date the lock returned (one transaction)"]
    R --> L["Load State from Postgres: open Tasks, Energy learned from 4 weeks of Completions with today's floor, Restrictions, effective Preferences, last Completion per Chore, Category counts; Residents away today left out, the others' away dates in the next week kept"]
    L --> B["Baseline Plan: rescue-day Tasks first, then the daily queue"]
    B --> CK["Check: the referee"]
    CK -->|no violations| S["Store Day Plan and allocation run (allocator baseline)"]
    CK -->|violations or error| RJ["Store a rejected run, nothing assigned"]
    S --> EX{"After all Homes are planned: explainer switched on, explain budget left, a Resident has Tasks and is not resting, and Home under daily cap?"}
    EX -->|yes| EL["One LLM call for the Home: a headline and detail per Resident, validated, stored in day_plan_explanations; one explainer llm_call_events row"]
    EX -->|no, or the call fails| TP["No explanation row: the Day Plan view computes the template from the reasons; an explainer llm_call_events row when a Resident was to be explained"]
    EL --> ST
    TP --> ST["Settle the rank ledger: days 30 or more days old into rank_days, 10 second budget"]
    ST --> WI{"Weekly insight switched on, the Home's local date a Monday at or past its Allocation time (planned this tick or not), and the Resident has no row for last week?"}
    WI -->|"yes, the Resident did something last week, and insight budget left"| WC["Claim the weekly_insights row, one LLM call for that Resident, validate, store the texts; one insight llm_call_events row"]
    WI -->|"budget spent"| WR["Stop: the rest roll to the next Monday tick"]
    WI -->|no| N
    WC --> N
    WR --> N["Day Plan ready push for Planned Homes, then weekly insight ready for each stored insight; best-effort, logged, never fails the tick"]
    GR["POST /home/day-plan/me: Planner.PlanResident"] --> GF["Lock the Home, Refresh Tasks"]
    GF --> GR2{"Run for today?"}
    GR2 -->|none| GN["Create today's run, then plan that one Resident from the pool"]
    GR2 -->|rejected| GJ["Change nothing, report rejected"]
    GR2 -->|planned| RP["Plan that one Resident again by the two re-plan rules, Check, replace their Proposed assignments"]
    GN --> RP
```

- **Which Homes.** Every 15 minutes, the Homes whose local time is at or past their Allocation time and that have no run for their local date. A Home is planned once per local day.
- **One transaction per Home.** It locks the Home row, refreshes the Tasks, plans and stores; any error rolls all of it back. The lock order is always the Home, then its Chores. `GET /home/tasks` takes Chore locks and never waits on the Home, so the two cannot deadlock.
- **Yesterday's unfinished Tasks.** Nothing is moved or reset: a Task stays open until a Completion exists, and a Day Plan is keyed by date. Today's pool is the open Tasks not assigned in today's run.
- **The record.** `allocation_runs` keeps the pool with its reasons, each Resident's Energy, who refused a Task and any violations, because Energy and Restrictions change and could not be recomputed later. Assignments live only in `day_plan_assignments`. Reasons are ids, not prose.

## The rules

The hard rules, which `Check` enforces: a Resident's Energy, their Restrictions, the Chore's allowed weekdays, two distinct Residents on a two-person Task (each pays the full Effort), and the Chore's responsible Resident ([ADR 0025](../adr/0025-responsibility-binds-allocation-not-residents.md)). `Plan` and `Check` call the same helpers, so they cannot disagree. A Task that cannot be placed stays in the pool with a reason.

### Learned Energy

Energy is learned from what a Resident did, not declared ([ADR 0040](../adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md)): for each weekday, the mean Effort they completed on its last 4 dates, never above that weekday's Baseline. With no history, the Baseline. A weekday with no Baseline, or a 0 one, is a rest day and stays one. Today's value is raised to the smallest Task the Resident could do, so a day is never too small for any Task (`allocation/energy.go`).

### The order and the choice

`Plan` orders the Tasks by Essential, on time before overdue, the Category the Home completes most, deadline, Importance and lateness. It gives each to the best fitting Resident: who likes the Chore first, who dislikes it last, between two who dislike it the one who did it longest ago, then who has more Energy left. Preferences only choose among Residents who pass the hard rules, so a Chore everyone dislikes is still assigned and a Preference never outranks Importance.

### Rescue days

A Task more than 10 days overdue leaves the daily queue. It is proposed alone on its rescue day, the day in the next 7 on which its Resident has the most Energy (the first possible day from 17 days overdue, so a best day that keeps moving cannot postpone it forever), even when it costs more than that Energy: the one exception `Check` allows. Nothing is stored; the day is worked out afresh each time (`allocation/rescue.go`).

### Away periods (built)

A Resident can be away between two Home-local dates, inclusive (`user_away_periods`, see [data model](data-model.md)). Away today, they are left out of the plan, but can still take and complete Tasks. A period saved after today's plan returns their open Proposed Tasks to the pool (`Planner.GoAway`), with no reason that would tell housemates. Away later in the week, no rescue day lands on those days. An away day costs no Points ([backend](backend.md#ranks)) and gets no Day Plan ready push.

## Get my tasks right away

At the end of onboarding a Resident can be planned at once (`Planner.PlanResident`), by the right half of the diagram. It never undoes a choice: it replaces only the caller's own Proposed Tasks, keeps what they took, share with a partner or finished, and never proposes a refused Task again.

**Known gap:** when the Home has no run yet, this creates today's. The job then skips the Home, so Residents who did not press the button get no automatic plan until tomorrow. They can press it too.

## The Day Plan lifecycle

```mermaid
stateDiagram-v2
    Pool --> Proposed: Allocation assigns it
    Pool --> Taken: a Resident takes it
    Proposed --> Pool: refused with no penalty, or dropped by a re-plan
    Taken --> Pool: refused
    Proposed --> Done: completed or recorded
    Taken --> Done: completed or recorded
    Pool --> Done: completed from the pool, or recorded
```

A proposed Task is the Resident's until they refuse or complete it; there is nothing to accept. Every action runs in one transaction under the same Home lock as the job.

- **Take** asks the referee, but going over Energy and taking a Chore someone else is responsible for are the Resident's choice. A Restriction or a forbidden weekday is not. A two-person Task is never taken from the pool: only the Allocation hands it out, to both partners.
- **Complete** records what happened, so no Restriction refuses it. Either partner of a two-person Task completes it for both.
- **Record** and **correct** a Completion are the two actions any Resident of the Home may do for others, up to 29 days back ([ADR 0018](../adr/0018-a-resident-can-re-date-a-completion-up-to-30-days-back.md), [ADR 0031](../adr/0031-any-resident-can-correct-a-completions-time-and-residents.md), [ADR 0035](../adr/0035-voice-actions-may-apply-after-a-visible-timer-amends-0020.md)). Turn-taking, learned Energy and Points not yet settled read the corrected rows.
- **Points** are paid only for a Task the plan proposed to the Resident and they completed on its day; a Task taken from the pool earns nothing ([ADR 0038](../adr/0038-points-follow-the-day-plan-and-settle-after-the-correction-window.md), [backend](backend.md#ranks)).

## After planning

Every Home is planned before any later step runs. Each step is best effort: its failures and panics are logged and never change the tick's answer. Each has a time budget: 15 seconds of explanations, 10 of settling, 15 of insights and 30 of pushes, 70 in the worst case against the Lambda's 90.

### Day Plan explanations

- **Every planned Resident has one by construction.** The template is computed at read time from the recorded reasons, so a failed call, a crash or a re-plan can never leave a plan unexplained.
- **The model's text replaces it when there is one.** One call per Home, only for Residents who have Tasks and are not resting, within a daily cap per Home (`llm_calls`, reserved before the call so a failed one counts). `LLM_EXPLAINER_ENABLED` switches it on per environment.
- **It gets ids, numbers, reason ids and Categories only**, never a name, a Chore title or free text.
- **A stored text is shown only while it is true.** It carries a fingerprint of the Energy and assignments it was written for; after a re-plan, a refusal or a take they differ and the template returns.
- **Model prose is advisory.** Its length, markup and links are checked, not its claims. The reason on each Task card is the ground truth.
- **Both languages are written**, because the backend does not know a Resident's (ADR 0006).

### The weekly insight

Each Monday, once the Home's Allocation time has passed, each Resident gets a short reading of their past week and one recommendation ([ADR 0041](../adr/0041-the-weekly-insight-sends-names-chore-titles-and-the-readers-own-week-to-the-model.md)). It does not depend on the Home being planned by this tick.

- **Claimed before the call.** The Resident's `weekly_insights` row is inserted first, so there is at most one call per Resident per week, and a failed one is not retried. That is why it needs no daily cap.
- **One call per Resident, never one per Home.** Each call carries one reader's own Energy, Restrictions and ranks; a call per Home would put every Resident's health-related data into a text the others read. The facts sent are in [system context](system-context.md#what-leaves-for-the-model).
- **When the budget runs out**, the rest wait for the next Monday tick, unclaimed.
- **No template stands in**: a failed Resident has no insight that week.

### Pushes

The tick sends Day Plan ready to the Homes it planned, then weekly insight ready for each insight it stored. A row in `nudges` is claimed before each send, so a push goes out at most once per Resident, kind and date; a crash loses one rather than sending two ([ADR 0005](../adr/0005-ship-a-react-pwa-not-a-native-app.md)). No name, Task title or insight text crosses the push provider.

The pushes and the insight run in this Lambda, not in functions of their own as [ADR 0008](../adr/0008-scheduled-jobs-run-as-a-second-lambda-from-the-api-image.md) suggests: they hang off the same Allocation time, and the budgets above isolate them. The insight moves out if the worst case nears the timeout.

### LLM call events

Each explainer or insight attempt, skipped ones included, writes one `llm_call_events` row of ids, numbers and an outcome, which feeds the [admin dashboard](admin.md). It is best effort; `llm_calls` stays the authority for the cap.

## Replan one Home (staging only)

The manual "Replan staging" workflow makes the function delete a Home's plan for today and plan it again, to see a fresh one without waiting a day. The function refuses the event unless `REPLAN_ENABLED=true`, which only staging sets. The daily cap still applies, and it writes no weekly insight.
