package finance

import (
	"slices"
	"time"
)

// Card is a credit card Source, with whether both its bill days are set, its due day and
// the bills its bank reported.
type Card struct {
	ID, Name      string
	CloseDay      int // the bill close day, 0 when unknown
	DueDay        int // the bill due day, 0 when unknown
	BillDaysKnown bool
	Bills         []StoredBill
}

// StoredBill is a card bill as the bank reported it: the day it closed, the day
// it is due and its total, which may be negative (a credit balance), and whether the
// bank put the charges of its closing day in it (HoldsClosingDay).
type StoredBill struct {
	ClosesOn, DueOn time.Time
	TotalCents      int64
	Paid            bool // a debit off the cards matched its total
	// HoldsClosingDay is whether the bank put the charges posted on ClosesOn in this bill, as
	// decided by decideClosingDays; false keeps the rule that they go to the next one.
	HoldsClosingDay bool
}

// Edge is the first posted day of the bill after this one: the day after ClosesOn when the
// bank's bill holds the closing day's charges, ClosesOn itself otherwise (ADR 0021, amended).
func (b StoredBill) Edge() time.Time {
	if b.HoldsClosingDay {
		return b.ClosesOn.AddDate(0, 0, 1)
	}
	return b.ClosesOn
}

// CardBill is what one card's bill takes from a month. FromBank is true when
// AmountCents is the bank's total for the bill the month counts (due in the month, or in later months the next bill after the current month's, ADR 0024 amendment); DueOn and
// ClosesOn are that bill's days, nil otherwise. Manual marks a manual card's
// line: its amount is typed, its days are known and it has no closing day.
type CardBill struct {
	SourceID, Name  string
	AmountCents     int64
	BillDaysKnown   bool
	FromBank        bool
	DueOn, ClosesOn *time.Time
	Manual          bool
}

// ManualCard is a credit card the User keeps by hand, with no bank connection: its
// bill of a month is the total typed for it, never read from a bank.
type ManualCard struct {
	ID, Name string
	DueDay   int
	// PixRecipient is the name whose Pix pays the card's bill, nil when none.
	PixRecipient *string
	Bills        []ManualBill // the typed months, earliest first
}

// ManualBill is the total the User typed for the bill of one month (a UTC first-of-month).
type ManualBill struct {
	Month      time.Time
	TotalCents int64
}

// ManualBillIn is the manual card's bill in the month: the latest typed month at or
// before it, or 0 when none. bills are sorted by month, earliest first. A typed 0 is a
// value, so it carries forward too.
func ManualBillIn(bills []ManualBill, month time.Time) int64 {
	var cents int64
	for _, b := range bills {
		if monthIndex(b.Month) > monthIndex(month) {
			break
		}
		cents = b.TotalCents
	}
	return cents
}

// OtherBill is a Bill to pay that is not a card bill; Cents is the snapshot
// amount of a paid month.
type OtherBill struct {
	ID, Name string
	Cents    int64
	Paid     bool
}

// MonthOutlook is what a month takes from the Monthly income.
type MonthOutlook struct {
	Cards                  []CardBill
	OtherBills             []OtherBill
	OtherInstallmentsCents int64
	// Planned is the rest of what each Spending Category plans, in
	// SpendingCategories order, only for those with either plan above 0.
	// PlannedCents sums the by-plan Cents.
	Planned      []PlannedLine
	PlannedCents int64
	// PacePlannedCents sums the lines' PaceCents: the rest of every category's
	// Usual spending, limits ignored.
	PacePlannedCents int64
	// SpentOffCardCents is set only on the current month.
	SpentOffCardCents *int64
	// SavingCents is the larger of the month's actual saving and the Monthly contribution.
	SavingCents int64
	TotalCents  int64
	// LeftoverCents is income minus total; nil when no income is set.
	LeftoverCents *int64
	// PaceLeftoverCents is the Leftover at current pace: income minus the total
	// with PacePlannedCents in place of PlannedCents; nil when no income is set.
	PaceLeftoverCents *int64
	// Cycles is each card's bill cycle by Source id, only in the current month
	// and only for a card whose bill is a cycle (not a count by month).
	Cycles map[string]BillCycle
}

// BillCycle is the bill a card counts in the current month: the posted days
// [HeldFrom, HeldTo) of the charges it holds (while open, HeldTo is the next closing, or the day after today without typed days), its
// closing and due days (nil when unknown) and whether it has closed.
type BillCycle struct {
	HeldFrom, HeldTo, ClosesOn, DueOn *time.Time
	Closed                            bool
}

