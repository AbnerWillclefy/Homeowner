// Package insight writes the weekly insight (ADR 0041, #1159): once a week, for
// each Resident, one short reading of their past week with one recommendation.
// The Allocation job runs it after planning and explaining (dayplan.RunDue).
//
// This file is the pure part: the week, the Facts the model is shown and the
// check on the text it writes. store.go reads the Facts and keeps the text;
// job.go is the step the job calls. Everything in Facts is on ADR 0041's "Sent"
// list; a change here is reviewed against its "Never sent" list.
package insight

import (
	"unicode/utf8"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/explain"
)

// The most characters the summary and the recommendation may have in one
// language.
const (
	MaxSummary        = 280
	MaxRecommendation = 200
)

// WeekOf is the week an insight read on today reads: the 7 days Monday to
// Sunday that end on the Sunday before today. The job calls it on a Monday
// only, but it is defined for every day.
func WeekOf(today allocation.Date) (start, end allocation.Date) {
	sinceSunday := today.Weekday() // 0 on a Sunday: the Sunday before is 7 days back
	if sinceSunday == 0 {
		sinceSunday = 7
	}
	end = today - allocation.Date(sinceSunday)
	return end - 6, end
}

// Home is a Home whose local date, at the tick, is a Monday past its
// Allocation time: its Residents are due an insight for WeekOf(Date).
type Home struct {
	ID   string
	Date allocation.Date
}

// Stored is an insight the step wrote, for the push that announces it (#1177).
type Stored struct {
	ResidentID, HomeID string
	WeekStart          allocation.Date
}

// Facts is exactly what the model is given about one reader's week: no ids, no
// emails and nothing of another Home. The reader's Energy, Restrictions and Ranks are
// the reader's own; housemates appear by name with counts and Effort only.
// Whoever builds it sets every slice non-nil so each marshals as [] not null.
type Facts struct {
	Week       Week        `json:"week"`
	Reader     Reader      `json:"reader"`
	Housemates []Housemate `json:"housemates"`
	Chores     []Chore     `json:"chores"`
}

// Week is the dates read, in the Home's time zone, as YYYY-MM-DD.
type Week struct {
	Start string `json:"start"`
	End   string `json:"end"`
}

// Reader is the Resident the text is written for.
type Reader struct {
	Name *string `json:"name"`
	// Energy is the Energy each day's plan used, Monday first; Energy is null
	// for a day with no run.
	Energy []DayEnergy `json:"energy"`
	// Restrictions are the lasting ones only, by Demand name and Chore title.
	Restrictions Restrictions `json:"restrictions"`
	// Proposed counts the Tasks the plans kept for the reader (a refused Task's
	// assignment is deleted); Taken those they took from the pool.
	Proposed   int `json:"proposed"`
	Taken      int `json:"taken"`
	Done       int `json:"done"`
	EffortDone int `json:"effortDone"`
	// Ranks is the reader's own points earned and tiers (#1182); nil, so absent,
	// when they have no ranks history. A housemate never has one.
	Ranks *Ranks `json:"ranks,omitempty"`
}

// Ranks is the reader's week in points: what the days added (gains only, never
// a loss) and the tier at the end of the day before the week and at its end.
type Ranks struct {
	PointsEarned int    `json:"pointsEarned"`
	TierStart    string `json:"tierStart"`
	TierEnd      string `json:"tierEnd"`
}

// DayEnergy is the reader's Energy on one date.
type DayEnergy struct {
	Date   string `json:"date"`
	Energy *int   `json:"energy"`
}

// Restrictions are a Resident's lasting limits, as Demand names and Chore titles.
type Restrictions struct {
	Demands []string `json:"demands"`
	Chores  []string `json:"chores"`
}

// Housemate is another Resident of the Home: a name and what they got done.
type Housemate struct {
	Name       *string `json:"name"`
	Done       int     `json:"done"`
	EffortDone int     `json:"effortDone"`
}

// Chore is what happened to one Chore in the week. A two-person Task counts in
// full for each Resident named on its Completion. Refused is per Chore, never
// per Resident: a refusal is stored without the Resident.
type Chore struct {
	Title         string   `json:"title"`
	Category      string   `json:"category"`
	DoneByReader  int      `json:"doneByReader"`
	DoneByOthers  int      `json:"doneByOthers"`
	Refused       int      `json:"refused"`
	PooledReasons []string `json:"pooledReasons"`
	// OverdueDays is how many days past its window an open Task was at the end
	// of the week; 0 when none was.
	OverdueDays int `json:"overdueDays"`
}

// Worked reports whether the reader has anything in the week: a run with their
// Energy, or a Completion naming them. Without it (they joined on Sunday, or
// were away) there is nothing to write about and no call is made.
func (f Facts) Worked() bool {
	if f.Reader.Done > 0 {
		return true
	}
	for _, e := range f.Reader.Energy {
		if e.Energy != nil {
			return true
		}
	}
	return false
}

// Answer is the text the model writes for the reader, in both locales.
type Answer struct {
	Summary        explain.Texts
	Recommendation explain.Texts
}

// ValidAnswer reports whether the text is fit to store and show: both parts
// pass explain.Valid (not blank, no control characters, markup or links) and
// stay within their limits, in both locales.
func ValidAnswer(a Answer) bool {
	return explain.Valid(a.Summary) && explain.Valid(a.Recommendation) &&
		within(a.Summary, MaxSummary) && within(a.Recommendation, MaxRecommendation)
}

func within(t explain.Texts, limit int) bool {
	return utf8.RuneCountInString(t.EnUS) <= limit && utf8.RuneCountInString(t.PtBR) <= limit
}
