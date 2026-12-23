package allocation

import (
	"slices"
	"strings"
)

const (
	// rescueAfter: a Task overdue by more than this many days leaves the daily
	// queue and waits for its rescue day.
	rescueAfter = 10
	// rescueGuard: a Task overdue by this many days or more is rescued on the
	// first eligible day, not the best one, so a best day that keeps moving as
	// Energy is learned cannot postpone it forever.
	rescueGuard = 17
	// rescueDays is how many days from today a rescue day is looked for.
	rescueDays = 7
)

// InRescueQueue reports whether the Task is overdue enough to wait for a
// rescue day instead of being in the daily queue.
func InRescueQueue(t Task, today Date) bool { return int(today-t.WindowEnd) > rescueAfter }

// RescueDay is the day a long-overdue Task is proposed alone, and the
// Residents who get it that day (two for a two-person Task). Plan and Check
// share it so they cannot disagree.
//
// The Residents are chosen among those eligible but for the weekday: the one
// who ranks first by compareCandidates, with their best Energy in the window
// as the Energy left, then Resident ID. A responsible Resident binds, as in
// Plan. The window is today and the 6 days after, on the Chore's allowed
// weekdays and where every chosen Resident has Energy. The day is the one with
// the highest Energy (for a pair, the highest smaller Energy), ties to the
// earliest; a day on which a chosen Resident is away (Resident.Away) is
// never picked; a Task overdue by 17 days or more takes the first such day. ok is
// false when no Resident has such a day.
func RescueDay(t Task, s State) (day Date, residents []string, ok bool) {
	var days []Date
	for i := range rescueDays {
		if d := s.Today + Date(i); WeekdayAllowed(t, d) {
			days = append(days, d)
		}
	}
	// pick is the best day for the Residents together, 0 ok when none.
	guard := int(s.Today-t.WindowEnd) >= rescueGuard
	pick := func(rs ...Resident) (Date, bool) {
		best, found, bestE := Date(0), false, 0
		for _, d := range days {
			e := rs[0].rescueEnergy(d)
			for _, r := range rs[1:] {
				e = min(e, r.rescueEnergy(d))
			}
			if e >= 1 && (!found || (!guard && e > bestE)) {
				best, found, bestE = d, true, e
			}
		}
		return best, found
	}

	all := uniqueResidents(s.Residents)
	slices.SortFunc(all, func(a, b Resident) int { return strings.Compare(a.ID, b.ID) })
	bestOf := map[string]int{}
	var ranked []Resident
	for _, r := range all {
		if restricted(r, t) || !responsibleAllows(r, t) {
			continue
		}
		for _, d := range days {
			bestOf[r.ID] = max(bestOf[r.ID], r.rescueEnergy(d))
		}
		if bestOf[r.ID] >= 1 {
			ranked = append(ranked, r)
		}
	}
	slices.SortStableFunc(ranked, func(a, b Resident) int {
		return compareCandidates(a, b, bestOf[a.ID], bestOf[b.ID], t)
	})

	if PeopleNeeded(t) == 1 {
		if len(ranked) == 0 {
			return 0, nil, false
		}
		d, found := pick(ranked[0])
		return d, []string{ranked[0].ID}, found
	}
	for _, a := range ranked {
		if t.Responsible != "" && a.ID != t.Responsible {
			continue
		}
		for _, b := range ranked {
			if b.ID == a.ID {
				continue
			}
			if d, found := pick(a, b); found {
				return d, []string{a.ID, b.ID}, true
			}
		}
	}
	return 0, nil, false
}
