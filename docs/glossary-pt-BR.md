# pt-BR glossary

Agreed Brazilian Portuguese equivalents for the terms in [GLOSSARY.md](../GLOSSARY.md) that appear in the UI. Later tickets reuse and extend this table. The wording was drafted by an engineer and is awaiting native-speaker review ([ADR 0006](adr/0006-localize-with-a-small-typed-module.md)).

## Conventions

- Informal "você", not "tu".
- Domain terms are lower case in running pt-BR text, because Portuguese does not capitalise common nouns. The table keeps the English capitalised term as the key.
- The "avoid" lists in GLOSSARY.md are English words. Their closest pt-BR calques are avoided too, for example "residência" and "domicílio" for Home. "Casa" is the literal sibling of the avoided English "House".
- Keep "Homeowner" as is: it is the product's name. "Revenue", the name of the app that holds Finances, stays as is too.

## Terms

| GLOSSARY.md term | pt-BR | pt-BR words to avoid | Note |
|---|---|---|---|
| Home | lar | residência, domicílio (and "casa" unless the native speaker chooses it) | Covers houses and apartments, as GLOSSARY.md requires. "Casa" is the colloquial fallback if the native speaker prefers it. Used in: "Divida os afazeres domésticos do seu lar de forma justa." and the `home.*` Home screen strings ("Crie o seu lar", "Seu lar"). |
| Check-in | check-in | verificação de humor, pesquisa, enquete | Removed by [ADR 0040](adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md); this row goes when the app stops using `checkin.*` and `dayplan.energy.*` (#1188). |
| User | login (in running text); "usuário" only if a noun is unavoidable | conta, perfil, pessoa | GLOSSARY.md avoids Account, Profile and Person, so the pt-BR avoids their calques "conta", "perfil" and "pessoa" for a User. The sign-in copy says "login" the way the English says "login" ("Cada morador tem o seu login"). Used in `signUp.*`, `signIn.*`, `signedIn.*`. Revenue's sign-up copy says "login" too ("Crie seu login"). No catalog value says "perfil": the page is "Eu" (see Me below) and the loading and error texts say "seus dados". |
| Me | Eu (the tab and in sentences: "na aba Eu") | perfil, minha conta | The English "Me" tab (`nav.me`). "Eu" is unverified as a title and in "na aba Eu"; the native speaker should confirm. `noProfileWord.test.ts` fails if "perfil" returns to any value. |
| Resident | morador | membro, proprietário, dono | Plural "moradores". A User who lives in a Home; all Residents have equal say. Used in `home.leave.*` and `invite.*`. |
| Invite | convite | código de convite, link de entrada | A single-use link a Resident shares; valid for seven days ("sete dias"). Used in `invite.*`. |
| Allocation | alocação | agendamento, distribuição | The daily run that proposes Tasks. "Allocation time" is "horário do plano" (the time of day it runs; the artboards write it so). Used in `home.allocationTime.label`. |
| Streak | sequência | combo, corrente | Being replaced by Points, Tier and Ranking ([ADR 0038](adr/0038-points-follow-the-day-plan-and-settle-after-the-correction-window.md)); this row goes when the app stops saying "sequência". Used in `streak.*`. GLOSSARY.md avoided Combo and Chain, so their calques are avoided too. The header button's name is "Sequência: 3 dias"; the dialog title "Your Streak" is "Sua sequência"; the rule lines say "assumir" for Committing to a Task ("Assumir tarefas e não concluir nenhuma quebra a sequência.") and "esgotado" for a Drained day. Awaiting native-speaker review. |
| Points | pontos | XP, experiência, placar | What a morador earns for following their plano do dia. Lower case in running text ("120 pontos"). Not Effort's 1 to 5 scale, which is shown as named levels. Awaiting native-speaker review. |
| Tier | nível | liga, patente, divisão, medalha | Where a morador's pontos place them. Awaiting native-speaker review. |
| Tier names | Bronze, Prata, Ouro, Platina, Diamante | | Bronze, Silver, Gold, Platinum, Diamond. Capitalised as names. Awaiting native-speaker review. |
| Away | ausência (the period); ausente (the state: "Você está ausente até 12/01") | férias, folga, licença | A period set on Eu with a start and an end date; no plano do dia and no pontos lost while it lasts. Awaiting native-speaker review. |
| Nickname | apelido | nome de usuário, nome de exibição | The name a morador chooses to appear in the ranking; 3 to 20 characters. Awaiting native-speaker review. |
| Ranking | ranking | placar, classificação, tabela | The English word is common in Brazilian apps. Awaiting native-speaker review. |
| Task | tarefa | atribuição, ocorrência, instância | Plural "tarefas" in running text. Used in `dayplan.*`. |
| Day Plan | plano do dia | agenda, cronograma, programação, lista diária | Used in `home.leave.removes`. |
| Committed | assumida | confirmada, comprometida | Removed by [ADR 0040](adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md); this row goes when the app stops using `dayplan.task.committed` (#1188). It meant a Task the Resident accepted; feminine, agreeing with "tarefa". |
| Accept / Accept all | aceitar / aceitar todas | confirmar | Removed by [ADR 0040](adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md); this row goes when the app stops using `dayplan.action.accept*` and `dayplan.action.acceptAll` (#1188). |
| Refuse | recusar | rejeitar, negar | Sends a Proposed Task back to the open Tasks. Used in `dayplan.action.refuse*` and `dayplan.pool.reason.refused`. |
| Take | pegar | assumir, tomar | Takes an open Task for yourself. Used in `dayplan.action.take*` and `dayplan.assigned.reason.taken`. |
| Completion | conclusão; the button is "Concluir {task}"; recording one for someone else (another morador's tarefa, other moradores, an earlier day) is "Registrar conclusão" | marcação, check, marcar como feito | Recording that a Task was done. It may name any moradores of the lar who did it, dated up to 30 days back. GLOSSARY.md avoids "Done flag" and "Checkmark", so the pt-BR avoids "marcação" and "check"; "Marcar como feito" is the English label's calque, so its pt-BR is "Registrar conclusão". Used in `dayplan.action.done*` and `dayplan.action.markDone`. |
| Home history | histórico | registro, atividade, log | Every Completion of the Home, newest first; the Lar row and the Sheet are titled "Histórico". Correcting one is "Corrigir conclusão", with "Quem fez" and "Salvar". |
| Voice command | comando de voz (plural "comandos de voz") | assistente de voz, comando falado | Something a morador says to the app that it turns into proposed changes to afazeres or tarefas. Tarefa actions and conclusões apply after a short timer unless the morador cancels; afazer changes wait for "Confirmar". Used in `voice.mic`, `voice.limit` and `voice.left`. |
| Weekly insight | resumo da semana | relatório, boletim, coach, dica | The model's reading of a morador's past week, shown only to them: one summary and one recommendation. Awaiting native-speaker review. |
| Done today | Concluídas hoje | Feitas hoje, Marcadas | Heading of the list of Tasks the Resident completed today. Used in `dayplan.done.heading`. |
| Baseline | energia base | padrão, energia padrão | A User's usual Energy per weekday. Used in `profile.baseline.*`. |
| Baseline level | baixa, normal, alta | fraca, forte, média | The three choices per weekday (Low, Normal, High); they describe the Energy ("energia"), so they agree with it in the feminine, like the Check-in "baixa". Used in `profile.baseline.level.*`. |
| Energy | energia | humor, disposição, fôlego | Learned Energy is still "energia" in copy: the morador never sets it, so the UI needs no word for "learned". Used in `checkin.level.legend` until #1188. |
| Rescue day | dia de resgate; a refused one reads "Você recusou o resgate." | dia de recuperação, mutirão, repescagem | The day a long-overdue tarefa is proposed alone to a morador. "Mutirão" is a group effort and "repescagem" a second chance in a contest; "dia de resgate" says the tarefa is being rescued, and is already in the artboards ("Hoje é dia de resgate: uma tarefa só."). Awaiting native-speaker review. |
| Effort | esforço | dificuldade, custo, duração | On a scale from 1 to 5 (not Points), shown to the person as five named levels (`effort.level.*`: Muito leve, Leve, Médio, Pesado, Muito pesado). Used in `chores.form.baseEffort.*` (a Chore's base Effort). |
| Chore | afazer | atividade, trabalho, tarefa (a Task is "tarefa") | Plural "afazeres". Used in `profile.*` and the `chores.*` Chores screen. |
| Preference | preferência | gosto | Like, neutral, dislike are "Gosto", "Neutro", "Não gosto". |
| Restriction | restrição | limitação, requisito | Used in `profile.restrictions.*`. |
| Responsible | responsável ("Responsável" as the Chore form field and in "Responsável: {name}" on the Chores list); Nobody is "Ninguém" | dono, encarregado, atribuído | The one morador Allocation proposes a Chore's Tasks to (one of the two for a two-person Chore); Ninguém by default; any morador can still take or complete them; cleared when they leave the lar or get a lasting restrição on the Chore. "Dono" is avoided like the English "Owner", and like it already is for Resident. A pooled Task waiting for them reads "Aguardando {name}.", "Aguardando você." for the caller, "Aguardando o morador responsável." when the name is unknown. Used in `chores.form.responsible.*`, `chores.item.responsible` and `dayplan.pool.reason.waiting_for_responsible*`. |
| Catalog | catálogo | modelos, biblioteca, padrões, predefinições | The fixed list of common Chores built into the app. Capitalised ("Catálogo") when it names the feature, as in "Adicionar do Catálogo". Used in `chores.catalog.*`, `chores.menu.catalog` and `catalog.*`. The Catalog's Chore names are `catalog.<id>` and follow the Chore wording ("afazer", "cômodo" for a room). |
| Category | categoria | tipo, área, etiqueta | The ten names are `category.*`; the Chore form label is `chores.form.category.label`. |
| Demand | exigência | requisito, etiqueta, dificuldade | The four names are `demand.*`; the section heading is "Restrições" and the items name the Demand. On the Chore form the group is "Exigências" (`chores.form.demands.legend`). |
| Check-in level | esgotado, baixa, normal, energizado | exausto, cansado, animado | The four answers to the Check-in (Drained, Low, Normal, Energized), scaling the Baseline to 0, 50%, 100% and 130% for the day. They describe the Energy ("energia"), so "baixa" agrees with it, while "esgotado" and "energizado" describe the person. Removed by [ADR 0040](adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md); this row goes when the app stops using `checkin.level.*` (#1188). |
| Importance | importância | prioridade, urgência | Essential, normal and nice to have are "Essencial", "Normal" and "Desejável" (`importance.*`). Used in `chores.form.importance.*`. |

"Housework" in running copy is "afazeres domésticos". It is not a term in GLOSSARY.md; a **Task** (later "tarefa") is a specific thing, so "tarefa" is not used for housework in general.

## Product and platform terms

Not domain terms, but kept consistent across the copy. GLOSSARY.md has no **Reminder** entry yet; the product manager may add one.

| English | pt-BR | Note |
|---|---|---|
| Email | e-mail | Hyphenated, as Brazilian Portuguese writes it. Used across `signUp.*`, `signIn.*`, `confirm.*`. |
| Password | senha | Not "palavra-passe" (European). Rules are "regras" and a met rule is "cumprida". Used in `signUp.*`, `auth.rule.*`. |
| Sign in / Sign up / Sign out | entrar / cadastrar-se / sair | "Signed in" is "conectado". The sign-up button and link are the exception: "Criar conta", the maintainer's wording, in both apps (`signIn.newHere`, `signIn.createAccount`, `signUp.submit`); the heading and the sentences say "login" ("Crie seu login"), and the finished screen says "Conta criada!". Used in `signIn.*`, `signUp.*`, `signUpDone.*`, `signedIn.*`. |
| Code (from the email) | código | Keep the same word on the confirm screen and in the failure texts. |
| Room | cômodo | Bedroom "quarto", bathroom "banheiro", kitchen "cozinha", living room "sala", laundry area "área de serviço". Used in `catalog.rooms.*`. |
| Suggested Chores | afazeres sugeridos | What the questionnaire's answers produce and the Resident reviews. Used in `catalog.review.*`. |
| Pet | animal de estimação | Not "bicho". Used in `catalog.pets.*`. |
| Outdoor space | área externa | Balcony "varanda", yard "quintal", garden "jardim"; plurals "varandas", "quintais", "jardins" for the counter rows. Used in `catalog.outdoor.*`. |
| Timezone | fuso horário | Used in `home.timezone.label`. |
| Reminders | lembretes | |
| test notification | notificação de teste | |
| Home Screen (iOS) | Tela de Início | Apple's own label. Not the domain **Home**: never "lar" here. |
| home screen (Android) | tela inicial | Android's own label, used in `reminders.unsupported`. |
| Share (iOS Safari) | Compartilhar | Apple label. |
| Add to Home Screen, Add (iOS Safari) | Adicionar à Tela de Início, Adicionar | Apple labels. |
| Settings | Ajustes (iOS), Configurações (Android) | `reminders.problem.denied` shows on both, so it says "Ajustes (ou Configurações)". |
| Language (setting) | idioma | Not "língua". Used in `settings.language.label`. The option names "English" and "Português" are not translated: each language is named in itself. |
| Replan (staging test button) | replanejar / "Replanejar agora" | refazer, recalcular | Asks for a new Day Plan on demand. Staging only. Used in `dayplan.replan.*`. |
| AI (the model that plans) | IA | inteligência artificial (too long), robô | Used in `dayplan.replan.*`. |
| Baseline allocator (the plan made without the AI) | alocador padrão; its plan is "plano padrão" | alocador básico, alocador base | Not "base": "energia base" is the User's Baseline, a different thing. Used in `dayplan.replan.*`. |
| from others (the heading of the other Residents' Tasks list on Today) | dos outros | de outros moradores (longer) | The heading's caption reads "Ana · 2 de 3 feitas". Used in `dayplan.others.heading`. Pending native-speaker review. |
| still to do (the pool) | por fazer | pendente, em aberto | Matches the pool heading "Ainda por fazer". Used in `dayplan.summary.pool`. Pending native-speaker review. |
| written by the assistant (the explanation came from the model) | Escrito pelo assistente | Escrito pela IA (shorter; the glossary uses "IA" in `dayplan.replan.*`) | Used in `dayplan.summary.source.llm`. Pending native-speaker review. |
| standard summary of today's reasons (the explanation built from the Allocation's recorded reasons) | Resumo padrão dos motivos de hoje | resumo básico, resumo automático | "padrão" matches "plano padrão" for the baseline allocator. Used in `dayplan.summary.source.template`. Pending native-speaker review. |

## Money terms

Finances is open only to Users on an allowlist. "Category" stays with Chores, so money uses Spending Category.

| GLOSSARY.md term | pt-BR | pt-BR words to avoid | Note |
|---|---|---|---|
| Revenue | Revenue | receita, app de finanças | The app's name, never translated and never a money term. Money coming in is "renda mensal". |
| Finance access (the allowlist) | acesso; "liberar o acesso" (done by "o administrador") | permissão, aprovar, convidar, mantenedor | Who gets in is the administrator's call, not the User's: a new login without it sees "Seu acesso ainda não foi liberado" and is told to ask for its e-mail to be liberated. "Administrador" is the maintainer in the UI. Used in `gate.noAccess.*`, `signUp.intro` and `signUpDone.access`. |
| Confirmation code | código | token, PIN, senha | The 6 digits e-mailed to confirm a sign-up or a password reset; "Mandar outro código" asks for another, and the copy says to look in the "spam". Used in `confirm.*`, `auth.code`, `auth.resend`. |
| Transaction | lançamento | transação, movimentação | One movement of money on a Source. Plural "lançamentos". Pending native-speaker review. |
| Source | fonte | conta, banco, conexão | Where Transactions come from (a bank account or card). Avoid "conta": it also means a bill and a User account. The User can rename one ("Renomear"); the bank's name stays beside it as "Banco: {bank}" and "Usar nome do banco" goes back to it. Used in `finances.sourceName.*`. |
| Spending Category | categoria de gasto | categoria (alone), tag, etiqueta | Always "categoria de gasto" so it never reads as a Chore's category. |
| Bill to pay | conta a pagar | fatura, boleto, dívida | Plural "contas a pagar". Money owed on a date. A credit card Source's bill ("fatura do cartão") is never entered: a closed one takes the bank's total, the open one is the app's sum of charges since the last closing plus known installments, and a card the bank sends no bills for keeps the app's sum. |
| Manual card | cartão à mão | cartão falso, cartão offline, cartão manual | A credit card with no bank connection whose fatura the User types for each of the next 12 months; a month left blank repeats the one before. "Fatura digitada" is its meta line and "Pix para" names the person whose Pix is a transferência. Used in `manualCard.*` and `sources.card.manual*`. Pending native-speaker review. |
| Note | nota | observação, comentário | Free text the User writes on a Transaction ("Nota" on the edit sheet); the sync never changes it, and every parcela of a parcelamento shares one. |
| Installment plan | parcelamento | financiamento, empréstimo | A purchase paid in parts; each part is a "parcela". |
| Summary (Finances view) | resumo | visão geral | The first Finances view. en-US "Summary". |
| Monthly income | renda mensal | salário, receita, ganhos | What a User expects to receive each month. |
| Leftover | sobra | saldo, resto, economia | The renda mensal minus card bills, other contas a pagar, installments off the card, gasto previsto, what was already spent off the card this month and the larger of the month's guardado and the aporte mensal; can be negative. Used in `finances.suggestion.*` ("A sobra de {month}"). "Sobra pelo plano" and "Sobra no ritmo atual" appear only in the current month's bridge on the Projeção, which now shows the saldo no fim do mês. |
| Month-end balance | saldo no fim do mês | sobra, saldo projetado, saldo final | The money the contas correntes will hold when a month ends: the saldo of today (or of the previous month's end) + renda − what the month still pays; a fatura counts in the month it is due. Pelo plano and no ritmo atual. |
| Daily allowance | pode gastar por dia | limite diário, orçamento diário, média diária | The sobra plus the gasto planejado, divided by the days left in the month, today included; absent without renda mensal. |
| Pace | ritmo | média, ritmo habitual | Spending so far this month against a straight line from 0 to (renda mensal − sobra) on the last day. Not the "ritmo habitual" average of earlier months (`/daily`'s `average`). "Sobra no ritmo atual" is the Leftover at current pace, not this chart. |
| Planned spending | gasto previsto | orçamento, reserva, previsão | What each categoria de gasto is still expected to take: its limite, or its gasto habitual when it has none, less what already counts in the month. Lowers the sobra. Used in `projection.footnote` (Revenue). |
| Usual spending | gasto habitual | média, gasto médio, ritmo | The median of a categoria de gasto's monthly spending over the 3 months before the current one. Plans the categorias sem limite. |
| Leftover at current pace | sobra no ritmo atual | sobra projetada, ritmo (alone) | The sobra if every categoria de gasto planned its gasto habitual instead of its limite. On the Projeção it appears only in the current month's bridge ("Da sobra ao saldo") of the no ritmo atual series, which charts the saldo no fim do mês. Not the Pace chart. |
| Saving | guardado | investimento, economias, poupança, transferência | Money put aside, net of what is taken back; neither a gasto nor a transferência. The Transaction type, the Gastos group and the Leftover line all say "Guardado" (`finances.type.saving`, `finances.month.saving`, `finances.commit.group.saving`). "Economias" is the Savings tab, not this. |
| Spending limit | limite | orçamento, teto, meta | A User's monthly cap for one Spending Category; en-US "limit". |
| Investment | investimento | ativo, aplicação | Money put away, with a value and what it serves (reserve or Goals). |
| Emergency reserve | reserva de emergência | poupança, fundo | The amount set aside for the unexpected; it has a target. |
| Goal | objetivo | meta, sonho | Something saved toward, with a target amount. Not "meta": that reads as a Spending limit. |
| Monthly contribution | aporte mensal | depósito, poupança mensal | What a User puts into savings each month. Sharing it among Goals is the "divisão do aporte", never "alocação". |

## Pantry terms

The Pantry is in Revenue, so these words come from `revenue/src/shared/i18n/catalogs.ts` (`nav.pantry`, `pantry.*`, `list.*`, `receipt.*`). Pending native-speaker review.

| GLOSSARY.md term | pt-BR | pt-BR words to avoid | Note |
|---|---|---|---|
| Pantry | despensa ("Despensa" as the screen's name) | estoque, inventário, geladeira | The in-stock group is "Na despensa"; a deleted item "sai da despensa". |
| Pantry item | item (plural "itens") | produto, mercadoria | "Novo item", "Renomear", "Editar item", "Excluir este item?". Its brand is "Marca preferida". |
| Fixed item | sempre comprar ("Sempre comprar" as the checkbox, "sempre comprar" in the row's meta line) | item fixo, favorito, recorrente | Described by what it does, not named as a noun. |
| Ran out | acabou (plural "acabaram") | esgotado, em falta, sem estoque | The button is "Acabou", the group "Acabaram", the row "acabou há {count} dias". Not "esgotado": that is the Drained Check-in level. A chosen day reads "Acabou em {dia}", and its button "Foi outro dia". |
| Shopping list | lista de compras | lista de mercado, carrinho | The groceries Spending limit beside it is "limite de mercado" ("Sobra no limite de mercado"). |
| Receipt | nota (short for "nota fiscal") | cupom, recibo, fatura | "Adicionar nota", "Ler QR da nota", "Nota já adicionada". The same word as a Transaction's Note; the two never share a screen, but the native speaker should confirm the overlap is acceptable. "Mercado" names the store ("receipt.store"). |
| Access key | chave de acesso | código, número da nota | "Chave de acesso ou link", "Colar a chave"; "44 números, abaixo do QR". |
| Unit kind | medir por ("Medir por" as the label, "Peso" and "Unidade" as the two choices) | tipo de unidade, tipo de medida | Whether an item's amounts are counted in grams or in units. The hint is "Ao mudar, compras em outra unidade ficam sem peso." |
| Weight per unit | peso de 1 unidade ("Quanto pesa 1 unidade?", "Peso de 1 un (g)") | peso unitário, gramatura | Asked once for a product when a receipt line's unit differs from the item's kind; "Pular" leaves it blank and the purchase shows without weight. "un" is the short unit. |
| Duration line | "{quantidade} dura ~{n} dias" ("500 g duram ~12 dias", "1 kg dura ~1 dia"), under the label "Duração" | dura em média, vida útil | The verb agrees with the amount as shown; the figure is the Amount of the latest purchase that has one and the days it lasts at the item's Cycle rate, and nothing shows until a Cycle counts. |
| Purchase missing its weight | sem peso ("Sem peso" as the warning badge) | sem quantidade, sem volume | A history purchase whose amount is unknown: it is left out of the duration until corrected, and its row has "Corrigir" like every other. |
| Amount | quantidade ("Corrigir quantidade", "Quantidade (g)", "Quantidade (un)", shown as "500 g", "1,5 kg", "2 un") | volume, peso (for a count), gramatura | What a purchase brought, in the item's unit; the Shopping list's quantities read the same way. Correcting it never changes the price. |

Apple and Android labels must match what the device shows in pt-BR. They are not yet verified on a pt-BR device.