// PlannedLine is what is still planned for one Spending Category: Cents by plan
// (its limit, else its Usual spending, minus what already counts) and PaceCents
// at current pace (always its Usual spending, minus what already counts), both
// clamped at 0. Limited is true when the category has a Spending limit.
type PlannedLine struct {
	Category  string
	Cents     int64
	PaceCents int64
	Limited   bool
}

// Outlook works out `months` months from `from` (a UTC first-of-month). rows
// are the counted Txns (PostedOn is the CountsOn day), manual the manual cards
// (each adds a Manual card bill to every month, ManualBillIn, after the connected cards;
// never paid-detected, as with Bills), plans the Installment
// plans and bills[i] every Bill of month i, paid or not.
//
// limits are the Spending limits by category; today is the real day (zero when
// unknown), and its month is the only one with SpentOffCardCents.
// Two plans are worked out for each category. Planned by plan is its limit, or
// without a limit its baseline (the Usual spending: the median of its spend in the
// 3 months before current, see plannedBaseline, the same for every month of the
// horizon; a negative one plans 0). Planned at current pace is always the
// baseline, limits ignored. Each subtracts what already counts for the category
// in the month (every row, card or not, plus the installments still to come; in
// the current month the rows the shown card bills hold and those off the cards),
// the counted amount clamped at zero and the result too. A category is listed
// when either plan is above 0. LeftoverCents is the Leftover by plan;
// PaceLeftoverCents is the Leftover at current pace, the same sum with the pace plan
// (both nil without income).
//
// contribution is the Monthly contribution (0 when none). Each month puts aside
// the larger of its actual saving (never below 0) and the contribution, so the
// two are never added: that is SavingCents, part of the total. SpentOffCardCents is the
// month's Expenses on Sources that are not cards, without those a Bill payment
// points to: the paid Bill is already in the other Bills.
//
// shortcut: a Bill in a category with a limit counts in both plans (by plan and at pace) in future months, upgrade when a Bill can name its Spending Category.
//
// In the month today is in, a card's bill is the one still to pay
// (currentCardBill, ADR 0024). Each month after it counts the next bill after that one:
// the bill due in the month plus the card's shift, the months from the current month to the
// due month of the bill it counts (0 when that bill is due in the current month, or its due
// day is unknown), so no month is left without a bill (ADR 0024, amended). Months before the
// current one and horizons without it use the bill due in the month. A month's bill is,
// when the bank reported a bill due in it, that bill's
// total (ADR 0021), the owed installments not added because the total holds
// them. Otherwise it is the card's Expenses counting in the month plus the
// installments of its plans numbered above Plan.Number due in it; for a card
// with reported bills only the Expenses posted on or after the edge (StoredBill.Edge) of the latest
// reported bill due before the month count, the earlier ones being inside a
// bank total. A charge the bank named into a bill (Txn.BillClosesOn) is in that bill, not by its day.
// Outlook first decides each bill's closing-day charges (decideClosingDays) and places the card plans
// in the bills their latest charge is in (placePlans); outlookOf is the rest, for callers that did both. A card with no reported bill uses the second rule over every
// Expense. ProjectInstallments is not used because it emits the latest charge
// again when it is on a bill not yet due, and that charge is already in rows. A
// plan on a Source that is not a card stays in OtherInstallmentsCents. A Bill whose month was paid with a card
// Transaction is left out: that money is in a card bill.
//
// shortcut: a card-paid Bill counts twice in the current month until its charge posts (last month's charge is in this month's card bill, this month's is still expected), upgrade when the PWA shows it.
func Outlook(rows []Txn, cards []Card, manual []ManualCard, plans []Plan, bills [][]MonthBill, income *int64, limits, baseline map[string]int64, contribution int64, today, from time.Time, months int) []MonthOutlook {
	cards = decideClosingDays(cards, rows)
	return outlookOf(rows, cards, manual, placePlans(plans, cards), bills, income, limits, baseline, contribution, today, from, months)
}

