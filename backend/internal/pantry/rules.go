// Package pantry is the User's private Pantry: generic items at home and
// whether each ran out. State is derived from events, never stored.
package pantry

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/llmalloc"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/nfce"
)

// The two states an item can be in. There is no "running low".
const (
	InStock = "in_stock"
	RanOut  = "ran_out"
)

// StateOf is RanOut only when there is a run-out strictly after the latest
// purchase (or no purchase). A run-out on the purchase day is InStock: the
// User usually marks it, then shops.
func StateOf(latestPurchase, latestRunOut *time.Time) string {
	if latestRunOut != nil && (latestPurchase == nil || latestRunOut.After(*latestPurchase)) {
		return RanOut
	}
	return InStock
}

var accents = strings.NewReplacer(
	"Á", "A", "À", "A", "Â", "A", "Ã", "A", "Ä", "A", "É", "E", "È", "E", "Ê", "E", "Ë", "E",
	"Í", "I", "Ì", "I", "Î", "I", "Ï", "I", "Ó", "O", "Ò", "O", "Ô", "O", "Õ", "O", "Ö", "O",
	"Ú", "U", "Ù", "U", "Û", "U", "Ü", "U", "Ç", "C", "Ñ", "N")

// LineKey is the stable form of a receipt line's description: uppercase,
// accents removed, runs of spaces collapsed, digits kept (unlike
// finance.MerchantKey, which drops them: "LEITE 1L" and "LEITE 5L" are
// different products). Matches are saved under it.
// shortcut: the same product described differently at two stores is two keys,
// and the store's product code is not part of the key; upgrade when Users
// report asking twice.
func LineKey(description string) string {
	return strings.Join(strings.Fields(accents.Replace(strings.ToUpper(description))), " ")
}

// Limits of a receipt draft. maxCents and maxMilli keep every sum far from
// overflowing, whatever the model wrote.
const (
	maxDraftLines   = 200
	maxDraftText    = 120
	maxDraftUnit    = 10
	maxCents        = 10_000_000_000
	maxMilli        = 1_000_000_000
	sumToleranceCts = 5
)

// cpfRe finds a digit run, or a CPF written with its dots and dash.
var cpfRe = regexp.MustCompile(`\d{3}\.\d{3}\.\d{3}-\d{2}|\d+`)

// cleanText removes control characters and CPF-shaped runs (ddd.ddd.ddd-dd, or
// exactly 11 digits), which the model may copy from the consumer's line of the
// receipt, then trims. A longer digit run, such as a barcode, stays.
// shortcut: an 11-digit product code is dropped too; upgrade if Users report it.
func cleanText(s string) string {
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, s)
	s = cpfRe.ReplaceAllStringFunc(s, func(m string) string {
		if strings.ContainsRune(m, '.') || len(m) == 11 {
			return ""
		}
		return m
	})
	return strings.Join(strings.Fields(s), " ")
}

// digitsOf keeps the digits of s.
func digitsOf(s string) string {
	return strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, s)
}

// ValidateDraft checks a draft read from a photo and returns it cleaned with
// the codes of the fields that fail. today is the date in São Paulo. A CNPJ
// that is not 14 digits and an access key that is not a valid NFC-e key are
// dropped, not failed: they are optional. The codes are storeName, issuedOn,
// totalCents (negative, or not the sum of the lines within 5 cents), lines
// (none, or over 200) and lines.N.description, .quantityMilli, .unit,
// .unitPriceCents and .totalCents for line N counted from 1.
func ValidateDraft(d llmalloc.ReceiptDraft, today time.Time) (llmalloc.ReceiptDraft, []string) {
	var bad []string
	d.StoreName = cleanText(d.StoreName)
	if n := utf8.RuneCountInString(d.StoreName); n < 1 || n > maxDraftText {
		bad = append(bad, "storeName")
	}
	if cnpj := digitsOf(d.StoreCNPJ); len(cnpj) == 14 {
		d.StoreCNPJ = cnpj
	} else {
		d.StoreCNPJ = ""
	}
	if key, err := nfce.ParseCode(d.AccessKey); err == nil {
		d.AccessKey = key
	} else {
		d.AccessKey = ""
	}
	if issued, err := time.Parse(time.DateOnly, d.IssuedOn); err != nil || issued.After(today) {
		bad = append(bad, "issuedOn")
	}
	if len(d.Lines) < 1 || len(d.Lines) > maxDraftLines {
		return d, append(bad, "lines")
	}
	var sum int64
	lines := make([]llmalloc.ReceiptDraftLine, len(d.Lines))
	for i, l := range d.Lines {
		l.Description, l.Unit = cleanText(l.Description), cleanText(l.Unit)
		code := func(field string, ok bool) {
			if !ok {
				bad = append(bad, fmt.Sprintf("lines.%d.%s", i+1, field))
			}
		}
		n := utf8.RuneCountInString(l.Description)
		code("description", n >= 1 && n <= maxDraftText)
		code("quantityMilli", l.QuantityMilli > 0 && l.QuantityMilli <= maxMilli)
		code("unit", utf8.RuneCountInString(l.Unit) <= maxDraftUnit)
		code("unitPriceCents", l.UnitPriceCents >= 0 && l.UnitPriceCents <= maxCents)
		code("totalCents", l.TotalCents >= 0 && l.TotalCents <= maxCents)
		if l.TotalCents >= 0 && l.TotalCents <= maxCents {
			sum += l.TotalCents
		}
		lines[i] = l
	}
	d.Lines = lines
	if d.TotalCents < 0 || d.TotalCents > maxCents || sum-d.TotalCents > sumToleranceCts || d.TotalCents-sum > sumToleranceCts {
		bad = append(bad, "totalCents")
	}
	return d, bad
}

