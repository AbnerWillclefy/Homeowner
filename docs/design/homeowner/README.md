# Homeowner PWA screens

The approved design for the PWA on Bedrock (epic #882). It was first copied from the design canvas; the repo is now its source, drawn by the `designer` agent ([ADR 0036](../../adr/0036-a-designer-agent-owns-the-artboards-in-the-repo-amends-0028.md)). Each `.dc.html` file is one artboard: its markup is the layout to build, its `<script>` holds the sample data and interactions. They load the canvas's `support.js` runtime, which the repo does not have, so they do not open in a plain browser; read them as source. The `ui-screenshots` check renders them outside the canvas with its stand-in, `.github/scripts/dc-runtime.js` (ADR 0028), together with `home.css`, which is copied here and fails the check if it goes missing. `web/e2e/pairs/screens.ts` maps every artboard to a screen of the app or says why it has none; a test fails when a file here has no entry.

These artboards are what screens are built and reviewed against. A design change comes through the design stage (`docs/agents/design.md`): the designer opens a pull request of artboards that merges, with the maintainer's approval, before any ticket builds on it. An engineer edits an artboard only to make it render as its own CSS declares (the `ui-screenshots` check fails an element shorter than its declared px height, ADR 0030). When a pull request changes only artboards, the `ui-screenshots` check shows Before (main's copy) and After of each changed artboard in each state its props declare (`.github/scripts/artboard-screenshots.mjs`).