// outlookOf is Outlook for cards decideClosingDays has decided and plans placePlans has placed,
// which loadOutlook does once for its own use of the plans.
func outlookOf(rows []Txn, cards []Card, manual []ManualCard, plans []Plan, bills [][]MonthBill, income *int64, limits, baseline map[string]int64, contribution int64, today, from time.Time, months int) []MonthOutlook {
	byCard := map[string][]Txn{}
	for _, t := range rows {
		byCard[t.SourceID] = append(byCard[t.SourceID], t)
	}
	var loose []Plan
	owed := map[string][]int64{}               // card id -> installments owed per month
	toCome := make([]map[string]int64, months) // month -> category -> installments not yet charged
	for i := range toCome {
		toCome[i] = map[string]int64{}
	}
	for _, p := range plans {
		if !p.Card {
			loose = append(loose, p)
			continue
		}
		if owed[p.SourceID] == nil {
			owed[p.SourceID] = make([]int64, months+billLead) // a shifted month reads up to billLead months on
		}
		for k := p.Number + 1; k <= p.Total; k++ {
			if i := monthIndex(p.Month.AddDate(0, k-p.Number, 0)) - monthIndex(from); i >= 0 && i < months+billLead {
				owed[p.SourceID][i] += p.AmountCents
				if i < months {
					toCome[i][p.Category] += p.AmountCents
				}
			}
		}
	}
	other := ProjectInstallments(loose, from, months)
	for _, p := range loose {
		for i, lines := range ProjectInstallments([]Plan{p}, from, months) {
			for _, l := range lines {
				toCome[i][p.Category] += l.AmountCents
			}
		}
	}
	current := today
	if !today.IsZero() {
		current = time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
	}
	isCurrent := func(m time.Time) bool { return !today.IsZero() && monthIndex(m) == monthIndex(current) }
	taken := map[string]billSpan{} // card id -> the charges the current month's bill holds
	shift := map[string]int{}      // card id -> months from the current month to the due month of the bill it counts
	isCard := map[string]bool{}
	for _, c := range cards {
		isCard[c.ID] = true
	}
	out := make([]MonthOutlook, months)
	for i := range out {
		m := from.AddDate(0, i, 0)
		o := MonthOutlook{Cards: []CardBill{}, OtherBills: []OtherBill{}, Planned: []PlannedLine{}}
		var monthRows, offCard []Txn
		for _, t := range rows {
			if monthIndex(t.PostedOn) != monthIndex(m) {
				continue
			}
			monthRows = append(monthRows, t)
			if !isCard[t.SourceID] && !t.Linked {
				offCard = append(offCard, t)
			}
		}
		var held []Txn // in the current month: the rows the shown card bills hold, and the month's off the cards
		for _, c := range cards {
			var bill CardBill
			var span billSpan
			if isCurrent(m) {
				bill, span = currentCardBill(c, byCard[c.ID], today)
				for _, t := range byCard[c.ID] {
					if span.from.IsZero() && monthIndex(t.PostedOn) == monthIndex(m) || !span.from.IsZero() && span.holds(t) {
						held = append(held, t)
					}
				}
				if !span.from.IsZero() {
					taken[c.ID] = span
					if o.Cycles == nil {
						o.Cycles = map[string]BillCycle{}
					}
					o.Cycles[c.ID] = cycleOf(c, bill, span, today)
					if due := o.Cycles[c.ID].DueOn; due != nil {
						shift[c.ID] = min(billLead, max(0, monthIndex(*due)-monthIndex(m)))
					}
				}
			} else {
				bill = dueCardBill(c, byCard[c.ID], taken[c.ID], m.AddDate(0, shift[c.ID], 0))
			}
			// A closed bill holds no installment still to be charged: those go to the open one.
			if !bill.FromBank && span.to.IsZero() && owed[c.ID] != nil {
				bill.AmountCents += owed[c.ID][i+shift[c.ID]]
			}
			o.Cards = append(o.Cards, bill)
			o.TotalCents += bill.AmountCents
		}
		for _, c := range manual {
			due := DueDate(m.Year(), m.Month(), c.DueDay)
			bill := CardBill{SourceID: c.ID, Name: c.Name, AmountCents: ManualBillIn(c.Bills, m), BillDaysKnown: true, Manual: true, DueOn: &due}
			o.Cards = append(o.Cards, bill)
			o.TotalCents += bill.AmountCents
		}
		if i < len(bills) {
			for _, b := range bills[i] {
				if b.CardPaid {
					continue
				}
				o.OtherBills = append(o.OtherBills, OtherBill{b.ID, b.Name, b.ExpectedCents, b.Paid})
				o.TotalCents += b.ExpectedCents
			}
		}
		for _, l := range other[i] {
			o.OtherInstallmentsCents += l.AmountCents
		}
		o.TotalCents += o.OtherInstallmentsCents
		counted := MonthTotals(monthRows).ByCategory
		if isCurrent(m) {
			for _, t := range monthRows {
				if !isCard[t.SourceID] {
					held = append(held, t)
				}
			}
			counted = MonthTotals(held).ByCategory
		}
		for _, c := range SpendingCategories {
			plan, limited := limits[c]
			pace := max(0, baseline[c])
			if !limited {
				plan = pace
			}
			if plan <= 0 && pace <= 0 {
				continue
			}
			spent := max(0, counted[c]+toCome[i][c])
			left, paceLeft := max(0, plan-spent), max(0, pace-spent)
			o.Planned = append(o.Planned, PlannedLine{Category: c, Cents: left, PaceCents: paceLeft, Limited: limited})
			o.PlannedCents += left
			o.PacePlannedCents += paceLeft
		}
		o.TotalCents += o.PlannedCents
		if isCurrent(m) {
			spent := MonthTotals(offCard).Spend
			o.SpentOffCardCents = &spent
			o.TotalCents += spent
		}
		o.SavingCents = max(max(0, MonthTotals(monthRows).Saving), contribution)
		o.TotalCents += o.SavingCents
		if income != nil { // income <= maxIncomeCents, so the subtraction cannot overflow
			left := *income - o.TotalCents
			o.LeftoverCents = &left
			paceLeft := *income - (o.TotalCents - o.PlannedCents + o.PacePlannedCents)
			o.PaceLeftoverCents = &paceLeft
		}
		out[i] = o
	}
	return out
}

