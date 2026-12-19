# Plan from what Residents do, with the baseline as the only allocator

Supersedes the allocation part of [ADR 0004](0004-ai-allocates-behind-a-deterministic-referee.md): the LLM no longer proposes the Day Plan, and the evals go. 0004's deterministic referee (`Check`) and baseline allocator (`Plan`) stay. Amends [ADR 0003](0003-only-broken-commitments-break-a-streak.md) and [ADR 0014](0014-a-day-with-any-completion-keeps-the-streak.md): there is no Commitment any more, so nothing breaks a Streak.

## Context

Production data showed that Residents follow less of the Day Plan over time. Same-day completion of proposed Tasks fell from about half to under a tenth in two months. Three causes stood out:

- **Overdue Tasks crowd the plan.** Tasks overdue by more than ten days are almost never done, yet lateness put them at the top of every plan.
- **Declared Energy is wrong.** Energy set at the Check-in was highest on the days Residents did the least.
- **The LLM allocator did not pay.** It completed no more than the baseline, and about half its calls timed out, so the baseline made those plans anyway.

The feature request #1157 changes how the Day Plan is made so a Resident can follow it. The ranks ADR, [ADR 0038](0038-points-follow-the-day-plan-and-settle-after-the-correction-window.md), already assumes this Day Plan: no Commitment, Take writes a `taken` assignment, and a rescue day is an assignment with its own reason.

## Decision

**The baseline is the only allocator.** The Day Plan is made by the deterministic `Plan` in `backend/internal/allocation` alone, and `Check` still referees every plan. The LLM allocator (`llmalloc.Propose`) and the evals that compared it with the baseline are removed. The LLM still writes the Day Plan's explanations, behind its own switch, `LLM_EXPLAINER_ENABLED` (until now the explainer was switched on by `LLM_ALLOCATOR_ENABLED`). Bringing an LLM back into planning needs a new ADR.

**Learned Energy, per weekday.** A Resident's Energy for a weekday is learned from what they did, not declared:

- It is the mean of the Effort the Resident completed on that weekday over the **4 previous same weekdays**, rounded up, and capped by the Baseline for that weekday.
- A day's completed Effort is the sum of the full current Effort of every Task on whose Completion the Resident is named. Pool Tasks and Completions recorded by someone else count. A two-person Task counts its full Effort for both partners.
- Today is excluded, so a re-plan later in the day sees the same Energy as the morning plan.
- **A new Resident** averages only over the same weekdays since they joined the Home. Otherwise the weeks before they joined would count as zeros and cut their Energy.
- A Resident with no Completion in those 28 days uses the Baseline.
- An unset or 0 Baseline day is 0: a rest day.

**The floor, today only.** Today's Energy is raised to a floor so at least one Task can be proposed. The floor is the smallest current Effort among the daily-queue Tasks the Resident is eligible for today, capped by today's Baseline. A 0 Baseline day therefore stays a rest day. The floor applies to today's plan only, not to the other weekdays used to choose a rescue day.

**Task order.** `Plan` considers Tasks in this order, each key breaking ties of the one before:

1. Essential first.
2. On-time before overdue.
3. Category: the Categories the Home completed most in the last 4 weeks first. The counts are Home-wide, because the Task order is the same for every Resident; Preference then picks the Resident.
4. Deadline today, then Importance, then lateness.
5. Task ID, so the order is total.

Between Residents, Preference and turn-taking still choose, as before.

**Rescue day.** A long-overdue Task is proposed alone on a day the Resident is likely to do it:

- A Task leaves the daily queue when it is overdue by **more than 10 days** (today minus the end of its window). It waits in the pool with the reason `awaiting_rescue`.
- Its rescue day is chosen from a window of **today and the 6 days after**. Today must be in the window, or a Task could never be rescued before the guard.
- The day chosen is the one with the highest learned Energy for the eligible Resident who ranks first. Ties go to the earliest day. Only the Chore's allowed weekdays count.
- A two-person Task needs both partners on the same day. A pair is judged by the smaller of the two Energies on each day, and the day where that is highest wins.
- **The guard.** Learned Energy changes, so the chosen day could keep moving forward. A Task overdue by **17 days or more** (10 + 7) goes on its first eligible day.
- On its rescue day the Resident's plan is that Task alone, with the assignment reason `rescue_day`. One rescue Task per Resident per day.
- Nothing is stored. The rescue day is recomputed each day by one pure function that `Plan` and `Check` share, as they share `WeekdayAllowed`, so the two cannot disagree.

**The referee's one exception.** `Check` accepts one Task above the Resident's Energy only when it is the Resident's whole plan and today is that Task's rescue day for them. Every other rule of the referee is unchanged.

**What goes.**

- The Check-in, with its day-only Restrictions and its reminder push. Lasting Restrictions stay. The Baseline stays editable on Me.
- The Commitment: Accept and Accept all. A Task in the Day Plan is refused or completed. Take only adds the Task to the Resident's day.
- The Streak's Break. With no Commitment, the Streak only grows or pauses until ranks replace it (ADR 0038). Past Streaks are not frozen: they are recomputed on read, so Streaks broken in the past may join up and grow.

## Alternatives rejected

- **Keep the LLM allocator and fix its timeouts.** It did not complete more than the baseline when it answered, so a faster LLM buys nothing yet, and its calls cost money.
- **Keep the Check-in alongside learned Energy.** Declared Energy was the signal that disagreed with what Residents did, so keeping it would keep the error the change removes.
- **The maximum of the last 4 same weekdays instead of the mean.** It resists ratchet-down better, but one unusual day would set the Energy for a month. The mean, rounded up, with the floor and the Baseline as bounds, was chosen.
- **Each Resident's own Category counts.** The Task order is global and Preference already chooses the Resident, so per-Resident counts would add a second preference signal.
- **Store the rescue day.** A stored day would go stale when Energy, Restrictions or Away change, and would need its own writes and cleanup. Recomputing it is cheap, and the 17-day guard stops it moving forever.
- **Expire or skip long-overdue Tasks.** Out of scope for #1157: an overdue Task never expires, and Effort build-up is unchanged.

## Consequences

- Fewer moving parts and no allocator spend. The referee stays, so the rules 0004 required still hold on every plan.
- **Ratchet-down.** When Energy follows what was done, a quiet week lowers the next weeks' plans, and a smaller plan can lead to less done. Two bounds hold it: the floor always lets one Task be proposed today, and the Baseline caps Energy from above, so learned Energy never asks for more than the Resident said is usual. The Baseline is also the fallback when there is no history.
- A rescue day is the one case a Resident gets a plan above their Energy. It is bounded to one Task, alone, on their best day of the next seven, or on the first eligible day once the Task is 17 days overdue.
- The rescue day is not in the API, because it is not stored. The pool can say a Task waits for a better day, not which day.
- Old PWA builds still installed on phones call Accept and the Check-in and get 404s once the routes are removed (#1189). The web changes ship first to keep that window short.
- The Check-in, Commitment and reminder data are dropped by a contract migration (#1190), and its Down migration cannot bring them back.
- The admin app's LLM-versus-baseline numbers and the allocator step of its funnel go. Old `llm_call_events` and `allocation_runs.allocator` values stay as history; new runs record `baseline`.
- The rule that the model gets ids and numbers only was written in the `llmalloc` package comment; [ADR 0041](0041-the-weekly-insight-sends-names-chore-titles-and-the-readers-own-week-to-the-model.md) states it now, and #1187 moves the comment.
