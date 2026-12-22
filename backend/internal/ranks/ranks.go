// Package ranks is the rule that turns a User's days into points, a tier and
// the end of their protection (epic #1158). It is pure: the facts and today's
// date come in as arguments, and nothing is read from a clock or a database.
// The rule replays the days in date order, because a protected tier depends on
// the path the points took, not only on the total.
package ranks

import (
	"math"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
)

// The values below are the recommended starting set; the product manager
// confirms them on #1158.
const (
	RescueBonus    = 20   // PM to confirm: fixed bonus for a followed rescue-day Task, whatever its lateness.
	DailyLoss      = 10   // PM to confirm: points lost per judged day without a Completion, from the third in a row.
	SilverPoints   = 300  // PM to confirm: points that reach Silver.
	GoldPoints     = 1000 // PM to confirm: points that reach Gold.
	PlatinumPoints = 2500 // PM to confirm: points that reach Platinum.
	DiamondPoints  = 5000 // PM to confirm: points that reach Diamond.
	ProtectionDays = 7    // PM to confirm: days a promotion holds the tier, the promotion day included.
)

// PointsPerEffort is the points a followed Task earns per point of Effort (PM
// to confirm).
const PointsPerEffort = 10

// lossFromRun is the run of judged days without a Completion from which each
// further judged day costs DailyLoss.
const lossFromRun = 3

// Tier is a rank, ordered from lowest to highest. The zero value is Bronze.
type Tier int

const (
	Bronze Tier = iota
	Silver
	Gold
	Platinum
	Diamond
)

var tierNames = [...]string{"bronze", "silver", "gold", "platinum", "diamond"}
var tierThresholds = [...]int{0, SilverPoints, GoldPoints, PlatinumPoints, DiamondPoints}

// String is the tier's name on the wire.
func (t Tier) String() string { return tierNames[t] }

// ParseTier is the tier named name, and false for an unknown name.
func ParseTier(name string) (Tier, bool) {
	for t, n := range tierNames {
		if n == name {
			return Tier(t), true
		}
	}
	return Bronze, false
}

// Threshold is the points a tier starts at.
func (t Tier) Threshold() int { return tierThresholds[t] }

// Next is the tier above, and false at Diamond.
func (t Tier) Next() (Tier, bool) { return t + 1, t < Diamond }

// TierFor is the highest tier points reach.
func TierFor(points int) Tier {
	t := Bronze
	for n, ok := t.Next(); ok && points >= n.Threshold(); n, ok = t.Next() {
		t = n
	}
	return t
}

// Day is what is known about one User on one local date of their Home.
type Day struct {
	Date allocation.Date
	// Effort is the Effort points of the Tasks followed that day: proposed by
	// that day's Day Plan (not taken) and completed that day by the User. Each
	// counts the smaller of the Task's and the Chore's Effort.
	Effort int
	// Rescue is how many of the followed Tasks were rescue-day Tasks.
	Rescue int
	// Proposed says some Task was proposed to the User that day.
	Proposed bool
	// Completed says the User is on any Completion that day, a pool Task's too.
	Completed bool
	// Away says the day is inside one of the User's away periods.
	Away bool
}

// State is where a User stands at the end of one day.
type State struct {
	Date allocation.Date
	// Amount is what the day added to the points, before the floor at 0;
	// negative for a loss.
	Amount int
	Points int
	Tier   Tier
	// ProtectedUntil is the last day the tier holds whatever the points do.
	// Zero means no protection.
	ProtectedUntil allocation.Date
	// Run is the judged days without a Completion in a row; days not judged
	// leave it as it is.
	Run int
}

// Protected says the tier holds on State.Date whatever the points do.
func (s State) Protected() bool { return s.ProtectedUntil != 0 && s.ProtectedUntil >= s.Date }

// Replay gives one State per date from the first of days up to today, in date
// order, so a date with no facts still counts: a run lengthens and a
// protection ends with the calendar. Days after today are ignored and days
// given out of order are sorted. It is empty when there is nothing up to today.
//
// A day is judged when it is before today, not away, and had a Task proposed.
// Today is never judged, but what it earns already counts.
func Replay(days []Day, today allocation.Date) []State { return ReplayFrom(nil, days, today) }

// ReplayFrom is Replay that starts after the settled State start (nil starts
// from zero points). It gives one State per date from the day after start, even
// when no fact is later, and ignores the days up to start: they are settled.
func ReplayFrom(start *State, days []Day, today allocation.Date) []State {
	byDate := make(map[allocation.Date]Day, len(days))
	first := today + 1
	var s State
	settled := allocation.Date(math.MinInt32) // no start: nothing is settled
	if start != nil {
		s, settled = *start, start.Date
		first = settled + 1
	}
	for _, d := range days {
		if d.Date <= today && d.Date > settled {
			byDate[d.Date] = d
			first = min(first, d.Date)
		}
	}
	var out []State
	for date := first; date <= today; date++ {
		d := byDate[date]
		amount := d.Effort*PointsPerEffort + d.Rescue*RescueBonus
		switch {
		case d.Completed:
			s.Run = 0
		case date < today && !d.Away && d.Proposed:
			s.Run++
			if s.Run >= lossFromRun {
				amount -= DailyLoss
			}
		}
		next := max(0, s.Points+amount)
		s = State{Date: date, Amount: amount, Points: next, Tier: s.Tier, ProtectedUntil: s.ProtectedUntil, Run: s.Run}
		switch byPoints := TierFor(next); {
		case byPoints > s.Tier:
			s.Tier, s.ProtectedUntil = byPoints, date+ProtectionDays-1
		case byPoints < s.Tier && !s.Protected():
			s.Tier = byPoints
		}
		out = append(out, s)
	}
	return out
}

// Current is the last State of the timeline, or the zero State (Bronze, no
// points) when it is empty.
func Current(timeline []State) State {
	if len(timeline) == 0 {
		return State{}
	}
	return timeline[len(timeline)-1]
}

// WeekOf reads the week start to end (both included) off a Reading's settled
// State and timeline: the points the days added (gains only, so a loss is not
// counted), the tier at the end of the day before start and the tier at the end
// of end. A date with no State is Bronze, as before the first fact. ok is false
// when the User has no State at or before end: no ranks history in the week.
func WeekOf(settled *State, timeline []State, start, end allocation.Date) (earned int, from, to Tier, ok bool) {
	on := func(date allocation.Date) State {
		for _, s := range timeline {
			if s.Date == date {
				return s
			}
		}
		if settled != nil && settled.Date == date {
			return *settled
		}
		return State{}
	}
	for _, s := range timeline {
		if s.Date >= start && s.Date <= end && s.Amount > 0 {
			earned += s.Amount
		}
	}
	// shortcut: a date older than the settled day reads as Bronze, but a week is never 30 days old; revisit if an insight is ever written late.
	from, to = on(start-1).Tier, on(end).Tier
	ok = settled != nil && settled.Date <= end || len(timeline) > 0 && timeline[0].Date <= end
	return earned, from, to, ok
}
