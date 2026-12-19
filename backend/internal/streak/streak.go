// Package streak is the rule that turns a Resident's history into their
// Streak (ADR 0003, amended by ADR 0014). It is pure: the facts and today's
// date come in as arguments, and nothing is read from a clock or a database.
//
// A day grows the Streak when the Resident did at least one Completion; every
// other day pauses it. Nothing breaks it: the Streak only grows or pauses.
//
// Today is never judged a pause: it adds one once it grows and nothing before.
package streak

import (
	"slices"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
)

// Day is what is known about one Resident on one local date of their Home.
type Day struct {
	Date allocation.Date
	// Completions is how many Completions the Resident is on that day.
	Completions int
}

// Outcome is what a day does to the Streak. The zero value is Pause.
type Outcome int

const (
	Pause Outcome = iota
	Grow
)

func (o Outcome) String() string {
	if o == Grow {
		return "grow"
	}
	return "pause"
}

// Judge says what one day does to the Streak.
func Judge(d Day) Outcome {
	if d.Completions >= 1 {
		return Grow
	}
	return Pause
}

// Current is the Resident's Streak on today, from the days that have facts (in
// any order; the days without are pauses). It walks the final days back from
// yesterday: a grow adds one and a pause carries on. Today adds one
// only when it already grows (todayGrew); until then it adds nothing. Days after today are ignored.
func Current(days []Day, today allocation.Date) (current int, todayGrew bool) {
	final := make([]Day, 0, len(days))
	for _, d := range days {
		switch {
		case d.Date < today:
			final = append(final, d)
		case d.Date == today:
			todayGrew = Judge(d) == Grow
		}
	}
	slices.SortFunc(final, func(a, b Day) int { return int(b.Date) - int(a.Date) })
	for _, d := range final {
		if Judge(d) == Grow {
			current++
		}
	}
	if todayGrew {
		current++
	}
	return current, todayGrew
}

// States of a WeekDay, as the API words them.
const (
	WeekGrew   = "grew"
	WeekPaused = "paused"
	WeekOpen   = "open"
)

// WeekDay is one day of the last seven and what it did to the Streak.
type WeekDay struct {
	Date  allocation.Date
	State string
}

// Week is the seven days ending on today, oldest first. A past day is judged
// like Current judges it, and one with no facts is a pause. Today is grew once
// it grows and open until then: it is never judged a pause. Days
// after today are ignored.
func Week(days []Day, today allocation.Date) []WeekDay {
	byDate := make(map[allocation.Date]Day, len(days))
	for _, d := range days {
		byDate[d.Date] = d
	}
	week := make([]WeekDay, 0, 7)
	for date := today - 6; date <= today; date++ {
		state := WeekPaused
		switch {
		case Judge(byDate[date]) == Grow:
			state = WeekGrew
		case date == today:
			state = WeekOpen
		}
		week = append(week, WeekDay{Date: date, State: state})
	}
	return week
}
