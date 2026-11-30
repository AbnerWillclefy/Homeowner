package finance

import (
	"reflect"
	"testing"
	"time"
)

func edgeDay(s string) time.Time { v, _ := time.Parse(time.DateOnly, s); return v }

// edgeCard is a card typed closing 10, due 17 (or as given) with the bank's bills.
func edgeCard(closeDay, dueDay int, bills ...StoredBill) Card {
	return Card{ID: "a", Name: "a", CloseDay: closeDay, DueDay: dueDay, BillDaysKnown: closeDay > 0, Bills: bills}
}

// edgeCharge is a card purchase counting on its typed bill; named is the closing of the bank bill it names ("" for none), and then it counts on that bill's due day.
func edgeCharge(closeDay, dueDay int, posted string, cents int64, named, namedDue string) Txn {
	p := edgeDay(posted)
	t := Txn{SourceID: "a", PostedOn: CountsOn(p, "credit_card", closeDay, dueDay), Posted: p, AmountCents: -cents, Type: "expense"}
	if named != "" {
		t.BillClosesOn, t.PostedOn = edgeDay(named), edgeDay(namedDue)
	}
	return t
}

func TestOutlookBankBillEdges(t *testing.T) {
	t.Parallel()
	d := edgeDay
	march := StoredBill{ClosesOn: d("2026-03-08"), DueOn: d("2026-03-17"), TotalCents: 40000, Paid: true}
	ch := func(posted string, cents int64) Txn { return edgeCharge(10, 17, posted, cents, "", "") }
	named := func(posted string, cents int64) Txn {
		return edgeCharge(10, 17, posted, cents, "2026-03-08", "2026-03-17")
	}
	// 30000 spread over the bill, before its closing day
	before := []Txn{ch("2026-02-10", 10000), ch("2026-02-20", 10000), ch("2026-03-07", 10000)}
	open := func(cents int64) CardBill { return CardBill{"a", "a", cents, true, false, nil, nil, false} }
	withTotal := func(cents int64) []Card { b := march; b.TotalCents = cents; return []Card{edgeCard(10, 17, b)} }
	nov := StoredBill{ClosesOn: d("2026-10-28"), DueOn: d("2026-11-05"), TotalCents: 13000, Paid: true}
	nubank := func(posted string, cents int64) Txn { return edgeCharge(28, 5, posted, cents, "", "") }
	nextClosing := StoredBill{ClosesOn: d("2026-04-10"), DueOn: d("2026-04-17"), TotalCents: 99999}
	for name, c := range map[string]struct {
		today      string
		rows       []Txn
		cards      []Card
		want, next CardBill
	}{
		"closing-day charges in the closed bill: its total says so, and the open bill is what came after": {
			today: "2026-03-20", rows: append(slicesClone(before), ch("2026-03-08", 10000), ch("2026-03-12", 5000)),
			cards: withTotal(40000), want: open(5000), next: open(0),
		},
		"closing-day charges in the next bill: the total of the earlier charges keeps today's rule": {
			today: "2026-03-20", rows: append(slicesClone(before), ch("2026-03-08", 10000), ch("2026-03-12", 5000)),
			cards: withTotal(30000), want: open(15000), next: open(0),
		},
		"a total that matches neither option keeps today's rule": {
			today: "2026-03-20", rows: append(slicesClone(before), ch("2026-03-08", 10000), ch("2026-03-12", 5000)),
			cards: withTotal(35000), want: open(15000), next: open(0),
		},
		"a total that matches both options (no closing-day charge) keeps today's rule": {
			today: "2026-03-20", rows: append(slicesClone(before), ch("2026-03-12", 5000)),
			cards: withTotal(30000), want: open(5000), next: open(0),
		},
		"a charge dated after today but before the next closing is in the open bill": {
			today: "2026-03-20", rows: append(slicesClone(before), ch("2026-03-08", 10000), ch("2026-03-25", 700)),
			cards: withTotal(40000), want: open(700), next: open(0),
		},
		"a card due before its closing day: closing-day charges in the closed bill": {
			today: "2026-11-10", rows: []Txn{nubank("2026-10-05", 10000), nubank("2026-10-28", 3000), nubank("2026-11-02", 500)},
			cards: []Card{edgeCard(28, 5, nov)}, want: open(500), next: open(0),
		},
		"a card with no typed days: closing-day charges in the closed bill": {
			today: "2026-11-10", rows: []Txn{
				{SourceID: "a", PostedOn: d("2026-10-05"), Posted: d("2026-10-05"), AmountCents: -10000, Type: "expense"},
				{SourceID: "a", PostedOn: d("2026-10-28"), Posted: d("2026-10-28"), AmountCents: -3000, Type: "expense"},
				{SourceID: "a", PostedOn: d("2026-11-02"), Posted: d("2026-11-02"), AmountCents: -500, Type: "expense"}},
			cards: []Card{{ID: "a", Name: "a", Bills: []StoredBill{nov}}},
			want:  CardBill{"a", "a", 500, false, false, nil, nil, false}, next: CardBill{"a", "a", 0, false, false, nil, nil, false},
		},
		"a closing-day charge naming the closed bill stays out of the open one whatever the total": {
			today: "2026-03-20", rows: append(slicesClone(before), named("2026-03-08", 10000), ch("2026-03-12", 5000)),
			cards: withTotal(40000), want: open(5000), next: open(0),
		},
		"an installment posted after the closing that names the closed bill is not in the open bill": {
			today: "2026-03-20", rows: append(slicesClone(before), named("2026-03-12", 3000)),
			cards: withTotal(33000), want: open(0), next: open(0),
		},
		"an installment posted after the typed closing that names the open stored bill is in it": {
			today: "2026-03-20", rows: append(slicesClone(before), edgeCharge(10, 17, "2026-04-11", 3000, "2026-04-10", "2026-04-17")),
			cards: []Card{edgeCard(10, 17, march, nextClosing)}, want: open(3000), next: open(0),
		},
	} {
		got := Outlook(c.rows, c.cards, nil, nil, [][]MonthBill{nil, nil}, nil, nil, nil, 0, d(c.today), d("2026-03-01"), 2)
		if c.today == "2026-11-10" {
			got = Outlook(c.rows, c.cards, nil, nil, [][]MonthBill{nil, nil}, nil, nil, nil, 0, d(c.today), d("2026-11-01"), 2)
		}
		if !reflect.DeepEqual(got[0].Cards, []CardBill{c.want}) {
			t.Errorf("%s: current = %+v, want %+v", name, got[0].Cards, c.want)
		}
		if !reflect.DeepEqual(got[1].Cards, []CardBill{c.next}) {
			t.Errorf("%s: next month = %+v, want %+v", name, got[1].Cards, c.next)
		}
	}
}