// plannedBaseline is each category's Usual spending: the median of its monthly
// spend over the 3 months before current (a UTC first-of-month), so one big month
// does not move it. The median of two months is their mean, rounded half up. It is
// signed so a refund offsets another month's purchase (Outlook clamps at
// 0). rows are SpendRows, PostedOn being the CountsOn day. A month counts when it
// has any row, a Bill payment (Linked) or a Transfer included, so a month with no
// spend in the category is a 0 and months before the User's first data are left
// out. The sum leaves Linked rows out: the paid Bill is already in the
// other Bills. current is the real current month, not the month asked for.
//
// A registered Bill is in the other Bills too, but the bank rarely names it, so
// in each month every Bill also leaves out the Expense off the cards nearest
// its expected amount, within a tenth of it either way (billPaymentRows). A Linked
// row can be that nearest one, and then nothing more is left out.
//
// shortcut: a Bill is matched by amount alone, so a Bill varying more than a tenth (power) still counts twice and one can take an unrelated payment of the same size; upgrade when a Bill can name its Spending Category.
func plannedBaseline(rows []Txn, cards []Card, bills []Bill, current time.Time) map[string]int64 {
	first := monthIndex(current) - paceMonths
	counted := map[int]bool{}
	var window []Txn
	for _, t := range rows {
		if m := monthIndex(t.PostedOn); m >= first && m < monthIndex(current) {
			counted[m] = true
			window = append(window, t)
		}
	}
	out := map[string]int64{}
	if len(counted) == 0 {
		return out
	}
	paid := billPaymentRows(window, cards, bills)
	var spent []Txn
	for i, t := range window {
		if !t.Linked && !paid[i] {
			spent = append(spent, t)
		}
	}
	byMonth := map[int][]Txn{}
	for _, t := range spent {
		byMonth[monthIndex(t.PostedOn)] = append(byMonth[monthIndex(t.PostedOn)], t)
	}
	values := map[string][]int64{}
	for m := range counted {
		for c, sum := range MonthTotals(byMonth[m]).ByCategory {
			values[c] = append(values[c], sum)
		}
	}
	for c, v := range values {
		for len(v) < len(counted) { // a counted month without the category is a 0
			v = append(v, 0)
		}
		slices.Sort(v)
		if n := len(v); n%2 == 1 {
			out[c] = v[n/2]
		} else {
			out[c] = halfUp(v[n/2-1]+v[n/2], 2)
		}
	}
	return out
}

// billPaymentRows marks, by index in rows, the Expense off the cards each Bill
// takes in each month: the nearest to its expected amount within a tenth of it,
// the earliest on a tie. A row pays one Bill, the first to take it.
func billPaymentRows(rows []Txn, cards []Card, bills []Bill) map[int]bool {
	isCard := map[string]bool{}
	for _, c := range cards {
		isCard[c.ID] = true
	}
	taken := map[int]bool{}
	months := map[int]bool{}
	for _, t := range rows {
		months[monthIndex(t.PostedOn)] = true
	}
	for _, b := range bills {
		for m := range months {
			best, gap := -1, b.ExpectedCents/10+1
			for i, t := range rows {
				if taken[i] || t.Type != "expense" || isCard[t.SourceID] || monthIndex(t.PostedOn) != m {
					continue
				}
				if g := abs(-t.AmountCents - b.ExpectedCents); g < gap || g == gap && best >= 0 && t.PostedOn.Before(rows[best].PostedOn) {
					best, gap = i, g
				}
			}
			if best >= 0 {
				taken[best] = true
			}
		}
	}
	return taken
}

