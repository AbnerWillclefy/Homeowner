# The weekly insight sends names, Chore titles and the reader's own week to the model

The rule so far: the Allocator and the explainer send the model opaque ids, numbers and fixed vocabulary only, never names, emails, Chore titles or any text a User typed. Names, Chore titles and health-related data (Energy, Restrictions) then stay readable only in our database, and nobody can inject a prompt through a Chore title. The rule is written in the `llmalloc` package comment, not in [ADR 0004](0004-ai-allocates-behind-a-deterministic-referee.md), and that comment goes away with the LLM allocator (#1187), so this ADR states it here. Four exceptions already send more: the Categorizer ([ADR 0019](0019-take-bank-data-from-pluggy-with-per-user-credentials-encrypted-by-the-app.md)), voice commands ([ADR 0020](0020-voice-commands-send-chore-titles-and-the-residents-words-behind-a-confirmation.md), amended by [ADR 0035](0035-voice-actions-may-apply-after-a-visible-timer-amends-0020.md)), receipt photos ([ADR 0026](0026-read-grocery-receipts-from-sefaz-with-an-ai-read-photo-as-a-confirmed-fallback.md)) and the finance chat ([ADR 0027](0027-the-finance-chat-sends-a-users-own-finances-to-the-model-through-read-only-tools.md)). The weekly insight (#1159) has to say things like "the floors stalled while you were restricted from kneeling", which cannot be written from ids. This ADR makes it the fifth exception and records its limits. The budget is still under $20 a month with nothing billing while idle ([ADR 0002](0002-mirror-the-work-stack.md)).

## Decision

- **Only the weekly insight step of the Allocation job makes the exception.** The Allocator and the explainer keep "ids and numbers only". The step makes one call per Resident per week, writes for that Resident only, and its text is shown only to them.
- **One call per Resident, never one per Home.** A call per Home would put each Resident's own Energy and Restrictions in a prompt whose output another Resident reads. The privacy test relies on this: each request carries one reader's private data and no one else's.
- **Sent:**
  - the reader's display name and their housemates' display names (null when unset);
  - the week's dates in the Home's time zone;
  - for the Home: the titles and Categories of the Chores done, pooled or left open in the week, and the titles of the Chores refused in the week. A refusal is recorded per Task with no Resident (`reasons.refuse`), so refusals are sent per Home, never as who refused;
  - for each Resident: Tasks proposed (kept), taken from the pool, done, and Effort done;
  - the reader's own Energy for each day, as the Day Plan used it;
  - the reader's own Check-in levels, while the Check-in exists (#1157 removes it); the job does not send them today;
  - the reader's own lasting Restrictions: Demand level (`user_demand_restrictions`, as the Demand's fixed name) and Chore level (`resident_chore_restrictions`, as the Chore title). Day-only Restrictions from a Check-in are not sent;
  - the reader's own Points earned in the week (gains only) and Tier at its start and end ([ADR 0038](0038-points-follow-the-day-plan-and-settle-after-the-correction-window.md); sent since #1182). Never a housemate's, never the nickname.
- **Never sent:** emails, photos, Preferences, any housemate's Restrictions, Energy or Check-ins, Finances or Pantry data, anything from another Home, and no row ids. Each call is about one Resident, so the answer needs no id to match. A test walks every request the model receives against this list.
- **What is kept:** the validated text, in both locales, in `weekly_insights`, deleted with the Resident. The prompt is never stored or logged. `llm_call_events` gets rows with `service = 'insight'` holding ids, numbers and fixed vocabulary only ([ADR 0017](0017-operate-through-a-separate-admin-app-per-environment.md)).
- **The output is advisory plain text:** one summary and exactly one recommendation, validated for length and for no markup, links or control characters. The model has no tools and its text starts no action.
- **It runs inside the Allocation Lambda,** after planning and explaining, before the pushes. This departs from [ADR 0008](0008-scheduled-jobs-run-as-a-second-lambda-from-the-api-image.md)'s "a new function per job", as the nudges already do, because the step hangs off the same Home-local Allocation time. The tick's worst case becomes 80 s of the 90 s timeout while the LLM allocator exists, and 60 s once #1187 removes it. The step moves to its own function if the worst case nears the timeout.

## Why there is no referee

As in ADR 0027, a referee checks a proposal against rules, and free text has none. Prompt injection is limited by structure: the only sources of text are the Home's own Residents, the model has no tools, and its text starts nothing. The worst case is odd text shown to one Resident, who can dismiss it.

## Alternatives rejected

- **Ids only, as the explainer does:** the text could not name a Chore or a person, which is the point of the feature.
- **Every Resident's Restrictions:** the prompt cannot stop the model from mentioning a housemate's health-related limits in another Resident's text.
- **One call per Home:** cheaper, but it mixes every Resident's private data into a prompt whose output each of them reads.
- **A template fallback when the call fails:** it says nothing the Day Plan does not already say.

## Consequences

- Display names, Chore titles and Categories, and the reader's own Energy and Restrictions reach Anthropic weekly for every Home with the LLM on.
- The push that announces an insight carries no insight text ([ADR 0005](0005-ship-a-react-pwa-not-a-native-app.md): it is a nudge, the card is the product).
- The insight shares the Anthropic monthly spend limit; at most one call per Resident per week bounds it, and `/admin/ai` shows its share.
- Every change to the insight prompt or facts is reviewed against "Never sent".
- Sending a housemate's health-related data, or giving the insight a tool or an action, needs a new ADR.
