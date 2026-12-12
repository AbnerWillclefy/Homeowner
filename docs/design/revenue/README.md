# Revenue screens

The approved design for Revenue (epic #623). It was first copied from the design canvas; the repo is now its source, drawn by the `designer` agent ([ADR 0036](../../adr/0036-a-designer-agent-owns-the-artboards-in-the-repo-amends-0028.md)). Each `.dc.html` file is one artboard: its markup is the layout to build, its `<script>` holds the sample data and interactions. They load the canvas runtime `support.js`, which the repo does not have. They render in CI through the stand-in `.github/scripts/dc-runtime.js` ([ADR 0028](../../adr/0028-render-design-artboards-in-ci-with-a-stand-in-for-the-canvas-runtime.md)), which shoots the artboard mapped to each changed route (`ARTBOARDS` in `.github/scripts/revenue-screenshots.mjs`), in its default props, beside the app's screen in a Revenue pull request. A pull request that changes only artboards gets Before (main's copy) and After of each changed artboard in each state its props declare (`.github/scripts/artboard-screenshots.mjs`). Opened on their own they do not render, so read them as source.

These artboards are what screens are built from and compared against (`revenue/CLAUDE.md`, `REVIEW.md`). A design change comes through the design stage (`docs/agents/design.md`): the designer opens a pull request of artboards that merges, with the maintainer's approval, before any screen builds on it. An engineer edits an artboard only to make it render as its own CSS declares (the `ui-screenshots` check fails an element shorter than its declared px height, ADR 0030). A screen that differs from its artboard is fixed in code, or the artboard changes by a design ticket first.

Classes map to the code like this:

- `br-*` are Bedrock components (`docs/design/bedrock/components/`, built in `bedrock/src/`).
- `rv-*` are Revenue's page layout, in [`revenue.css`](revenue.css): the page frame (`rv-app`, `rv-side`, `rv-main`), the page header (`rv-head`, `rv-title`, `rv-sub`, `rv-tools`), the 12-column grid (`rv-grid` with `s3`…`s12` spans) and the side panel (`rv-panel`, `rv-scrim`).
- `en-*` are the entry screens, drawn by [`entry.css`](entry.css) and shared with the Homeowner PWA (`docs/design/homeowner/README.md` says how `EntryFlow` maps to code). They come from the [Telas de entrada](https://claude.ai/artifact/DPB6JW96C67hPD4gzkgAWf) canvas (epic #1075), where the desktop files are named `RevenueDesk<Screen>` and the phone ones `Revenue<Screen>`.
- `ri ri-<name>` are icons; use the Lucide icon of the same meaning.

Wording in the artboards is illustrative. The i18n catalogs and `docs/glossary-pt-BR.md` own the real words: the sidebar says Lançamentos, Objetivos, Categorias de gasto and Fontes where the artboards say Transações, Metas, Categorias and Contas.

| Screen | Route | Desktop | Mobile |
|---|---|---|---|
| Sidebar (shared by every desktop screen) | | [Sidebar](Sidebar.dc.html) | |
| Overview | `/` | [Main](Main.dc.html) | [MobileOverview](MobileOverview.dc.html) |
| More (phone tab) | | | [MobileMore](MobileMore.dc.html) |
| Plan (phone tab) | | | [MobilePlan](MobilePlan.dc.html) |
| Transactions | `/transactions` | [Transactions](Transactions.dc.html) | [MobileTransactions](MobileTransactions.dc.html) |
| Bills to pay | `/bills` | [Bills](Bills.dc.html) | [MobileBillsList](MobileBillsList.dc.html), and [MobileBills](MobileBills.dc.html) for the Overview's bills sheet |
| Card bills | `/card-bills` | [CardBills](CardBills.dc.html) | [MobileCardBills](MobileCardBills.dc.html) |
| Spending Categories | `/categories` | [Categories](Categories.dc.html) | [MobileCategories](MobileCategories.dc.html) |
| Goals | `/goals` | [Goals](Goals.dc.html) | [MobileGoals](MobileGoals.dc.html) |
| Net worth | `/net-worth` | [NetWorth](NetWorth.dc.html) | [MobileNetWorth](MobileNetWorth.dc.html) |
| Projection | `/projection` | [Projection](Projection.dc.html) | [MobileProjection](MobileProjection.dc.html) |
| Sources | `/sources` | [Accounts](Accounts.dc.html) | [MobileSources](MobileSources.dc.html) |
| Pantry | `/pantry` | [Pantry](Pantry.dc.html) (with the item sheet as its side panel) | [MobilePantry](MobilePantry.dc.html) (under Mais, not in the bottom bar) |
| Pantry item sheet | `/pantry` (row) | [Pantry](Pantry.dc.html), prop `panel` | [MobilePantryItem](MobilePantryItem.dc.html) |
| Shopping list | `/pantry/list` | [ShoppingList](ShoppingList.dc.html) | [MobileShoppingList](MobileShoppingList.dc.html) |
| Chat | `/chat` | [Chat](Chat.dc.html) | [MobileChat](MobileChat.dc.html) (full screen, no bottom bar) |
| Add receipt | `/pantry` (sheet) | the same sheet as an `rv-panel` | [MobileAddReceipt](MobileAddReceipt.dc.html) (steps switched by the prop `step`) |
| Settings | `/settings` | [Settings](Settings.dc.html) | [MobileSettings](MobileSettings.dc.html) |
| Onboarding | `/onboarding` | [Onboarding](Onboarding.dc.html) | |
| Sign in | signed out | [SignIn](SignIn.dc.html) | [MobileSignIn](MobileSignIn.dc.html) |
| Sign up (new, #1079) | signed out | [SignUp](SignUp.dc.html) | [MobileSignUp](MobileSignUp.dc.html) |
| Confirm email (new, #1079) | signed out | [Confirm](Confirm.dc.html) | [MobileConfirm](MobileConfirm.dc.html) |
| Account created (new, #1079) | signed out | [SignUpDone](SignUpDone.dc.html) | [MobileSignUpDone](MobileSignUpDone.dc.html) |
| Forgot password, e-mail | signed out | [ForgotPasswordEmail](ForgotPasswordEmail.dc.html) | [MobileForgotPasswordEmail](MobileForgotPasswordEmail.dc.html) |
| Forgot password, new password | signed out | [ForgotPassword](ForgotPassword.dc.html) | [MobileForgotPassword](MobileForgotPassword.dc.html) |
| No access (the Gate's 403) | signed in, not on the allowlist | [NoAccess](NoAccess.dc.html) | [MobileNoAccess](MobileNoAccess.dc.html) |
| Entry flow (every entry artboard renders it at one step) | | [EntryFlow](EntryFlow.dc.html) | |

Every screen has a phone artboard; a new screen gets one before it is built (Bedrock, Layout and responsiveness). On the phone: the `PageHeader` takes two rows (title and icon actions, then the month at full width), the bottom bar has four tabs (Início · Lançamentos · Planejar · Mais, with Bills to pay inside Mais and its count on the Mais tab), a row has at most one action drawn as a 48px icon button, and label and value pairs use `DescriptionList` (`rv-dl` in `revenue.css`). The Projection artboards (desktop and phone) were redrawn on 02/12/2026 for the Month-end balance: one balance series at a time (by the plan or at the current pace) with its source line, the chosen month's chain beside the chart (start, income, to pay, end) with the current month's "Da sobra ao saldo" bridge, a six-column table (start, income, to pay, end by plan, end at pace), and the "Limites longe do habitual" card. The prop `received` switches the current month between the income expected and the income already received. The Overview artboards ([Main](Main.dc.html), [MobileOverview](MobileOverview.dc.html)) add the hero's "Fim do mês na conta" row, linking to the Projection.

Pantry artboards take the props `locale` (`pt-BR` or `en`, the English check) and `view` (`ready`, `empty`, `loading`, `error`); the shopping list adds `limit` (`ok`, `over`, `none`) and Add receipt switches by `step`. The Pantry sits in "Mais" on the phone and in the Sidebar on desktop.

The item sheet ([MobilePantryItem](MobilePantryItem.dc.html), and the [Pantry](Pantry.dc.html) `panel`) was redrawn on 06/12/2026 for amounts (#1022). It takes `duration` (`counted`: "5 kg duram ~22 dias", the latest purchase's amount with the verb following its plural; `none`: no figure, the "Marque Acabou" sentence), `kind` (`weight` or `count`: the "Medir por" `SegmentedControl` with its caption, near Renomear, and the unit of every amount), `ranOut` (`no`: "Acabou" with a ghost "Foi outro dia" beside it; `yes`: the "Acabou em 12/11 · Alterar" `DescriptionList` row), `dateField` (the native date field the ghost button opens, with "Entre 03/11 e hoje" and Confirmar and Cancelar), `history` (`ok`, or `missing`: one purchase shows the warning `Badge` "Sem peso" in place of its amount) and `correct` (the amount's correction form: a `Sheet` on the phone, inline under its row in the desktop panel). The purchase list sits under the price chart, newest first: store and date, the amount, the line total and "Corrigir". The never-bought state (`view: empty`) has no "Medir por". The Pantry list rows keep "dura ~N dias". Add receipt's `step: weight` asks one unit's weight in grams when the picked item's kind differs from the line's unit, with "Salvar" and "Pular". The shopping lists show weight in g under 1 kg and in kg from 1 kg up, stepping by 100 g, and count in un; the unit price reads "R$ 64,90/kg" or "R$ 8,19 cada", and the phone row puts a middle dot between them ("450 g · R$ 64,90/kg", where it had "0,450 kg × R$ 64,90/kg"). [MobileShoppingList](MobileShoppingList.dc.html)'s `qtyKind` (`count` or `weight`) picks the line the quantity sheet (`qtySheet`) opens.

The chat artboards take `locale` and `view` (`empty` with suggestions, `working`, `answer`, `error`, `limit`, plus `near` and `full` for the 500-character counter). The floating button is the prop `ask` (on by default) of [Transactions](Transactions.dc.html) and [MobileTransactions](MobileTransactions.dc.html).

## Chat decisions

The screen tickets (#798, #799) copy these into their acceptance criteria.

- **Sidebar item.** "Perguntar" (Lucide `message-circle`) is the last item of the "Principal" group, after Despensa. It is not in "Mais" on the phone: the floating button is the phone's way in, so the screen code lists it in no row of Planejar or Mais.
- **Floating button.** A 48 px pill built from Bedrock's `Button` (primary), Lucide `message-circle` and "Perguntar" always visible. On the phone: 16 px from the right and 16 px above the bottom bar (`bottom: 96px`, which clears the 24 px safe area). On desktop: bottom right of the content, 32 px in, fixed, never over the Sidebar. Shown on every screen inside the frame except Onboarding and the chat. A list gets `96px` of bottom padding so its last row scrolls clear. A Toast sits 64 px higher while it shows (`rv-toastwrap--fab`).
- **Chat layout.** Title "Perguntar", subtitle "Pergunte sobre seu dinheiro", no tools. Desktop: one column, max-width 720 px, centered in the main area, no grid and no cards. The input is pinned to the bottom of the column. Phone: full screen, no bottom bar, a back button at the left of the title. One `/chat` route for both.
- **Input.** A single-line Bedrock `Input` (questions are short, so no `Textarea`) and a 48 px icon send button (Lucide `arrow-up`, accessible name "Enviar"), `maxlength` 500. The counter ("482/500") shows from 450 characters; at 500 the field takes the error state ("Limite de 500 caracteres") and send is disabled.
- **Working.** The question shows at once, with a pending reply of two `Skeleton` lines and "Pensando…" in a `role="status"` bubble; send is disabled.
- **Remaining count.** Only after an answer, as muted text under it: "Restam 17 perguntas hoje", singular "Resta 1 pergunta hoje" (en "17 questions left today", "1 question left today").
- **Limit.** A plain card with a clock icon and "Você usou suas 20 perguntas de hoje. Volte amanhã.", not drawn as a reply bubble. The input and send are disabled.
- **Error.** A danger `Banner` below the question, which stays visible, with "Tentar de novo". The note "Tentar de novo conta como uma pergunta." is drawn because a retry counts against the day's 20 (#796).
- **Answers are plain text.** The bubble keeps line breaks (`white-space: pre-wrap`) and draws no bold, link, list or image.
- **Hide values.** The chat ignores the hide-values toggle: the answer is model text and cannot be masked. Neither the artboards nor the screen draw the toggle (the chat's `PageHeader` has no `tools` slot).
- **Notice.** One line under the input, "Pode errar. Não é conselho financeiro." (ADR: advisory only). Drawn pending the product manager's agreement.
