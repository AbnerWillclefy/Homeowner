package pantry

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/nfce/nfcetest"
)

func day(d int) *time.Time {
	t := time.Date(2026, 11, d, 0, 0, 0, 0, time.UTC)
	return &t
}

func TestStateOf(t *testing.T) {
	cases := []struct {
		name             string
		purchase, ranOut *time.Time
		want             string
	}{
		{"no run-out", nil, nil, InStock},
		{"no run-out, a purchase", day(5), nil, InStock},
		{"run-out, no purchase", nil, day(5), RanOut},
		{"run-out after the purchase", day(3), day(5), RanOut},
		{"run-out before the purchase", day(5), day(3), InStock},
		{"run-out on the day of the purchase", day(5), day(5), InStock},
	}
	for _, c := range cases {
		if got := StateOf(c.purchase, c.ranOut); got != c.want {
			t.Errorf("%s: StateOf = %s, want %s", c.name, got, c.want)
		}
	}
}

func TestLineKey(t *testing.T) {
	cases := []struct{ in, want string }{
		{"Leite  Integral 1L", "LEITE INTEGRAL 1L"},
		{"  Açúcar   Refinado ", "ACUCAR REFINADO"},
		{"LEITE 1L", "LEITE 1L"},
		{"LEITE 5L", "LEITE 5L"},
		{"pão de açaí", "PAO DE ACAI"},
		{"MARG.PRIMOR C/S", "MARG.PRIMOR C/S"},
	}
	for _, c := range cases {
		if got := LineKey(c.in); got != c.want {
			t.Errorf("LineKey(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

var today = time.Date(2026, 11, 18, 0, 0, 0, 0, time.UTC)

// draft is a valid draft of two lines totalling 1000 cents; each case edits it.
func draft(edit func(*llmalloc.ReceiptDraft)) llmalloc.ReceiptDraft {
	d := llmalloc.ReceiptDraft{StoreName: "Mercado", StoreCNPJ: "12345678000199", IssuedOn: "2026-11-18", TotalCents: 1000,
		Lines: []llmalloc.ReceiptDraftLine{
			{Description: "CAFE", QuantityMilli: 1000, Unit: "UN", UnitPriceCents: 600, TotalCents: 600},
			{Description: "ARROZ", QuantityMilli: 2000, Unit: "UN", UnitPriceCents: 200, TotalCents: 400},
		}}
	if edit != nil {
		edit(&d)
	}
	return d
}

func TestValidateDraft(t *testing.T) {
	cases := []struct {
		name string
		edit func(*llmalloc.ReceiptDraft)
		want []string
	}{
		{"valid", nil, nil},
		{"sum 5 cents under", func(d *llmalloc.ReceiptDraft) { d.TotalCents = 1005 }, nil},
		{"sum 5 cents over", func(d *llmalloc.ReceiptDraft) { d.TotalCents = 995 }, nil},
		{"sum 6 cents under", func(d *llmalloc.ReceiptDraft) { d.TotalCents = 1006 }, []string{"totalCents"}},
		{"sum 6 cents over", func(d *llmalloc.ReceiptDraft) { d.TotalCents = 994 }, []string{"totalCents"}},
		{"negative total", func(d *llmalloc.ReceiptDraft) { d.TotalCents = -1 }, []string{"totalCents"}},
		{"quantity zero", func(d *llmalloc.ReceiptDraft) { d.Lines[1].QuantityMilli = 0 }, []string{"lines.2.quantityMilli"}},
		{"quantity too large", func(d *llmalloc.ReceiptDraft) { d.Lines[0].QuantityMilli = 1 << 40 }, []string{"lines.1.quantityMilli"}},
		{"negative unit price", func(d *llmalloc.ReceiptDraft) { d.Lines[0].UnitPriceCents = -1 }, []string{"lines.1.unitPriceCents"}},
		{"zero unit price", func(d *llmalloc.ReceiptDraft) { d.Lines[0].UnitPriceCents = 0 }, nil},
		{"negative line total", func(d *llmalloc.ReceiptDraft) { d.Lines[0].TotalCents, d.TotalCents = -1, 399 }, []string{"lines.1.totalCents"}},
		{"issued today", func(d *llmalloc.ReceiptDraft) { d.IssuedOn = "2026-11-18" }, nil},
		{"issued tomorrow", func(d *llmalloc.ReceiptDraft) { d.IssuedOn = "2026-11-19" }, []string{"issuedOn"}},
		{"issued not a date", func(d *llmalloc.ReceiptDraft) { d.IssuedOn = "18/11/2026" }, []string{"issuedOn"}},
		{"no lines", func(d *llmalloc.ReceiptDraft) { d.Lines, d.TotalCents = nil, 0 }, []string{"lines"}},
		{"200 lines", func(d *llmalloc.ReceiptDraft) {
			d.Lines = slices.Repeat([]llmalloc.ReceiptDraftLine{d.Lines[0]}, 200)
			d.TotalCents = 200 * 600
		}, nil},
		{"201 lines", func(d *llmalloc.ReceiptDraft) { d.Lines = slices.Repeat([]llmalloc.ReceiptDraftLine{d.Lines[0]}, 201) }, []string{"lines"}},
		{"empty store", func(d *llmalloc.ReceiptDraft) { d.StoreName = "  " }, []string{"storeName"}},
		{"121 character store", func(d *llmalloc.ReceiptDraft) { d.StoreName = strings.Repeat("a", 121) }, []string{"storeName"}},
		{"120 character store", func(d *llmalloc.ReceiptDraft) { d.StoreName = strings.Repeat("a", 120) }, nil},
		{"empty description", func(d *llmalloc.ReceiptDraft) { d.Lines[0].Description = "" }, []string{"lines.1.description"}},
		{"121 character description", func(d *llmalloc.ReceiptDraft) { d.Lines[1].Description = strings.Repeat("a", 121) }, []string{"lines.2.description"}},
		{"long unit", func(d *llmalloc.ReceiptDraft) { d.Lines[0].Unit = "ABCDEFGHIJK" }, []string{"lines.1.unit"}},
		{"two problems", func(d *llmalloc.ReceiptDraft) { d.IssuedOn, d.TotalCents = "2027-01-01", 1 }, []string{"issuedOn", "totalCents"}},
	}
	for _, c := range cases {
		_, got := ValidateDraft(draft(c.edit), today)
		if !slices.Equal(got, c.want) {
			t.Errorf("%s: codes = %v, want %v", c.name, got, c.want)
		}
	}
}

func ptr[T any](v T) *T { return &v }

func TestBuildList(t *testing.T) {
	// bought is an item whose latest purchase has amount milli and cost total cents.
	bought := func(id string, amount, total int64) ListInput {
		return ListInput{ItemID: id, Name: id, State: RanOut, Unit: "UN", LastAmountMilli: &amount, LastTotalCents: &total}
	}
	cases := []struct {
		name      string
		in        []ListInput
		wantIDs   []string
		wantTotal int64
		check     func(t *testing.T, rows []ListRow)
	}{
		{"ran-out item is in", []ListInput{bought("a", 1000, 500)}, []string{"a"}, 500, nil},
		{"fixed in-stock item is in", []ListInput{func() ListInput { i := bought("a", 1000, 500); i.State = InStock; i.Fixed = true; return i }()}, []string{"a"}, 500, nil},
		{"in-stock non-fixed item is out", []ListInput{func() ListInput { i := bought("a", 1000, 500); i.State = InStock; return i }()}, nil, 0, nil},
		{"removed by an edit is out", []ListInput{func() ListInput { i := bought("a", 1000, 500); i.Removed = true; return i }()}, nil, 0, nil},
		{"removed fixed item is out", []ListInput{func() ListInput {
			i := bought("a", 1000, 500)
			i.State = InStock
			i.Fixed = true
			i.Removed = true
			return i
		}()}, nil, 0, nil},
		{"quantity edit wins over last bought", []ListInput{func() ListInput { i := bought("a", 1000, 500); i.EditQuantityMilli = ptr(int64(3000)); return i }()}, []string{"a"}, 1500,
			func(t *testing.T, rows []ListRow) {
				if rows[0].QuantityMilli != 3000 {
					t.Errorf("quantity = %d, want 3000", rows[0].QuantityMilli)
				}
			}},
		{"never bought: one unit, no price, UN", []ListInput{{ItemID: "a", Name: "a", State: RanOut}}, []string{"a"}, 0,
			func(t *testing.T, rows []ListRow) {
				r := rows[0]
				if r.QuantityMilli != 1000 || r.UnitPriceCents != nil || r.PriceCents != nil || r.Unit != "UN" {
					t.Errorf("row = %+v", r)
				}
			}},
		{"0,755 kg bought for 4522 shows its price per kg", []ListInput{func() ListInput { i := bought("a", 755, 4522); i.Unit = "KG"; return i }()}, []string{"a"}, 4522,
			func(t *testing.T, rows []ListRow) {
				if *rows[0].PriceCents != 4522 || *rows[0].UnitPriceCents != 5989 || rows[0].Unit != "KG" { // 5989.4
					t.Errorf("row = %+v", rows[0])
				}
			}},
		{"rounds half up", []ListInput{func() ListInput { i := bought("a", 1000, 5); i.EditQuantityMilli = ptr(int64(500)); return i }()}, []string{"a"}, 3, nil}, // 2.5 -> 3
		{"scaling the line total beats a rounded unit price", []ListInput{func() ListInput { i := bought("a", 3000, 1000); i.EditQuantityMilli = ptr(int64(9000)); return i }()}, []string{"a"}, 3000,
			func(t *testing.T, rows []ListRow) {
				// The unit price rounds to 333, and 9 x 333 = 2997: the row must price from the total instead.
				if *rows[0].PriceCents != 3000 || *rows[0].UnitPriceCents != 333 {
					t.Errorf("row = %+v", rows[0])
				}
			}},
		{"a weight item bought as 1 UN of 500 g shows 500 KG, priced from the line", []ListInput{func() ListInput { i := bought("a", 500, 1299); i.Unit = "KG"; return i }()}, []string{"a"}, 1299,
			func(t *testing.T, rows []ListRow) {
				r := rows[0]
				if r.QuantityMilli != 500 || r.Unit != "KG" || *r.PriceCents != 1299 || *r.UnitPriceCents != 2598 {
					t.Errorf("row = %+v", r)
				}
			}},
		{"a count item from a KG line shows units", []ListInput{bought("a", 4000, 2000)}, []string{"a"}, 2000,
			func(t *testing.T, rows []ListRow) {
				if rows[0].QuantityMilli != 4000 || rows[0].Unit != "UN" || *rows[0].UnitPriceCents != 500 {
					t.Errorf("row = %+v", rows[0])
				}
			}},
		{"no purchase has an amount: one unit, unpriced, in the item's unit", []ListInput{{ItemID: "a", Name: "a", State: RanOut, Unit: "KG"}}, []string{"a"}, 0,
			func(t *testing.T, rows []ListRow) {
				r := rows[0]
				if r.QuantityMilli != 1000 || r.Unit != "KG" || r.UnitPriceCents != nil || r.PriceCents != nil {
					t.Errorf("row = %+v", r)
				}
			}},
		{"an edit on an unpriced row keeps it unpriced", []ListInput{{ItemID: "a", Name: "a", State: RanOut, EditQuantityMilli: ptr(int64(3000))}}, []string{"a"}, 0,
			func(t *testing.T, rows []ListRow) {
				if rows[0].QuantityMilli != 3000 || rows[0].PriceCents != nil {
					t.Errorf("row = %+v", rows[0])
				}
			}},
		{"total skips unpriced rows", []ListInput{bought("a", 2000, 600), {ItemID: "b", Name: "b", State: RanOut}}, []string{"a", "b"}, 600, nil},
		{"empty list totals 0", nil, nil, 0, nil},
	}
	for _, c := range cases {
		rows, total := BuildList(c.in)
		var ids []string
		for _, r := range rows {
			ids = append(ids, r.ItemID)
		}
		if len(ids) != len(c.wantIDs) || total != c.wantTotal {
			t.Errorf("%s: ids = %v total = %d, want %v, %d", c.name, ids, total, c.wantIDs, c.wantTotal)
			continue
		}
		for i := range ids {
			if ids[i] != c.wantIDs[i] {
				t.Errorf("%s: ids = %v, want %v", c.name, ids, c.wantIDs)
			}
		}
		if c.check != nil && len(rows) > 0 {
			c.check(t, rows)
		}
	}
}

func TestValidateDraftCleansWhatItKeeps(t *testing.T) {
	cases := []struct {
		name string
		edit func(*llmalloc.ReceiptDraft)
		got  func(llmalloc.ReceiptDraft) string
		want string
	}{
		{"a formatted CPF in a description", func(d *llmalloc.ReceiptDraft) { d.Lines[0].Description = "CAFE 123.456.789-09 CPF" }, func(d llmalloc.ReceiptDraft) string { return d.Lines[0].Description }, "CAFE CPF"},
		{"11 digits in a description", func(d *llmalloc.ReceiptDraft) { d.Lines[0].Description = "CAFE 12345678909" }, func(d llmalloc.ReceiptDraft) string { return d.Lines[0].Description }, "CAFE"},
		{"a 13-digit barcode stays", func(d *llmalloc.ReceiptDraft) { d.Lines[0].Description = "CAFE 7891000100103" }, func(d llmalloc.ReceiptDraft) string { return d.Lines[0].Description }, "CAFE 7891000100103"},
		{"a CPF in the store name", func(d *llmalloc.ReceiptDraft) { d.StoreName = "Mercado 123.456.789-09" }, func(d llmalloc.ReceiptDraft) string { return d.StoreName }, "Mercado"},
		{"a CPF in a unit", func(d *llmalloc.ReceiptDraft) { d.Lines[0].Unit = "12345678909" }, func(d llmalloc.ReceiptDraft) string { return d.Lines[0].Unit }, ""},
		{"a control character", func(d *llmalloc.ReceiptDraft) { d.Lines[0].Description = "CA\x00FE" }, func(d llmalloc.ReceiptDraft) string { return d.Lines[0].Description }, "CAFE"},
		{"a bad CNPJ is dropped", func(d *llmalloc.ReceiptDraft) { d.StoreCNPJ = "1234" }, func(d llmalloc.ReceiptDraft) string { return d.StoreCNPJ }, ""},
		{"a formatted CNPJ keeps its digits", func(d *llmalloc.ReceiptDraft) { d.StoreCNPJ = "12.345.678/0001-99" }, func(d llmalloc.ReceiptDraft) string { return d.StoreCNPJ }, "12345678000199"},
		{"a bad access key is dropped", func(d *llmalloc.ReceiptDraft) { d.AccessKey = "123" }, func(d llmalloc.ReceiptDraft) string { return d.AccessKey }, ""},
		{"a valid access key is kept", func(d *llmalloc.ReceiptDraft) { d.AccessKey = nfcetest.Key }, func(d llmalloc.ReceiptDraft) string { return d.AccessKey }, nfcetest.Key},
	}
	for _, c := range cases {
		d, codes := ValidateDraft(draft(c.edit), today)
		if got := c.got(d); got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
		if len(codes) > 0 {
			t.Errorf("%s: codes = %v, want none", c.name, codes)
		}
	}
}

func TestKindOf(t *testing.T) {
	for unit, want := range map[string]string{"KG": Weight, " kg ": Weight, "Kg": Weight, "UN": Count, "PCT": Count, "L": Count, "G": Count, "": Count} {
		if got := KindOf(unit); got != want {
			t.Errorf("KindOf(%q) = %q, want %q", unit, got, want)
		}
	}
}

func TestAmountOf(t *testing.T) {
	cases := []struct {
		name         string
		kind         string
		qty          int64
		unit         string
		corr         *int64
		corrKind     *string
		gramsPerUnit *int64
		want         *int64
	}{
		{"correction in the item's kind wins", Weight, 2000, "KG", ptr(int64(750)), ptr(Weight), nil, ptr(int64(750))},
		{"correction beats a conversion", Count, 3000, "UN", ptr(int64(2000)), ptr(Count), ptr(int64(500)), ptr(int64(2000))},
		{"correction in the other kind falls through", Weight, 2000, "KG", ptr(int64(5000)), ptr(Count), nil, ptr(int64(2000))},
		{"weight line on a weight item", Weight, 1500, "kg", nil, nil, nil, ptr(int64(1500))},
		{"count line on a count item", Count, 3000, "UN", nil, nil, nil, ptr(int64(3000))},
		{"count line on a weight item converts", Weight, 2000, "UN", nil, nil, ptr(int64(500)), ptr(int64(1000))}, // 2 x 500 g
		{"KG line on a count item converts", Count, 2000, "KG", nil, nil, ptr(int64(500)), ptr(int64(4000))},      // 2 kg of 500 g units
		{"KG to count rounds half up", Count, 1000, "KG", nil, nil, ptr(int64(3000)), ptr(int64(333))},            // 333.33
		{"KG to count half goes up", Count, 1001, "KG", nil, nil, ptr(int64(2000)), ptr(int64(501))},              // 500.5
		{"count to weight rounds half up", Weight, 1001, "UN", nil, nil, ptr(int64(500)), ptr(int64(501))},        // 500.5
		{"mismatch with no conversion is missing", Weight, 2000, "UN", nil, nil, nil, nil},
		{"mismatch with a correction in the other kind is missing", Weight, 2000, "UN", ptr(int64(900)), ptr(Count), nil, nil},
		{"unset kind has no amount", "", 2000, "KG", ptr(int64(900)), ptr(Weight), ptr(int64(500)), nil},
		{"a conversion that rounds to nothing is missing", Count, 1, "KG", nil, nil, ptr(int64(100000)), nil},
	}
	for _, c := range cases {
		got := AmountOf(c.kind, c.qty, c.unit, c.corr, c.corrKind, c.gramsPerUnit)
		if (got == nil) != (c.want == nil) || (got != nil && *got != *c.want) {
			t.Errorf("%s: got %v, want %v", c.name, derefI64(got), derefI64(c.want))
		}
	}
}

func derefI64(p *int64) any {
	if p == nil {
		return "missing"
	}
	return *p
}

func TestDuration(t *testing.T) {
	buy := func(d int, amount int64) Bought { return Bought{On: *day(d), AmountMilli: ptr(amount)} }
	missing := func(d int) Bought { return Bought{On: *day(d)} }
	days := func(ds ...int) []time.Time {
		var out []time.Time
		for _, d := range ds {
			out = append(out, *day(d))
		}
		return out
	}
	cases := []struct {
		name       string
		purchases  []Bought // newest first, as loadFacts holds them
		runOuts    []time.Time
		wantDays   *int
		wantAmount *int64
	}{
		{"500 g twice, ran out on day 20, is 1 kg in 19 days", []Bought{buy(5, 500), buy(1, 500)}, days(20), ptr(10), ptr(int64(500))},          // 19 d x 500 / 1000 = 9.5
		{"the latest amount scales the days", []Bought{buy(5, 1000), buy(1, 500)}, days(20), ptr(13), ptr(int64(1000))},                         // 19 d x 1000 / 1500 = 12.67
		{"a purchase on the run-out day starts the next cycle", []Bought{buy(10, 1000), buy(1, 1000)}, days(10, 20), ptr(10), ptr(int64(1000))}, // (9 + 10) d x 1000 / 2000 = 9.5
		{"a cycle left out for one missing amount while another counts", []Bought{buy(12, 1000), missing(8), buy(1, 1000)}, days(10, 20), ptr(8), ptr(int64(1000))},
		{"a cycle with no purchase is dropped", []Bought{buy(12, 1000), buy(1, 1000)}, days(5, 10, 20), ptr(6), ptr(int64(1000))},
		{"no counted cycle", []Bought{missing(1)}, days(10), nil, nil},
		{"no run-out", []Bought{buy(1, 1000)}, nil, nil, nil},
		{"no purchase", nil, days(10), nil, nil},
		{"purchases after the last run-out never count", []Bought{buy(15, 1000), buy(1, 1000)}, days(10), ptr(9), ptr(int64(1000))},
		{"the latest purchase missing falls back to the next with an amount", []Bought{missing(15), buy(12, 2000), buy(1, 1000)}, days(10), ptr(18), ptr(int64(2000))},
		{"a small cycle does not swing the result", []Bought{buy(21, 1000), buy(11, 100), buy(1, 10000)}, days(10, 20, 30), ptr(2), ptr(int64(1000))},
	}
	for _, c := range cases {
		d, a := Duration(c.purchases, c.runOuts)
		if (d == nil) != (c.wantDays == nil) || (d != nil && *d != *c.wantDays) || (a == nil) != (c.wantAmount == nil) || (a != nil && *a != *c.wantAmount) {
			t.Errorf("%s: got %v %v, want %v %v", c.name, deref(d), derefI64(a), deref(c.wantDays), derefI64(c.wantAmount))
		}
	}
}

func deref(p *int) any {
	if p == nil {
		return "absent"
	}
	return *p
}