func abs(v int64) int64 {
	if v < 0 {
		return -v
	}
	return v
}

// closingDrift is how many days a bank's closing may differ from the typed day, and the least
// between two closings of a card.
const closingDrift = 7

// billSpan is the posted days [from, to) of a card's charges one bill holds, from and to being the edges of
// the bills around it (StoredBill.Edge); a zero to is an open bill,
// which holds them until its next closing (until, exclusive): an installment sent ahead past it is dated in its own month.
//
// closing is the closing day of a closed bill, the one a charge the bank named into it must give.
type billSpan struct{ from, to, until, closing time.Time }

// holds is whether the bill holds the charge: by the bill the bank named for it when it did
// (never the open bill when that one is closed, and a closed bill only when it is its own),
// else by the day it posted.
func (s billSpan) holds(t Txn) bool {
	if !t.BillClosesOn.IsZero() {
		if !s.to.IsZero() {
			return t.BillClosesOn.Equal(s.closing)
		}
		gap := t.BillClosesOn.Sub(s.until)
		return t.BillClosesOn.After(s.from) && gap <= closingDrift*24*time.Hour && -gap <= closingDrift*24*time.Hour
	}
	posted := t.Posted
	return !posted.Before(s.from) && (s.to.IsZero() || posted.Before(s.to)) && (s.until.IsZero() || posted.Before(s.until))
}

// billStart is the first posted day of the bill b follows prev (nil for the earliest stored): the
// edge of prev, or a month before the closing when prev is missing or older.
func billStart(prev *StoredBill, b StoredBill) time.Time {
	start := b.ClosesOn.AddDate(0, 0, -31)
	if prev != nil && prev.Edge().After(start) {
		start = prev.Edge()
	}
	return start
}

// decideClosingDays decides, for each stored bill of each card, whether the bank put the charges
// posted on its closing day in it (StoredBill.HoldsClosingDay): when its total is the spend through
// the closing day and not the spend before it. Both or neither keep the rule that they go to the
// next bill. The charges are those from the previous bill's edge; a charge the bank named into a
// bill counts only in that one, and in both sums. It returns the cards with their bills sorted by
// closing, leaving the inputs as they are.
// shortcut: the oldest bill whose charges are partly outside rows sums short and nearly always matches nothing, so it keeps the old rule; read more rows if it must not.
func decideClosingDays(cards []Card, rows []Txn) []Card {
	out := slices.Clone(cards)
	for i, c := range out {
		if len(c.Bills) == 0 {
			continue
		}
		bills := slices.Clone(c.Bills)
		slices.SortFunc(bills, func(a, b StoredBill) int { return a.ClosesOn.Compare(b.ClosesOn) })
		for j := range bills {
			var prev *StoredBill
			if j > 0 {
				prev = &bills[j-1]
			}
			closing := bills[j].ClosesOn
			// holds reports whether the bill's total is the spend through its closing day and not before it, counting from start.
			holds := func(start time.Time) bool {
				var before, through []Txn
				for _, t := range rows {
					switch {
					case t.SourceID != c.ID:
					case !t.BillClosesOn.IsZero():
						if t.BillClosesOn.Equal(closing) {
							before, through = append(before, t), append(through, t)
						}
					case t.Posted.Before(start):
					default:
						if t.Posted.Before(closing) {
							before = append(before, t)
						}
						if t.Posted.Before(closing.AddDate(0, 0, 1)) {
							through = append(through, t)
						}
					}
				}
				return bills[j].TotalCents == MonthTotals(through).Spend && bills[j].TotalCents != MonthTotals(before).Spend
			}
			bills[j].HoldsClosingDay = holds(billStart(prev, bills[j]))
			// An undecided previous bill (partly outside rows) may hold its closing day: if this bill only matches from the day after it, both do.
			if !bills[j].HoldsClosingDay && prev != nil && !prev.HoldsClosingDay && holds(prev.ClosesOn.AddDate(0, 0, 1)) {
				bills[j].HoldsClosingDay, prev.HoldsClosingDay = true, true
			}
		}
		out[i].Bills = bills
	}
	return out
}

// chargeDue is the due day of the bill a card charge posted on posted without a named bill falls in,
// for a card decideClosingDays decided: the stored bill whose posted days hold it; from the latest
// stored edge on, the typed days applied to the day or to the bank's latest edge plus closingDrift if
// later (the bill after a closing cannot close sooner); otherwise today's CountsOn.
func chargeDue(c Card, posted time.Time) time.Time {
	for i, b := range c.Bills {
		var prev *StoredBill
		if i > 0 {
			prev = &c.Bills[i-1]
		}
		if !posted.Before(billStart(prev, b)) && posted.Before(b.Edge()) {
			return b.DueOn
		}
	}
	if c.CloseDay == 0 || c.DueDay == 0 {
		return posted
	}
	if n := len(c.Bills); n > 0 {
		if l := c.Bills[n-1].Edge(); !posted.Before(l) {
			posted = later(posted, l.AddDate(0, 0, closingDrift))
		}
	}
	return CountsOn(posted, "credit_card", c.CloseDay, c.DueDay)
}

