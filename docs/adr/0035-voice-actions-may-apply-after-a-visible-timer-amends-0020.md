# 0035: Voice actions may apply after a visible timer; names and earlier turns reach the model (amends 0020, 0029 and 0031)

[ADR 0020](0020-voice-commands-send-chore-titles-and-the-residents-words-behind-a-confirmation.md) made every voice command wait for the Resident's Confirm, and leaned on that tap to close prompt injection. In use, the tap is the friction: "I did the dishes" needs a second step that a tap on the Day Plan does not. Voice also cannot say "Ana and I cleaned the garage yesterday" today: the model is never told who lives in the Home or what day it is, each command starts from nothing, so "no, the day before" cannot correct the last one, and a Completion must name exactly the Chore's number of people ([ADR 0031](0031-any-resident-can-correct-a-completions-time-and-residents.md)). The voice commands epic (#1090) turns the voice Sheet into a short conversation whose proposed actions apply themselves unless the Resident cancels. This ADR records what changes, and what still limits prompt injection once the tap is gone.

## Decision

- **Task actions and Completions proposed by voice apply when a visible timer ends.** The timer lasts 3 seconds, plus 1 second for each extra action that will be sent. Actions already recorded (`already_recorded`) are not sent and do not count.
- **The timer never runs** when any of these holds; the Resident taps Confirm instead:
  - an action creates or edits a Chore (`create_chore`, `edit_chore`);
  - part of the command was not understood (`status: "partial"`);
  - a pick is open (a Chore, Task or person the Resident must choose). The timer starts once the last pick is made, unless another gate holds;
  - the per-device setting "Confirm voice actions" is on. It replaces the timer with Confirm, as WCAG 2.2.1 asks of a time limit and as Bedrock's default that a Toast with an action never times out already does (the PWA's undo Toasts opt out, ADR 0029). It is stored in the browser, like the theme and the locale, not on the server.
- **The server still only interprets; the browser applies.** Applying still sends each action, one at a time, to an existing route that authorises and validates again. Completions go to `POST /home/chores/{id}/completions`.
- **What reaches the model, in addition to ADR 0020's list:**
  - the Home's Residents: id, display name (null when a User has none, never the email), and which one is the speaker;
  - today's date and weekday in the Home's zone;
  - up to 4 earlier turns of the open conversation, since the last apply: each turn's transcript (at most 500 characters) and the pending actions as data. The server re-validates those actions like model output, keeping only ids from the set it sent.
- **Still never sent:** Energy, Restrictions, Preferences, Check-ins, emails, and anything from another Home.
- **Unchanged:** the model has no read tools and no MCP server; its free text is never shown, the name of a new Chore from `create_chore` staying the one exception; transcripts, earlier turns included, are neither stored nor logged.
- **A Completion names at least the Chore's `people`, not exactly that many** (amends ADR 0031). It may name any current Residents of the Home, with no repeats, and is dated from today back to today-29 in the Home's zone, never before the Chore's latest Completion. "Ana and I cleaned the garage" on a one-person Chore names both. `PATCH /home/completions/{id}` accepts the same count.
- **Drained and Restrictions no longer block recording a Completion**, Concluir included: a Completion records what happened. They still block Accept and Take. ADR 0020's safety story leaned on every endpoint re-checking Restrictions on apply; for Completions they no longer do. Allocation still gives a Drained Resident no Tasks.

## What limits prompt injection now

The confirmation was what closed injection (ADR 0020). Without it on every action, these five limits hold:

1. **Nothing a Resident typed is persisted from model text without a tap.** A Chore create or edit always waits for Confirm.
2. **What applies alone is bounded, id-checked and correctable.** Task actions and Completions use only ids from the set the server sent, for the speaker's own Home, through routes that authorise again. A wrong Completion is corrected in the Home history (ADR 0031) and a refused Task can be taken back. At most 5 actions run per call and 20 calls per Resident per day.
3. **The only injection sources are this Home's own Residents:** the Chore titles and display names they typed. Any of them can already record a Completion for someone else by tap, so voice grants nothing new at the API.
4. **Every action is shown before it applies,** in the app's own words, with a visible countdown and Cancel. The setting removes the countdown entirely.
5. **The model's free text is never shown, and it has no read tools.** Nothing it says reaches the screen except a new Chore's name, which waits for Confirm, and it cannot read data or reach outside the Home.

## Alternatives rejected

- **Keep Confirm on every voice command:** this is the friction the epic removes.
- **The server applies the actions directly:** a second path through every route's rules, and no moment for the Resident to see and cancel.
- **Send Residents as aliases, not names:** the model cannot match "Ana" to a Resident without the name.
- **Apply Chore creates and edits on the timer too:** a new or changed Chore persists model text and changes future Allocation, so it is not cheaply corrected.

## Consequences

- Resident display names, today's date and up to 4 earlier transcripts now reach Anthropic for Homes that use voice. Energy, Restrictions and emails still do not.
- A misheard command can apply when nobody cancels. It is bounded by the gates, Cancel, the setting and correctable Completions; there is no undo after it applies.
- Each call sends more text (up to about 5 times the transcript), still under the 20 calls per Resident per day.
- Back-dated Completions move the next window of a Chore. Refusing a date before the Chore's latest Completion keeps the schedule's order.
- A future Chore change applied without Confirm, a read tool, or an MCP server needs a new ADR. Every change to the prompt is still reviewed against the "still never sent" list.
- [ADR 0029](0029-undoable-task-and-chore-actions-are-sent-when-their-toast-closes.md)'s "Voice is out of the hold" still holds, but its reason is now the timer and Cancel, or Confirm, not a confirmation on every command.