// ListInput is one item as the list builder reads it: the amount and cost of
// its latest purchase that has an amount (nil when none does) and the User's
// edit of the list, if any.
type ListInput struct {
	ItemID, Name   string
	PreferredBrand *string
	Fixed          bool
	State          string
	Unit           string // the item's list unit: "KG" for weight, "UN" for count and for no kind
	// LastAmountMilli is that purchase's amount in the item's kind (grams, or
	// thousandths of a unit), and LastTotalCents what its line cost.
	LastAmountMilli, LastTotalCents *int64
	EditQuantityMilli               *int64
	Removed                         bool
}

const oneUnitMilli = 1000

// BuildList keeps the items that ran out or are fixed, unless an edit removed
// them. Quantity is the edit's, else the latest amount, else one unit, in the
// item's list unit. A row is priced only from a purchase with an amount: its
// line total scaled to the quantity, and per kg or unit, each rounded half up
// once. The total sums the rows' prices.
func BuildList(in []ListInput) (rows []ListRow, totalCents int64) {
	rows = []ListRow{}
	for _, it := range in {
		if it.Removed || (it.State != RanOut && !it.Fixed) {
			continue
		}
		r := ListRow{ItemID: it.ItemID, Name: it.Name, PreferredBrand: it.PreferredBrand, Fixed: it.Fixed, QuantityMilli: oneUnitMilli, Unit: "UN"}
		if it.Unit != "" {
			r.Unit = it.Unit
		}
		switch {
		case it.EditQuantityMilli != nil:
			r.QuantityMilli = *it.EditQuantityMilli
		case it.LastAmountMilli != nil:
			r.QuantityMilli = *it.LastAmountMilli
		}
		if amount, total := it.LastAmountMilli, it.LastTotalCents; amount != nil && total != nil && *amount > 0 {
			r.UnitPriceCents = new((*total*1000 + *amount/2) / *amount)
			r.PriceCents = new((*total*r.QuantityMilli + *amount/2) / *amount)
			totalCents += *r.PriceCents
		}
		rows = append(rows, r)
	}
	return rows, totalCents
}

// The unit kinds of an item: how its amounts are counted.
const (
	Weight = "weight" // in grams
	Count  = "count"  // in thousandths of a unit
)

// KindOf is the kind a receipt unit reads as: Weight for KG (any case, spaces
// around), else Count. A photo draft can say "kg".
// shortcut: L, ML, G, PCT and CX read as count; upgrade when Users buy by volume.
func KindOf(unit string) string {
	if strings.EqualFold(strings.TrimSpace(unit), "KG") {
		return Weight
	}
	return Count
}

// AmountOf is the amount of one purchase in the item's kind (grams for Weight,
// thousandths of a unit for Count), or nil when missing: the first that applies
// of the User's correction (when made in this kind), the line's quantity (when
// its unit reads as this kind), the quantity converted by the product's weight
// per unit in grams, else missing. An item with no kind has no amounts.
// Conversions use integers and round half up.
func AmountOf(kind string, quantityMilli int64, unit string, correctionMilli *int64, correctionKind *string, gramsPerUnit *int64) *int64 {
	if kind != Weight && kind != Count {
		return nil
	}
	var amount int64
	switch {
	case correctionMilli != nil && correctionKind != nil && *correctionKind == kind:
		amount = *correctionMilli
	case KindOf(unit) == kind:
		amount = quantityMilli
	case gramsPerUnit == nil:
		return nil
	case kind == Weight: // a count line: units x grams
		amount = (quantityMilli**gramsPerUnit + 500) / 1000
	default: // a KG line: grams / grams per unit
		amount = (quantityMilli*1000 + *gramsPerUnit/2) / *gramsPerUnit
	}
	if amount <= 0 {
		return nil
	}
	return &amount
}

// Bought is one purchase of an item: its date and its amount, nil when missing.
type Bought struct {
	On          time.Time
	AmountMilli *int64
}

// Duration is how many days the amount of the latest purchase that has one
// lasts, and that amount. A cycle runs from the first purchase after the
// previous run-out to the next run-out and holds every purchase in between,
// so a purchase on a run-out's day starts the next cycle. A cycle with no
// purchase, or with any purchase missing its amount, is left out, and the
// purchases after the last run-out never count. The result is the counted
// cycles' total days over their total amount, times the latest amount, rounded
// half up; nil and nil when no cycle counts. purchases run newest first.
func Duration(purchases []Bought, runOuts []time.Time) (days *int, amountMilli *int64) {
	var latest *int64
	for _, p := range purchases {
		if p.AmountMilli != nil {
			latest = p.AmountMilli
			break
		}
	}
	ros := slices.SortedFunc(slices.Values(runOuts), func(a, b time.Time) int { return a.Compare(b) })
	var totalDays, total int64
	for k, ro := range ros {
		var first *time.Time
		var sum int64
		whole := true
		for _, p := range purchases {
			if p.On.Before(ro) && (k == 0 || !p.On.Before(ros[k-1])) {
				if first == nil || p.On.Before(*first) {
					first = &p.On
				}
				if p.AmountMilli == nil {
					whole = false
				} else {
					sum += *p.AmountMilli
				}
			}
		}
		if first != nil && whole {
			totalDays += int64(ro.Sub(*first).Hours() / 24)
			total += sum
		}
	}
	if total == 0 || latest == nil {
		return nil, nil
	}
	return new(int((2*totalDays**latest + total) / (2 * total))), latest
}