func later(a, b time.Time) time.Time {
	if b.After(a) {
		return b
	}
	return a
}

// placePlans moves each card plan to the month of the bill its latest charge is in (chargeDue), so
// the plan and the open bill agree on what a bank's closing holds. A plan the bank named a bill
// for, one without a posted day and one on a Source that is no card in cards keep their month.
func placePlans(plans []Plan, cards []Card) []Plan {
	out := slices.Clone(plans)
	for i, p := range out {
		j := slices.IndexFunc(cards, func(c Card) bool { return c.ID == p.SourceID })
		if !p.Card || p.Named || p.Posted.IsZero() || j < 0 {
			continue
		}
		due := chargeDue(cards[j], p.Posted)
		out[i].Month = time.Date(due.Year(), due.Month(), 1, 0, 0, 0, 0, time.UTC)
	}
	return out
}

// nextClosing is the typed closing after today, or the day after today without typed days.
func nextClosing(c Card, today time.Time) time.Time {
	if c.CloseDay == 0 || c.DueDay == 0 {
		return today.AddDate(0, 0, 1)
	}
	closes := DueDate(today.Year(), today.Month(), c.CloseDay)
	if !closes.After(today) {
		closes = DueDate(today.Year(), today.Month()+1, c.CloseDay)
	}
	return closes
}

// currentCardBill is the bill a card takes from the month today is in: the
// latest bill closed on or before today until it is paid or past due, then the
// open one, the charges posted from that bill's edge (the day after its closing when the bank put
// the closing day's charges in it, else the closing) until the next closing, which is at least
// closingDrift days past the bank's (installments still to
// be charged are the caller's). A charge the bank named into a bill is held only by that bill. The closing days are the bank's, or the typed
// ones without bank bills or when the bank has not reported the latest closing; a closed bill from typed days is its charges, with
// no total to tell it paid, so only its due day ends it. A card with neither
// keeps dueCardBill. span is the charges the bill holds (for a bank total, those
// since the closing before, or a month), zero when dueCardBill decided.
func currentCardBill(c Card, rows []Txn, today time.Time) (CardBill, billSpan) {
	out := CardBill{SourceID: c.ID, Name: c.Name, BillDaysKnown: c.BillDaysKnown}
	var last *StoredBill // the latest bank bill closed on or before today
	for _, b := range c.Bills {
		if !b.ClosesOn.After(today) && (last == nil || b.ClosesOn.After(last.ClosesOn)) {
			last = &b
		}
	}
	var closes time.Time // the latest typed closing on or before today
	if c.CloseDay > 0 && c.DueDay > 0 {
		if closes = DueDate(today.Year(), today.Month(), c.CloseDay); closes.After(today) {
			closes = DueDate(today.Year(), today.Month()-1, c.CloseDay)
		}
	}
	// Banks move a closing by a few days; a typed one a week past the bank's latest is a bill not reported yet.
	if last != nil && closes.After(last.ClosesOn.AddDate(0, 0, closingDrift)) {
		last = nil
	}
	var span billSpan
	switch {
	case last != nil && !last.Paid && !today.After(last.DueOn):
		out.AmountCents, out.FromBank, out.DueOn, out.ClosesOn = last.TotalCents, true, &last.DueOn, &last.ClosesOn
		span = billSpan{from: last.ClosesOn.AddDate(0, -1, 0), to: last.Edge(), closing: last.ClosesOn}
		for _, b := range c.Bills {
			if b.ClosesOn.Before(last.ClosesOn) && b.Edge().After(span.from) {
				span.from = b.Edge()
			}
		}
		return out, span
	case last != nil:
		span.from = last.Edge()
	case !closes.IsZero():
		span.from = closes
		if due := CountsOn(closes.AddDate(0, 0, -1), "credit_card", c.CloseDay, c.DueDay); !today.After(due) {
			span = billSpan{from: DueDate(closes.Year(), closes.Month()-1, c.CloseDay), to: closes, closing: closes}
		}
	default:
		return dueCardBill(c, rows, billSpan{}, time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)), span
	}
	if span.to.IsZero() {
		at := today
		if last != nil && !closes.IsZero() { // typed days: the bill after a bank closing cannot close within closingDrift of it
			at = later(today, last.ClosesOn.AddDate(0, 0, closingDrift))
		}
		span.until = nextClosing(c, at)
	}
	var held []Txn
	for _, t := range rows {
		if span.holds(t) {
			held = append(held, t)
		}
	}
	out.AmountCents = MonthTotals(held).Spend
	return out, span
}