func slicesClone(rows []Txn) []Txn { return append([]Txn(nil), rows...) }

// A card typed to close on the 15th, due on the 21st, whose bank closed on 13 March: an installment posted on the
// 14th is in the open bill, so the plan places it a bill later than the typed days would and does not project the
// next installment into the same bill.
func TestOutlookInstallmentOfTheOpenBillIsNotProjectedIntoItAgain(t *testing.T) {
	t.Parallel()
	d := edgeDay
	bank := StoredBill{ClosesOn: d("2026-03-13"), DueOn: d("2026-03-21"), TotalCents: 3000, Paid: true}
	rows := []Txn{edgeCharge(15, 21, "2026-02-12", 3000, "", ""), edgeCharge(15, 21, "2026-03-14", 3000, "", "")}
	plan := []Plan{{Name: "TV", Number: 2, Total: 12, AmountCents: 3000, Month: d("2026-03-01"), Posted: d("2026-03-14"), SourceID: "a", Card: true}}
	got := Outlook(rows, []Card{edgeCard(15, 21, bank)}, nil, plan, [][]MonthBill{nil, nil, nil}, nil, nil, nil, 0, d("2026-03-20"), d("2026-03-01"), 3)
	var lines []int64
	for _, m := range got {
		lines = append(lines, m.Cards[0].AmountCents)
	}
	// installments 2 (open bill, due 21 April), 3 and 4, each once
	if want := []int64{3000, 3000, 3000}; !reflect.DeepEqual(lines, want) {
		t.Errorf("card lines over three months = %v, want %v", lines, want)
	}
}

// Between the bank's closing and the typed one the open bill ends on the typed closing of the month after,
// and is due then.
func TestOutlookOpenBillAfterABankClosingBeforeTheTypedOne(t *testing.T) {
	t.Parallel()
	d := edgeDay
	bank := StoredBill{ClosesOn: d("2026-03-13"), DueOn: d("2026-03-21"), TotalCents: 3000, Paid: true}
	got := Outlook(nil, []Card{edgeCard(15, 21, bank)}, nil, nil, [][]MonthBill{nil}, nil, nil, nil, 0, d("2026-03-14"), d("2026-03-01"), 1)[0]
	day := func(s string) *time.Time { v := d(s); return &v }
	if want := (BillCycle{HeldFrom: day("2026-03-13"), HeldTo: day("2026-04-15"), ClosesOn: day("2026-04-15"), DueOn: day("2026-04-21")}); !reflect.DeepEqual(got.Cycles["a"], want) {
		t.Errorf("cycle = %s, want %s", cycleString(got.Cycles["a"]), cycleString(want))
	}
}

