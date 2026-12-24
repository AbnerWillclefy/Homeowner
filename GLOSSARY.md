# Homeowner

Helps the people who look after their own home share the housework fairly, deciding each day who does which task so nobody gets overwhelmed.

## Language

The agreed Brazilian Portuguese wording for these terms is in [docs/glossary-pt-BR.md](docs/glossary-pt-BR.md).

### People and homes

**User**:
A person with an account. Owns their Baseline and their general Preferences and Restrictions, which travel with them between Homes.
_Avoid_: Person, Account, Profile

**Home**:
The place a group of Users live in and look after together, whether a house or an apartment.
_Avoid_: House, Household, Residence

**Resident**:
A User who lives in a Home. All Residents of a Home have equal say over it. A User is a Resident of at most one Home. Holds that User's Preferences and Restrictions for this Home's specific Chores.
_Avoid_: Member, Owner, Homeowner

**Invite**:
A single-use link a Resident shares to bring a new Resident into their Home, valid for seven days, or until a newer link replaces it.
_Avoid_: Invitation code, Join link

**Guest**:
A User invited into a Home they do not live in, with access limited by the Residents. A User can be a Guest of many Homes.
_Avoid_: Visitor, Friend

### Work

**Chore**:
Something the Home needs done, with a Category, any Demands, a base Effort, an Importance, how many people it takes (one or two), and a schedule for how often it comes due. A Chore with no schedule comes due once.
_Avoid_: Activity, Job, Todo

**Catalog**:
The fixed list of common Chores built into the app, from which a new Home's first Chores are picked based on the answers given about the Home when it is created.
_Avoid_: Templates, Library, Defaults

**Category**:
What kind of work a Chore is, such as kitchen, laundry, bathroom, floors, trash, outdoor or pets. Every Chore has exactly one. "Category" belongs to Chores only: money uses Spending Category.
_Avoid_: Type, Area, Tag

**Demand**:
Something a Chore asks of the body, such as heavy lifting, bending, heights or strong chemicals. A Chore has none or several.
_Avoid_: Requirement, Tag, Difficulty

**Task**:
One Chore to be done on one date, given to as many Residents as the Chore takes. A Chore has at most one open Task at a time.
_Avoid_: Assignment, Occurrence, Instance

**Effort**:
How draining a piece of work is for each person doing it, on a scale from 1 to 5. A Chore has a base Effort. An open Task has a current Effort, which can grow above the base while the Task stays undone.
_Avoid_: Difficulty, Cost, Duration

**Importance**:
How much it matters that a Chore gets done: essential, normal or nice to have.
_Avoid_: Priority, Urgency

**Completion**:
The record that specific people did a Task at a specific time. Any one of the Task's Residents can record it for all of them. It may name any Residents of the Home who did it, dated up to 30 days back. Any Resident of the Home can correct its time and who did it, up to 30 days back.
_Avoid_: Done flag, Checkmark

**Home history**:
Every Completion of the Home, newest first. Any Resident can correct one from the last 30 days.
_Avoid_: Log, Activity feed

### Capacity

**Energy**:
How much Effort a Resident can give on a given day, on the same scale as Effort. It is learned from what the Resident did: for each weekday, the mean Effort they completed on the 4 previous same weekdays, rounded up and capped by their Baseline ("learned Energy"). With no Completion in those 4 weeks it is the Baseline. Today's Energy is raised, never above the Baseline, so at least one Task can be proposed ([ADR 0040](docs/adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md)).
_Avoid_: Mood, Capacity, Stamina

**Baseline**:
A User's usual Energy for each day of the week, set on Me. It is the most Energy can be learned up to, and the Energy used when there is no history. A day with a Baseline of 0 is a rest day.
_Avoid_: Default energy, Normal

**Preference**:
A like, neutral or dislike, either general (a User's, about a Category) or specific (a Resident's, about one Chore of their Home). Specific beats general; neutral unless stated. It gives way to Importance, and Chores that several Residents dislike are shared out in turns.
_Avoid_: Favourite, Taste

**Restriction**:
Work a User cannot do, which the system never gives them: either general (a User's, about a Demand) or specific (a Resident's, about one Chore of their Home). It lasts until removed, and clears a Resident's responsibility for the Chores it covers (see Responsible).
_Avoid_: Limitation, Exclusion

**Responsible**:
The one Resident Allocation proposes a Chore's Tasks to (one of the two for a two-person Chore), set by any Resident of the Home. Nobody by default, meaning anyone can be proposed it. When the responsible Resident cannot do it that day, its Tasks wait in the pool for them instead of going to someone else. It binds Allocation only: any Resident can still Take or Complete those Tasks. Cleared when they leave the Home or get a lasting Restriction on the Chore.
_Avoid_: Owner, Assignee, In charge