// cycleOf describes the current bill of card c that currentCardBill gave with
// span: a closed bill's days are the bank's or follow its typed closing, an
// open bill's follow the typed days (the due day of the bill closing at span.until), and are unknown without them.
func cycleOf(c Card, bill CardBill, span billSpan, today time.Time) BillCycle {
	day := func(t time.Time) *time.Time { return &t }
	cy := BillCycle{HeldFrom: day(span.from)}
	typed := c.CloseDay > 0 && c.DueDay > 0
	switch {
	case bill.FromBank:
		cy.HeldTo, cy.Closed, cy.ClosesOn, cy.DueOn = day(span.to), true, bill.ClosesOn, bill.DueOn
	case !span.to.IsZero():
		cy.HeldTo, cy.Closed, cy.ClosesOn = day(span.to), true, day(span.to)
		cy.DueOn = day(CountsOn(span.to.AddDate(0, 0, -1), "credit_card", c.CloseDay, c.DueDay))
	case typed:
		cy.HeldTo, cy.ClosesOn, cy.DueOn = day(span.until), day(span.until), day(CountsOn(span.until.AddDate(0, 0, -1), "credit_card", c.CloseDay, c.DueDay))
	default:
		cy.HeldTo = day(span.until)
	}
	return cy
}

// dueCardBill is a card's bill due in month m (a first-of-month, already moved by the
// card's shift in the months after the current one): the bank's
// total when it reported one (ADR 0021), else the charges counting in m, only
// those posted on or after the edge of the latest bank bill due before m or
// already decided by the current month's bill (or that name a bill, whatever their day), and none that bill holds (taken).
func dueCardBill(c Card, rows []Txn, taken billSpan, m time.Time) CardBill {
	out := CardBill{SourceID: c.ID, Name: c.Name, BillDaysKnown: c.BillDaysKnown}
	var cutoff time.Time
	for _, b := range c.Bills {
		// A bill the current month already counted, or moved past once paid: its charges stay out too.
		decided := !taken.from.IsZero() && (!b.Edge().After(taken.from) || !taken.to.IsZero() && !b.Edge().After(taken.to))
		switch {
		case decided && b.Edge().After(cutoff):
			cutoff = b.Edge()
		case decided:
		case monthIndex(b.DueOn) == monthIndex(m):
			out.AmountCents, out.FromBank, out.DueOn, out.ClosesOn = b.TotalCents, true, &b.DueOn, &b.ClosesOn
			return out
		case monthIndex(b.DueOn) < monthIndex(m) && b.Edge().After(cutoff):
			cutoff = b.Edge()
		}
	}
	var inMonth []Txn
	for _, t := range rows {
		if monthIndex(t.PostedOn) == monthIndex(m) && (!t.BillClosesOn.IsZero() || !t.Posted.Before(cutoff)) && (taken.from.IsZero() || !taken.holds(t)) {
			inMonth = append(inMonth, t)
		}
	}
	out.AmountCents = MonthTotals(inMonth).Spend
	return out
}

// incomeArrivedPercent is the share of the Monthly income one income Transaction must reach to count as
// the salary having arrived.
// shortcut: one income of at least half the Monthly income counts as the salary, so a one-off large credit does too; upgrade to a payer seen each month if a false trigger is reported.
const incomeArrivedPercent = 50

// MonthEnd is how one month ends in the money of the checking Sources, from monthEnds.
// StartCents is the balance the month starts with and IncomeCents the income it brings;
// Received is true when that income is the sum of the month's income Transactions, already in the
// balance, false when it is the Monthly income still to arrive. EndCents is the Month-end balance
// by plan and PaceEndCents at current pace (its own chain, from its own starts).
// DueLaterCents is set only on the current month: the card bills due after it, which its Leftover
// counts but its balance does not pay.
type MonthEnd struct {
	StartCents, IncomeCents int64
	Received                bool
	EndCents, PaceEndCents  int64
	DueLaterCents           *int64
}