// Over the horizon each charge and each projected installment counts in one bill, and none is lost.
func TestOutlookCountsEveryChargeOnceAcrossTheHorizon(t *testing.T) {
	t.Parallel()
	d := edgeDay
	// card a: the closing-day case, its open bill holds 5000 and nothing else comes in the horizon
	a := StoredBill{ClosesOn: d("2026-03-08"), DueOn: d("2026-03-17"), TotalCents: 40000, Paid: true}
	rows := []Txn{edgeCharge(10, 17, "2026-02-10", 30000, "", ""), edgeCharge(10, 17, "2026-03-08", 10000, "", ""), edgeCharge(10, 17, "2026-03-12", 5000, "", "")}
	// card b: the installment case, installments 2 to 4 in the horizon
	b := StoredBill{ClosesOn: d("2026-03-13"), DueOn: d("2026-03-21"), TotalCents: 3000, Paid: true}
	bRow := func(posted string) Txn { r := edgeCharge(15, 21, posted, 3000, "", ""); r.SourceID = "b"; return r }
	rows = append(rows, bRow("2026-02-12"), bRow("2026-03-14"))
	cards := []Card{edgeCard(10, 17, a), {ID: "b", Name: "b", CloseDay: 15, DueDay: 21, BillDaysKnown: true, Bills: []StoredBill{b}}}
	plans := []Plan{{Name: "TV", Number: 2, Total: 12, AmountCents: 3000, Month: d("2026-03-01"), Posted: d("2026-03-14"), SourceID: "b", Card: true}}
	got := Outlook(rows, cards, nil, plans, [][]MonthBill{nil, nil, nil}, nil, nil, nil, 0, d("2026-03-20"), d("2026-03-01"), 3)
	sums := map[string]int64{}
	for _, m := range got {
		for _, c := range m.Cards {
			sums[c.SourceID] += c.AmountCents
		}
	}
	if want := map[string]int64{"a": 5000, "b": 9000}; !reflect.DeepEqual(sums, want) {
		t.Errorf("card lines summed over the horizon = %v, want %v", sums, want)
	}
}

func TestDecideClosingDays(t *testing.T) {
	t.Parallel()
	d := edgeDay
	bill := func(closes string, cents int64) StoredBill {
		return StoredBill{ClosesOn: d(closes), DueOn: d(closes).AddDate(0, 0, 9), TotalCents: cents}
	}
	buy := func(posted string, cents int64) Txn { return edgeCharge(10, 17, posted, cents, "", "") }
	toOther := func(posted string, cents int64, closes string) Txn {
		return edgeCharge(10, 17, posted, cents, closes, "2026-04-01")
	}
	for name, c := range map[string]struct {
		bills []StoredBill
		rows  []Txn
		want  []bool // by closing, earliest first
	}{
		"the total matches the charges before the closing day":  {[]StoredBill{bill("2026-03-08", 30000)}, []Txn{buy("2026-03-01", 30000), buy("2026-03-08", 10000)}, []bool{false}},
		"the total matches the charges through the closing day": {[]StoredBill{bill("2026-03-08", 40000)}, []Txn{buy("2026-03-01", 30000), buy("2026-03-08", 10000)}, []bool{true}},
		"it matches both: no charge on the closing day":         {[]StoredBill{bill("2026-03-08", 30000)}, []Txn{buy("2026-03-01", 30000)}, []bool{false}},
		"it matches neither": {[]StoredBill{bill("2026-03-08", 35000)}, []Txn{buy("2026-03-01", 30000), buy("2026-03-08", 10000)}, []bool{false}},
		"a refund on the closing day nets against it": {[]StoredBill{bill("2026-03-08", 38000)},
			[]Txn{buy("2026-03-01", 30000), buy("2026-03-08", 10000), {SourceID: "a", PostedOn: d("2026-03-17"), Posted: d("2026-03-08"), AmountCents: 2000, Type: "expense"}}, []bool{true}},
		"a charge naming another bill is left out of the date sums": {[]StoredBill{bill("2026-03-08", 40000)},
			[]Txn{buy("2026-03-01", 30000), buy("2026-03-08", 10000), toOther("2026-03-05", 7000, "2026-04-08")}, []bool{true}},
		"a charge naming this bill counts through the closing day whatever its date": {[]StoredBill{bill("2026-03-08", 40000)},
			[]Txn{buy("2026-03-01", 30000), toOther("2026-03-12", 10000, "2026-03-08")}, []bool{false}},
		"the next bill starts after the closing-day charges the first one holds, and bills come in any order": {
			[]StoredBill{bill("2026-03-08", 7000), bill("2026-02-08", 10000)},
			[]Txn{buy("2026-01-20", 6000), buy("2026-02-08", 4000), buy("2026-02-20", 5000), buy("2026-03-08", 2000)}, []bool{true, true}},
		"an older bill read in part does not push its closing day into the later ones": {
			[]StoredBill{bill("2026-01-08", 13000), bill("2026-02-08", 7000), bill("2026-03-08", 90000)},
			[]Txn{buy("2026-01-08", 3000), buy("2026-01-20", 2000), buy("2026-02-08", 5000), buy("2026-03-08", 90000)}, []bool{true, true, true}},
	} {
		in := append([]StoredBill(nil), c.bills...)
		got := decideClosingDays([]Card{{ID: "a", Bills: in}}, c.rows)
		if len(c.want) == 0 || len(got[0].Bills) != len(c.want) {
			t.Errorf("%s: %d bills, want %d", name, len(got[0].Bills), len(c.want))
			continue
		}
		for i, b := range got[0].Bills {
			if b.HoldsClosingDay != c.want[i] {
				t.Errorf("%s: bill %d (closes %s) HoldsClosingDay = %v, want %v", name, i, b.ClosesOn.Format(time.DateOnly), b.HoldsClosingDay, c.want[i])
			}
		}
		if !reflect.DeepEqual(in, c.bills) {
			t.Errorf("%s: the card's own bills were changed", name)
		}
	}
}