**Away**:
A period, with a start and an end date, a User sets on Me while they are not home. While it lasts they get no Day Plan (starting today returns today's Proposed Tasks to the pool), and their days cost no Points. Only the User sees the dates.
_Avoid_: Vacation, Holiday, Leave

### Planning

**Allocation**:
The daily run, at a fixed time, that proposes which open Tasks each Resident does that day without exceeding anyone's Energy, except a Task alone on its Rescue day.
_Avoid_: Scheduling, Distribution

**Day Plan**:
What an Allocation proposes for one Home on one day. A Resident completes or refuses what it proposes to them; taking a Task from the pool adds it to their day.
_Avoid_: Schedule, Agenda, Daily list

**Rescue day**:
The day a long-overdue Task is proposed alone to a Resident. A Task overdue by more than 10 days leaves the daily plans and waits in the pool; its rescue day is the day, today or one of the next 6, on which the Resident it would go to has the most learned Energy (for a two-person Task, the day the less energetic partner has the most). A Task overdue by 17 days or more goes on its first possible day. On that day it is the Resident's whole Day Plan, even above their Energy; it is a rescue-day Task. The day is worked out afresh each day, never stored ([ADR 0040](docs/adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md)).
_Avoid_: Catch-up day, Overdue day

The Check-in (a daily report of how a Resident felt) and the Commitment (accepting a Task from the Day Plan) were removed by [ADR 0040](docs/adr/0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md): Energy is learned from what Residents do, and nothing is Committed.

**Voice command**:
Something a Resident says to the app, such as "I'll take the dishes", that it turns into proposed changes to Chores or Tasks, shown before they apply. Task actions and Completions apply after a short timer unless the Resident cancels; Chore changes wait for Confirm.
_Avoid_: Voice assistant, Speech command

**Weekly insight**:
A short reading of a Resident's past week, written by the model each Monday for that Resident only: one summary and exactly one recommendation. Advisory text; it changes nothing ([ADR 0041](docs/adr/0041-the-weekly-insight-sends-names-chore-titles-and-the-readers-own-week-to-the-model.md)).
_Avoid_: Report, Digest, Coach

### Rewards

Points, Tiers and the Ranking are the game of the app ([ADR 0038](docs/adr/0038-points-follow-the-day-plan-and-settle-after-the-correction-window.md), [ADR 0039](docs/adr/0039-the-global-ranking-is-opt-in-under-a-nickname.md)). The values (Points per Effort, the rescue bonus, the daily loss, the thresholds and the protection length) are named constants the product manager sets.

**Points**:
What a User earns for following their Day Plan: a Task the plan proposed to them and that they completed on that day earns Points weighted by its Effort, and a rescue-day Task earns a bonus on top. Tasks taken from the pool earn none. From the third day in a row without a Completion, the User loses Points each day; refusing never costs Points. Points never go below 0 and follow the User across Homes. A day's Points can still change for 30 days, while its Completions can be corrected, and are fixed after that.
_Avoid_: Score, XP, Experience

**Tier**:
Where a User's Points place them: Bronze, Silver, Gold, Platinum or Diamond, by fixed thresholds. A promotion holds the Tier for a few days of protection even if Points fall; after that the Tier follows the Points and can drop more than one step at once.
_Avoid_: League, Badge, Division

**Ranking**:
One list across all Homes of the Users who chose a Nickname, ordered by Points. Each row shows only the position, Nickname, Tier and Points.
_Avoid_: Leaderboard, Scoreboard

**Nickname**:
The name a User chooses to appear in the Ranking: unique regardless of case, 3 to 20 characters, changeable. A User without one is not in the Ranking; removing it opts out at once.
_Avoid_: Username, Handle, Display name

### Money

Finances is open only to Users on an allowlist of emails. These terms are about money; "Category" stays with Chores.

**Revenue**:
The name of the app that holds Finances; never a money term. Money coming in is Monthly income.
_Avoid_: Finance app, Money app

**Transaction**:
One movement of money on a Source, such as a purchase or a payment, with a date, an amount and a description.
_Avoid_: Entry, Expense, Payment

**Note**:
Free text a User writes on a Transaction; the sync never changes it. On an Installment plan, every part shares one Note.
_Avoid_: Memo, Comment, Description

**Source**:
A place Transactions come from, such as a bank account or a credit card, connected to the app. A credit card's Transactions count as spent in the month their card bill is due, not the day they were made. The User can give a Source a display name of their own; the bank's name is kept beside it.
_Avoid_: Account, Bank, Connection

**Spending Category**:
What a Transaction was spent on, such as groceries, transport or rent. Every Transaction has at most one. It is not a Chore's Category.
_Avoid_: Category, Tag, Label

**Bill to pay**:
Money owed that is due on a date, such as the credit card bill, rent or a utility. It is not a Transaction until it is paid. A credit card Source's bill is never entered by the User: a closed bill takes the total the bank reports; the open bill is the app's sum of the card's charges since the last closing plus the known installments; a card the bank sends no bills for keeps the app's computed bill.
_Avoid_: Invoice, Debt, Due

**Manual card**:
A credit card with no bank connection, such as a partner's, that the User types by hand: a name, a due day and the card bill total for each of the next 12 months. It is not a Source. A month with no typed total repeats the latest typed one before it, and a card with none counts 0. It shows with the card bills in the Projection and the Overview, and a Pix to the person named on it is a Transfer, never an Expense.
_Avoid_: Fake card, Offline card, Custom card

**Installment plan**:
A purchase paid in several equal parts over several months. Each part is a Transaction, and all its parts share one Spending Category: setting it on one sets it on the rest, and parts imported later take it. Its parts also share one Note.
_Avoid_: Financing, Loan, Subscription

**Monthly income**:
The money a User expects to receive each month, which Finances compares with what is spent. It is also the fallback income of the Month-end balance: in the current month until the real income arrives, and in every later month.
_Avoid_: Salary, Revenue, Earnings

**Leftover**:
What remains of the Monthly income after everything a month takes: Monthly income − (the card bill each month counts: in the current month the bill still to pay, in later months the next bill after it + other Bills to pay + installments off the card + Planned spending + money already spent off the card this month + the larger of the month's Saving and the Monthly contribution). It can be negative, and is absent when no Monthly income is set.
_Avoid_: Balance (that is the Month-end balance), Surplus, Savings

**Daily allowance**:
The Leftover with the Planned spending added back, divided by the days left in the month, today included (São Paulo calendar): the Planned spending is what those days are for, so it is not taken out twice. It is negative when that sum is, and absent when no Monthly income is set or the month is not the current one.
_Avoid_: Daily budget, Daily limit

**Pace**:
The money spent so far this month, day by day (cumulative), against a straight line from 0 on the first day to (Monthly income − Leftover) on the last. Absent when no Monthly income is set; a past month holds all its days. It is not the usual pace, the average of the previous months' spending, nor the Leftover at current pace.
_Avoid_: Average, Trend

**Planned spending**:
What each Spending Category is still expected to take in a month, which lowers that month's Leftover. A category with a Spending limit plans its limit; one without plans its Usual spending. Both subtract what already counts for the category in the month, never going below zero.
_Avoid_: Budget, Forecast, Reserve

**Usual spending**:
What a Spending Category normally takes in a month: the median of its monthly spending over the 3 months before the current one, so a one-off purchase does not move it. Months before the User's first data are left out; with two months it is their mean; a negative value counts as 0. In pt-BR, "Gasto habitual".
_Avoid_: Average spending, Pace (the month's cumulative chart)

**Leftover at current pace**:
The same sum as the Leftover, with every Spending Category planning its Usual spending instead of its Spending limit. Compared with the Leftover it shows what the month would leave if the Resident spent as usual. Absent when no Monthly income is set. In pt-BR, "Sobra no ritmo atual".
_Avoid_: Pace (the month's cumulative chart), Projected leftover

**Month-end balance**:
The money a User's checking Sources will hold when a month ends. The current month starts from today's latest balance of each checking Source (savings Sources left out), each later month from the previous month's Month-end balance. It ends at that start + the month's income still to come − what the month still pays, where a card bill counts in the month it is due, never earlier. The month's income is the Monthly income until one income Transaction of at least half of it arrives on a checking Source. From then on the current month adds no income, since it is already inside today's balance; each later month adds the Monthly income. Two of them: by plan and at current pace (planned spending from the Usual spending). Absent without a Monthly income and for months before the current one. In pt-BR, "Saldo no fim do mês".
_Avoid_: Leftover, Balance (alone), Projected balance

**Saving**:
Money a User puts aside, such as money moved into an investment, net of what they take back. It is neither spending nor a Transfer: it is left out of spending totals and lowers the Leftover. The Transaction type is `saving`.
_Avoid_: Investment (that is the asset), Savings (the Savings tab and the Goals and Emergency reserve), Transfer

**Spending limit**:
The most a User wants to spend in one Spending Category in a month. It is set once and holds for every month; a category with no limit has none.
_Avoid_: Budget (in copy), Cap, Quota

**Investment**:
Money a User has put away, with a name, a current value and what it serves: the Emergency reserve or the Goals. An Investment can be typed by hand or come from the bank; one from the bank starts with nothing picked and counts toward neither until the User picks.
_Avoid_: Asset, Account, Portfolio

**Net worth**:
Source balances + Investments − card bills not yet paid. Every Investment counts, picked or not. Card Sources' own balances are never counted, and Bills to pay that are not on a card are left out. A card bill is not yet paid until its due date passes: the closed bill and the open bill both count while their due date (the one the bank reported, else the card's due day) is today or later, because nothing records a bill as paid and, after the due date, the payment has already left a checking balance. A bill that has not opened yet (its charges are only future installments) is left out. A card with neither a reported bill nor a due day counts only its current month. Its daily series is Source balances + Investments only, since past days' card bills are not stored.
_Avoid_: Wealth, Total balance

**Emergency reserve**:
The amount a User wants set aside for the unexpected. It has a target; the Investments that serve it count toward it.
_Avoid_: Rainy-day fund, Safety net, Savings (alone)

**Goal**:
Something a User saves toward, with a target amount and, optionally, a target month. Goals are ordered; the order decides who is served first.
_Avoid_: Objective, Dream, Target (alone)

**Monthly contribution**:
The amount a User puts into savings each month, and the share of it that goes to the Emergency reserve; the rest goes to the Goals. Sharing it among the Goals is the "contribution split", never "allocation": Allocation is the Chores module.
_Avoid_: Deposit, Savings rate

### Pantry

The Pantry lives in Revenue, behind the same allowlist as Finances. It belongs to one User, not to a Home, and its receipts are not Transactions.

**Pantry**:
A User's list of the groceries they keep at home, each a Pantry item marked in stock or Ran out. In pt-BR, "Despensa".
_Avoid_: Inventory, Stock, Fridge

**Pantry item**:
One generic thing kept at home, such as rice or coffee, never a brand or a pack size: "Arroz", not the receipt's "ARROZ T1 5KG". It has a name unique for the User (ignoring case), an optional preferred brand, and may be a Fixed item. Receipt lines are matched to it, and each matched line is a purchase that gives it a last price.
_Avoid_: Product, SKU, Ingredient

**Fixed item**:
A Pantry item the User always buys, so it is on every Shopping list whether or not it Ran out. The control reads "Sempre comprar" (en "Always buy").
_Avoid_: Staple, Favourite, Recurring item

**Ran out**:
The state of a Pantry item the User marked as finished ("Acabou") after its latest purchase. It is never stored: it holds while the latest run-out is later than the latest purchase, so a purchase on a later day puts the item back in stock, and a run-out on the purchase day does not count. There is no "running low". The run-out is today unless the User picks another day ("Foi outro dia"), and the current one can be re-dated; either day falls after the latest purchase and no later than today.
_Avoid_: Out of stock, Empty, Finished, Running low

**Unit kind**:
How a Pantry item's Amounts are counted: weight (in grams) or count (in units). The first receipt line matched to the item suggests it (`KG` is weight, any other unit count), and the User can change it ("Medir por"). Changing it leaves earlier purchases in the other unit missing their Amount unless a Weight per unit converts them.
_Avoid_: Unit type, Measure

**Amount**:
What one purchase of a Pantry item brought, in its Unit kind. It is worked out on every read, never stored: the User's correction if made in the current kind, else the receipt line's quantity when its unit fits the kind, else that quantity converted by the product's Weight per unit, else it is missing ("Sem peso"). Correcting an Amount never changes the price.
_Avoid_: Volume, Size

**Weight per unit**:
The grams one unit of a product weighs, given by the User when a receipt line's unit does not fit the item's Unit kind. It is remembered for the product (the receipt line's description), so it converts that product's later and earlier purchases alike.
_Avoid_: Unit weight, Grammage

**Cycle**:
One stretch of a Pantry item's use: from the first purchase after a run-out to the next run-out, holding every purchase in between; a purchase on a run-out's day starts the next cycle. A cycle with no purchase, or with a purchase missing its Amount, is left out. The item's duration is the counted cycles' total days over their total Amount, shown for the Amount of its latest purchase that has one ("500 g duram ~12 dias"); with no counted cycle there is none ([ADR 0033](docs/adr/0033-a-pantry-items-duration-is-days-per-amount-over-whole-cycles.md)).
_Avoid_: Period, Average duration

**Shopping list**:
The next shopping trip's list, built by the app: every Pantry item that Ran out and every Fixed item, with a quantity in the item's Unit kind (the User's, else the Amount of the latest purchase that has one, else one unit), a price scaled from that purchase's line total and the expected total over the priced rows. The User can change a quantity or remove an item until it is next bought. Ticking items off in the store stays on that device.
_Avoid_: Grocery list, Cart, Order

**Receipt**:
A grocery store's NFC-e, the electronic consumer receipt, added to the Pantry by its QR code, its Access key or a photo. Its lines are matched to Pantry items or marked "not a pantry item". A receipt is added once: adding it again shows the one saved.
_Avoid_: Invoice, Bill, Note (that is the User's text on a Transaction)

**Access key**:
The 44 digits that identify an NFC-e, printed under its QR code and carried in the QR link. Only the key is read from what the User scans or types; the app finds the state's consultation page from its first two digits.
_Avoid_: Code, Receipt number, Barcode