// monthEnds works out the Month-end balance of each month of outlook (the result of Outlook
// for the same rows, cards, income, today and from), one entry per month and nil for a month with
// none: those before the current one, and all of them when today is zero, the current month is
// outside the horizon or there is no Monthly income. start is the sum of the latest balance of the
// checking Sources.
//
// The current month ends at start, plus the Monthly income unless the salary arrived
// (an income Transaction of incomeArrivedPercent of it on a Source that is not a card), minus
// what is still to pay: the card bills due in the month, Manual cards due today or later,
// unpaid Bills, installments off the card, planned spending and the rest of the saving. What the
// Leftover also takes but is already out of the balance (spent off the cards, paid Bills, Manual
// cards past due, saving made) and the card bills due later are not subtracted, so
// end = Leftover + card bills due later + what the month's start already holds. A card bill counts
// in the month it falls due, not in the month Outlook counts it: due later is
// left out of the current month and counted once in the month it falls due, one past the
// horizon dropped. Each later month starts at the previous end and brings the Monthly income.
// The planned spending of the current month is taken out of it though a card may bill it next
// month; later card bills hold only charges already posted, so nothing counts it twice.
//
// shortcut: a closed bill from typed days (no bank bill) stays still to pay until its due day though paid early, so the chain is low by it meanwhile; upgrade when the bank's bills are read for every card or a User reports it.
// shortcut: an income on a savings Source counts as received though it is not in start, upgrade when a User reports it.
func monthEnds(outlook []MonthOutlook, rows []Txn, cards []Card, start int64, income *int64, today, from time.Time) []*MonthEnd {
	out := make([]*MonthEnd, len(outlook))
	cur := monthIndex(today) - monthIndex(from)
	if today.IsZero() || income == nil || cur < 0 || cur >= len(outlook) {
		return out
	}
	isCard := map[string]bool{}
	for _, c := range cards {
		isCard[c.ID] = true
	}
	var curRows []Txn
	var arrived, received int64
	for _, t := range rows {
		if monthIndex(t.PostedOn) != monthIndex(today) {
			continue
		}
		curRows = append(curRows, t)
		if t.Type == "income" && !isCard[t.SourceID] {
			received += t.AmountCents
			arrived = max(arrived, t.AmountCents)
		}
	}
	salaryIn := arrived*100 >= *income*incomeArrivedPercent
	// dueCards[k] is the connected cards' bills falling due in the month k of the horizon.
	dueCards := make([]int64, len(outlook))
	var dueLater, dueNow int64
	shift := map[string]int{}
	for _, c := range outlook[cur].Cards {
		if c.Manual {
			continue
		}
		due := cur
		if on := outlook[cur].Cycles[c.SourceID].DueOn; on != nil {
			due = monthIndex(*on) - monthIndex(from)
			shift[c.SourceID] = min(billLead, max(0, due-cur))
		}
		if due <= cur {
			dueNow += c.AmountCents
			continue
		}
		dueLater += c.AmountCents
		if due < len(outlook) {
			dueCards[due] += c.AmountCents
		}
	}
	for i := cur + 1; i < len(outlook); i++ {
		for _, c := range outlook[i].Cards {
			if c.Manual {
				continue
			}
			due := i + shift[c.SourceID]
			if c.DueOn != nil {
				due = monthIndex(*c.DueOn) - monthIndex(from)
			}
			if due < len(outlook) {
				dueCards[due] += c.AmountCents
			}
		}
	}
	o := outlook[cur]
	stillToPay := dueNow + o.OtherInstallmentsCents + o.PlannedCents + o.SavingCents - max(0, MonthTotals(curRows).Saving)
	for _, c := range o.Cards {
		if c.Manual && c.DueOn != nil && !c.DueOn.Before(today) {
			stillToPay += c.AmountCents
		}
	}
	for _, b := range o.OtherBills {
		if !b.Paid {
			stillToPay += b.Cents
		}
	}
	first := MonthEnd{StartCents: start, IncomeCents: *income, DueLaterCents: &dueLater}
	toArrive := *income
	if salaryIn {
		first.IncomeCents, first.Received, toArrive = received, true, 0
	}
	first.EndCents = start + toArrive - stillToPay
	first.PaceEndCents = start + toArrive - (stillToPay - o.PlannedCents + o.PacePlannedCents)
	out[cur] = &first
	for i := cur + 1; i < len(outlook); i++ {
		prev, o := out[i-1], outlook[i]
		var cardLines int64
		for _, c := range o.Cards {
			if !c.Manual {
				cardLines += c.AmountCents
			}
		}
		total := o.TotalCents - cardLines + dueCards[i]
		out[i] = &MonthEnd{
			StartCents: prev.EndCents, IncomeCents: *income,
			EndCents: prev.EndCents + *income - total, PaceEndCents: prev.PaceEndCents + *income - (total - o.PlannedCents + o.PacePlannedCents),
		}
	}
	return out
}