func TestPlacePlans(t *testing.T) {
	t.Parallel()
	d := edgeDay
	bank := StoredBill{ClosesOn: d("2026-03-13"), DueOn: d("2026-03-21"), TotalCents: 1}
	holding := bank
	holding.HoldsClosingDay = true
	earlier := StoredBill{ClosesOn: d("2026-02-13"), DueOn: d("2026-02-21"), TotalCents: 1}
	plan := func(posted string) Plan {
		return Plan{Number: 2, Total: 6, SourceID: "a", Card: true, Month: d("2026-01-01"), Posted: d(posted)}
	}
	for name, c := range map[string]struct {
		card Card
		plan Plan
		want string // the month the plan lands in, a first-of-month
	}{
		"posted before the bank's latest closing: that bill":                 {edgeCard(15, 21, earlier, bank), plan("2026-03-12"), "2026-03-01"},
		"posted on the closing day: the next bill":                           {edgeCard(15, 21, earlier, bank), plan("2026-03-13"), "2026-04-01"},
		"posted on the closing day the bank put in its bill: that bill":      {edgeCard(15, 21, earlier, holding), plan("2026-03-13"), "2026-03-01"},
		"posted between the bank's closing and the typed one: the next bill": {edgeCard(15, 21, earlier, bank), plan("2026-03-14"), "2026-04-01"},
		"posted in an earlier stored bill":                                   {edgeCard(15, 21, earlier, bank), plan("2026-02-20"), "2026-03-01"},
		"posted long after the latest stored bill: the typed days":           {edgeCard(15, 21, earlier, bank), plan("2026-06-10"), "2026-06-01"},
		"posted before every stored bill: the typed days":                    {edgeCard(15, 21, bank), plan("2026-01-10"), "2026-01-01"},
		"no stored bills: the typed days":                                    {edgeCard(15, 21), plan("2026-03-14"), "2026-03-01"},
		"no typed days: posted":                                              {edgeCard(0, 0), plan("2026-03-14"), "2026-03-01"},
		"no typed days, after a stored bill: posted":                         {edgeCard(0, 0, bank), plan("2026-03-27"), "2026-03-01"},
		"a plan whose bill the bank named keeps its month":                   {edgeCard(15, 21, earlier, bank), func() Plan { p := plan("2026-03-14"); p.Named = true; return p }(), "2026-01-01"},
		"a plan without a posted day keeps its month":                        {edgeCard(15, 21, bank), func() Plan { p := plan("2026-03-14"); p.Posted = time.Time{}; return p }(), "2026-01-01"},
	} {
		got := placePlans([]Plan{c.plan}, []Card{c.card})
		if got[0].Month.Format(time.DateOnly) != c.want {
			t.Errorf("%s: month = %s, want %s", name, got[0].Month.Format(time.DateOnly), c.want)
		}
	}
	other := plan("2026-03-14")
	other.SourceID = "gone"
	if got := placePlans([]Plan{other}, []Card{edgeCard(15, 21, bank)}); got[0].Month != other.Month {
		t.Errorf("a plan on a source that is no card moved to %s", got[0].Month)
	}
}