**Phone only.** There are no desktop artboards: the PWA is declared phone only (`PRODUCT.md`, Bedrock's Layout and responsiveness). There are no English artboards either: the English UI follows the pt-BR wording through the catalogs. Every artboard takes the prop `theme` (`dark` or `light`); `BottomBar` takes `active` instead.

Classes map to the code like this:

- `br-*` are Bedrock components (`docs/design/bedrock/components/`). Core ones are built in `bedrock/src/components/`, and the Home layer (`br-chore`, `br-effort`, `br-energy`, `br-task`) in `bedrock/src/home/`.
- `br-step-indicator*` in the onboarding artboards is the **step indicator**, not the built `Stepper` (see Naming below).
- `hm-*` are the page layout, drawn by [`home.css`](home.css), copied from the canvas: the phone frame (`hm-phone`, `hm-scroll`), the header (`hm-head`, `hm-title`, `hm-sub`, `hm-logo`, `hm-head--logo`, `hm-sr`, `hm-tools`, `hm-bar`, `hm-back`), sheets and dialogs (`hm-overlay`, `hm-sheet*`, `hm-dialog`), the voice conversation (`vs-*`: bubble, card, countdown label; local, Bedrock has no bubble), the toast (`hm-toast`), lists and rows (`hm-list`, `hm-item*`, `hm-check`, `hm-box`), fields (`hm-field`, `hm-label`, `hm-input`, `hm-seg`, `hm-caption`) and the onboarding column (`hm-auth`, `hm-foot`). In code they belong to the PWA's frame (`web/src/app/components/PageFrame.tsx`, `Shell.tsx`) or to the Bedrock component of the same role (`Sheet`, `Toast`, `PageHeader`, `SegmentedControl`, `Checkbox`). `home.css` is not the spec: the code builds these roles, it does not import the file.
- `en-*` are the entry screens (sign in, sign up, confirm, account created, forgot password, the signed-out Invite), drawn by [`entry.css`](entry.css). Both apps share them: `EntryFlow` is the one layout, the green hero block with the app's illustration over the form on the phone and two columns on desktop, and each artboard opens it at one step (prop `start`). They come from their own canvas, [Telas de entrada](https://claude.ai/artifact/DPB6JW96C67hPD4gzkgAWf) (epic #1075), where the same files are named `Home<Screen>` (`HomeDone` is `SignUpDone`, `HomeForgot` is `ForgotPasswordEmail`, `HomeForgotCode` is `ForgotPassword`, `HomeInvite` is `InviteSignedOut`). In code `EntryFlow` is Bedrock's entry layout (#1077); the illustration is the app's own inline SVG. The motion: the step slides in, the hero changes height, the step's pin pops in and confetti falls once on Account created, all off under reduced motion; the sparkles do not move (Bedrock's "motion is never decoration"). Sign-in and sign-up end with language and appearance folded under "Configurações" (`EntrySettings`; prop `settings` opens it), as rows with the label on the left on Revenue's desktop. `EntryFlow` takes `fstate` for step f2 (the same five states, passed down by `ForgotPassword`'s `state`): the pressed button shows the spinner and `aria-busy`, the other is disabled, and the two failures are a banner above the buttons. Forgot password's "Passo 1 de 2" is the `en-overline` label above the title, not the step indicator.
- `ri ri-<name>` are icons; use the Lucide icon of the same meaning.

Wording in the artboards is illustrative. The i18n catalogs (`web/src/shared/i18n/catalogs/`) and `docs/glossary-pt-BR.md` own the real words.

## Naming: step indicator and +/- control

The canvas calls the "Passo N de M" indicator **`Stepper`** (its class names were `br-stepper*`; the artboards here use `br-step-indicator*`, as the bundle's CSS declares, ADR 0030) and the +/- control **`Counter`**. The existing Core `Stepper` (`bedrock/src/components/stepper.tsx`, used by `revenue/src/domains/pantry/components/QuantitySheet.tsx` and `ShoppingRows.tsx`) is the +/- control, so it is the canvas's `Counter`. `docs/design/bedrock/` keeps `Stepper` as the +/- control and files the indicator as `StepIndicator` (`br-step-indicator*`) so the two never share a class. The code follows Bedrock's names: `StepIndicator` for the indicator, and `Stepper` (also exported as `Counter`) for the +/- control.

## Screens

| Screen | Route | Artboard |
|---|---|---|
| **Hoje** | | |
| Today, plan (#1183: no Energy chip, no Check-in, no Aceitar; a proposed Task is only refused or completed) | `TODAY_PATH` (`/`) | [Main](Main.dc.html) (props `theme`, `view`: `plan`, `taken` (after Pegar, reason `taken`), `rescue` (one long-overdue Task alone, reason `rescue_day`, with the `awaiting_rescue` pool row), `rest` (Energy 0), `empty` (nothing proposed), `before` (no run yet, shows `allocationTime`)). "Enquanto isso" is gone: the fact it listed, who had checked in, no longer exists **Header (#1486)**: the Today header is the app's `Logo` (house drawn in one line, the check as its door in `brand`, 8 px gap, "homeowner" 700 18/24, never translated) on the left and the tools on the right: no title, no date. It holds one `h1` that is not drawn (`hm-sr`: clipped, still in the accessibility tree, never `display:none` or `aria-hidden`); its text is `nav.today`, "Hoje" / "Today", and the app focuses it on navigation. At 320 px the app's tools are 208 px (chip 136, mic 40, refresh slot 16, gaps 8 each), so with 12 px sides 80 px is left, less than the 100 px word: below 340 px the side padding drops to 12 px and the word is hidden, only the house stays (the `h1` still names the screen), no sideways scroll. |
| Today, with the weekly insight card under "Seu dia" (#1174) | `/` | [TodayInsight](TodayInsight.dc.html) (props `theme`, `locale`, `view`: `card`, `none` (no insight, dismissed, or the read failed: the card is optional, so no alert), `loading` (the skeleton reserves the card's height), `dismissing`, `failed`, `offline`). Drawn on `Main`'s layout. The dismiss is a 48 px icon-only button, **Bedrock gap**: `br-iconbtn` is 40 px and `Button` needs text, so #1179 adds a 48 px dismissible-card variant. The card is a `br-card--compact`, with no link and no button but the dismiss. After a dismiss, focus goes to "Suas tarefas" |
| Today, all done | `/` | [TodayDone](TodayDone.dc.html) |
| Today, loading | `/` | [TodayLoading](TodayLoading.dc.html) |
| Today, offline | `/` | [TodayOffline](TodayOffline.dc.html) |
| Task detail (props `view`: `proposed`, `rescue`, `done`, `refused`, and the others' views below), with "Registrar conclusão" on another Resident's Task (#1092) | `/` (sheet) | [TaskSheet](TaskSheet.dc.html) |
| Tier, from the chip (#1161) | `/` (sheet) | [TierSheet](TierSheet.dc.html) (props `theme`, `view`: `climbing`, `protected`, `start`, `max`, `falling`) |
| Rank-up (#1161) | `/` (full screen, over Today) | [RankUp](RankUp.dc.html) (props `theme`, `tier`: `silver`, `gold`, `platinum`, `diamond`, `skipped`: two tiers at once) |
| Voice | `/` (sheet) | [VoiceSheet](VoiceSheet.dc.html) (props `theme`, `locale`, `view`: `listening`, `interpreting`, `running`, `paused`, `stopped`, `confirm-setting`, `confirm-chore`, `partial`, `pick-chore`, `pick-task`, `pick-person`, `past-day`, `held-by`, `others`, `together`, `already-recorded`, `applying`, `results`, `error-model`, `error-limit`, `error-device`) |
| When to start | `/` (sheet) | [StartChoice](StartChoice.dc.html) |
| **Afazeres** | | |
| Chores | `CHORES_PATH` (`/chores`) | [Chores](Chores.dc.html) |
| Chore, edit | `/chores` (sheet) | [ChoreSheet](ChoreSheet.dc.html) |
| Chores, first use | `/chores` | [ChoresEmpty](ChoresEmpty.dc.html) |
| Catalog, questions | `/chores` | [CatalogQuestions](CatalogQuestions.dc.html) (props `theme`, `view`: `idle`, `offline`, `error`, `invalid`, `confirm`). Counters (kitchens stop at 3), pets as `Checkbox` rows (a set of five kinds), trash and recycling days as a row of seven day buttons in `br-seg` that each toggle (**Bedrock gap**: `SegmentedControl` is single-select only, it needs a multiple variant), cooking as a `br-seg` of three, dishwasher and washing machine as `Switch` rows |
| Catalog, suggestions | `/chores` | [CatalogReview](CatalogReview.dc.html) (props `theme`, `view`: `idle`, `saved`, `offline`, `error`, `partial` (back bar to Chores), `refused`, `empty`). A suggestion the Home already has starts unchecked and its caption begins "Já está na lista · " (it stays when checked again; `partial` draws one that failed again) |
| **Lar** | | |
| Home | `HOME_PATH` (`/home`) | [Home](Home.dc.html) |
| Resident | `RESIDENT_PATH` (`/home/residents/:id`) | [Resident](Resident.dc.html) |
| Invite | `/home` (sheet) | [InviteSheet](InviteSheet.dc.html) |
| Home settings | `/home` (sheet) | [HomeSettings](HomeSettings.dc.html) (prop `zone`: `closed`, `list`, `results`, `none`). The time zone opens as a step in the same Sheet, with Back, a search and the list; choosing a city goes back. The search ignores accents, and an offset of zero reads "GMT" |
| Home history | `/home` (sheet) | [HistorySheet](HistorySheet.dc.html) |
| Home history, filtered | `/home` (sheet) | [HistoryFiltered](HistoryFiltered.dc.html) |
| Home history, empty | `/home` (sheet) | [HistoryEmpty](HistoryEmpty.dc.html) |
| Home history, no results | `/home` (sheet) | [HistoryFilteredEmpty](HistoryFilteredEmpty.dc.html) |
| Correct a Completion | `/home` (sheet) | [EditCompletionSheet](EditCompletionSheet.dc.html) |
| Correct a Completion, two people | `/home` (sheet) | [EditCompletionPair](EditCompletionPair.dc.html) |
| Home history, after saving | `/home` (sheet) | [HistoryToast](HistoryToast.dc.html) |
| Leave the Home | `/home` (dialog) | [LeaveDialog](LeaveDialog.dc.html) |
| **Eu** | | |
| Me, with the "Confirmar comandos de voz" switch (#1092) and the "Resumos da semana" row (#1174) | `ME_PATH` (`/me`) | [Me](Me.dc.html) |
| Me, weekly insights (#1174) | `/me/insights` | [MeInsights](MeInsights.dc.html) (props `theme`, `locale`, `view`: `list` (newest first, about 50 weeks a page), `more` (next page loading), `read` (one week in full, in a Sheet), `empty`, `error`, `loading`) |
| Your name | `ME_EDIT_PATH` (`/me/edit`) | [NameEdit](NameEdit.dc.html) |
| Ranking (#1162) | `/ranking`, from the "Ranking" row on Me | [Ranking](Ranking.dc.html) |
| Nickname: opt in, rename, opt out (#1162) | `/ranking/nickname`, from the Ranking | [NicknameEdit](NicknameEdit.dc.html) |
| Baseline | `/me` (sheet) | [BaselineSheet](BaselineSheet.dc.html) |
| Preferences | `/me` (sheet) | [PreferencesSheet](PreferencesSheet.dc.html) |
| Restrictions | `/me` (sheet) | [RestrictionsSheet](RestrictionsSheet.dc.html) |
| Appearance and language | `/me` (sheet) | [AppearanceSheet](AppearanceSheet.dc.html) |
| Account | `/me` (sheet) | [AccountSheet](AccountSheet.dc.html) |
| **Entrada** | | |
| Sign in | `SIGN_IN_PATH` (`/signin`) | [SignIn](SignIn.dc.html) |
| Sign up | `SIGN_UP_PATH` (`/signup`) | [SignUp](SignUp.dc.html) |
| Confirm email | `CONFIRM_PATH` (`/confirm`) | [Confirm](Confirm.dc.html) |
| Account created | after Confirm (new, #1080) | [SignUpDone](SignUpDone.dc.html) |
| Forgot password, e-mail | `FORGOT_PASSWORD_PATH` (`/forgot-password`) | [ForgotPasswordEmail](ForgotPasswordEmail.dc.html) |
| Forgot password, new password | `FORGOT_PASSWORD_PATH`, second step | [ForgotPassword](ForgotPassword.dc.html) (props `theme`, `state`: `idle`, `resending`, `saving`, `rate-limited`, `offline`; #1276 draws the ghost "Mandar outro código" under "Salvar nova senha", the sign-up code step's button) |
| Onboarding 1, Home | `stepPath("home")` | [OnboardHome](OnboardHome.dc.html) (prop `saving` disables the exit, #1272) |
| Onboarding 2, Baseline | `stepPath("baseline")` | [OnboardBaseline](OnboardBaseline.dc.html) (prop `saving` disables the exit, #1272) |
| Onboarding 3, Restrictions | `stepPath("restrictions")` | [OnboardRestrictions](OnboardRestrictions.dc.html) (prop `saving` disables the exit, #1272) |
| Onboarding 4, Preferences | `stepPath("preferences")` | [OnboardPreferences](OnboardPreferences.dc.html) (prop `saving` disables the exit, #1272) |
| Onboarding 5, Reminders | `stepPath("finish")` | [OnboardReminders](OnboardReminders.dc.html) (prop `saving` disables the exit, #1272) |
| No Home, signed in | the Home-dependent tabs (`/`, `/chores`, `/home`) while the Home is none (new, #1277, built by #1257) | [NoHome](NoHome.dc.html) (prop `view`: `left-named`, `left-unnamed`, `later`, `join`, `busy`, `error`). No tab bar: "Eu" in a top bar is the way to sign-out, appearance and language; `busy` disables "Eu" while a create is in flight |
| Invite, signed out | invite link (join dialog) | [InviteSignedOut](InviteSignedOut.dc.html) |
| Invite, signed in (#1141) | invite link (over Today) | [JoinInvite](JoinInvite.dc.html) (props `theme`, `view`: `ready`, `loading`, `offline`, `error`, `not-signed-in`, `dead-not-found`, `dead-used`, `dead-expired`, `ready-failed`, `joining`, `warning`, `warning-failed`, `warning-joining`) |
| Invite, rate the chores | invite link, after joining | [InviteRating](InviteRating.dc.html) |
| **Partes** | | |
| Bottom bar (shared by the four tabs) | | [BottomBar](BottomBar.dc.html) |
| TaskCard states and chore categories | | [Parts](Parts.dc.html) |
| Tier emblems, photo frame, Today chip and the cut stone (#1161) | | [Tiers](Tiers.dc.html), built from [TierEmblem](TierEmblem.dc.html), [TierFrame](TierFrame.dc.html) and [TierChip](TierChip.dc.html) |
| Entry flow (every Entrada artboard renders it at one step) | | [EntryFlow](EntryFlow.dc.html) |

**Props added by #1092.** `TaskSheet` takes `locale` (`pt-BR`, `en`) and `view`: `proposed` (default), `rescue` (#1183), `done`, `refused`, then `other` (another Resident's Task, "Mais ações" open with "Registrar conclusão" above "Editar o afazer"), `other-picker` ("Quem fez?", the same Sheet's next step with a back arrow, the holder pre-checked), `other-picker-two` (two-person Chore, both holders pre-checked), `other-picker-blocked` (the same with one checked: Salvar disabled, the reason written under the list), `other-done` (recorded, no Desfazer: a mistake is corrected from the Histórico) and `other-error` (`already_recorded`). `Me` takes `locale` and `voiceConfirm` (off by default, on): the switch shows only where the microphone shows (`web/src/domains/voice/hooks/useMicHidden.ts`) and is per device, like "Aparência e idioma".

**Tiers (#1161).** The corner count is the tier: Bronze a triangle, Prata a square, Ouro a pentagon, Platina a hexagon, Diamante a heptagon, with no numeral inside anywhere, so the order reads without colour and the name is always beside it. [`tier.css`](tier.css) holds the local tier colours (`--tier-bronze` to `--tier-diamond`, at least 4.5:1 on the surfaces of both themes), the chip, the frame and the rank-up's motion; Bedrock gets them as `TierEmblem`, a framed `Avatar` and `TierChip` in #1168 and the moment in #1170. `TierChip` takes `tier` and `state` (`normal`, `protected`, `start`, `max`, `loading`); `Main` takes `chip` (the same, without `loading`, which is `TodayLoading`). `Me`, `Home` and `Resident` take `tier`, and `Me` also `photo` (the photo, or the initials fallback). Housemates see the tier only, never points: `Home`'s caption and `Resident`'s stat card say it. The flat emblem is for the chip and the frame (16 to 40px); only `RankUp` shows the cut stone (`shaded`), whose motion is one SVG with a layer more per tier (the outline draws and the halo breathes, then orbiting dots, rays, sparkles), plays once, never loops, and is the final image alone under reduced motion. It shows once per rise, over Today, when the app reads `GET /me/rank` at launch; a drop never shows it.

The canvas has five onboarding screens (Home, Baseline, Restrictions, Preferences, Reminders). The server stores six steps (`ONBOARDING_STEPS` in `web/src/domains/onboarding/api/api.ts`), and the app shows `install` and `reminders` together on the last screen, `/welcome/finish` (`web/src/domains/onboarding/logic/screens.ts`): the install card shows only on iOS in a browser tab, and Skip or the one `PUT {"step":"reminders"}` moves past both. A joiner by Invite has no Home screen, so counts "de 4"; the server says who is one (`joined` in `GET /me/onboarding`: the current Home came through an Invite), because the stored step cannot tell a joiner from a creator who reloaded. The canvas shows Baseline as one screen; the app keeps its seven days on that one screen, so the count does not change.

**Props added by #1162.** `Me` takes `competing` (on by default: the Ranking row shows tier, points and position; off: "Escolha um apelido e entre") and `away`: `none` (default), `upcoming`, `current`, `editing`, `editEnd` (a current period: the start is locked), `saving`, `offline`, `endBeforeStart`, `startInPast`. The Away card is edited in place on Me, with native date fields (**Bedrock gap**: no date range or date picker). `Ranking` takes `view`: `top` (default, own row inside the top 50), `outside` (own row apart, 312), `ties`, `alone`, `longest` (a 20-character nickname, a 6-digit total, a 4-digit position), `notin` (the invitation), `left` (after opting out), `loading`, `error`, `offline`. `NicknameEdit` takes `view`: `optin` (default), `rename`, `short`, `long`, `chars`, `taken`, `offline`, `saving`; it states that nickname, tier, points and position become public, and that name, photo, Home and activity never do. The tier sits under the nickname so a 20-character nickname fits one line; tier colours and the shield are placeholders until #1161 draws the emblems, and Bedrock has no ranking icon (the sparkles icon stands in). These are phone-only, pt-BR (`Me` also in English).
