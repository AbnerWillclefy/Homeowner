package ranks_test

import (
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/ranks"
)

// day returns a Date of March 2026 (a number past 31 rolls into April).
func day(n int) allocation.Date { return allocation.NewDate(2026, time.March, n) }

// done is a day on which the User followed Tasks worth `effort` Effort points.
func done(n, effort int) ranks.Day {
	return ranks.Day{Date: day(n), Effort: effort, Proposed: true, Completed: true}
}

// ignored is a day on which Tasks were proposed and nothing was completed.
func ignored(n int) ranks.Day { return ranks.Day{Date: day(n), Proposed: true} }

// ignoredRange is ignored(from) to ignored(to), both included.
func ignoredRange(from, to int) []ranks.Day {
	var out []ranks.Day
	for n := from; n <= to; n++ {
		out = append(out, ignored(n))
	}
	return out
}

func join(parts ...[]ranks.Day) []ranks.Day {
	var out []ranks.Day
	for _, p := range parts {
		out = append(out, p...)
	}
	return out
}

func one(d ranks.Day) []ranks.Day { return []ranks.Day{d} }

// The constants these rows rely on: 10 points per Effort, rescue bonus 20,
// loss 10 from the third day, Silver at 300 and protection for 7 days.
func TestReplay(t *testing.T) {
	t.Parallel()
	notAway := func(d ranks.Day) ranks.Day { return d }
	away := func(d ranks.Day) ranks.Day { d.Away = true; return d }
	tests := []struct {
		name      string
		days      []ranks.Day
		today     int
		points    int
		tier      ranks.Tier
		protected int // last protected day, 0 for none
	}{
		{"no history is Bronze with 0 points", nil, 10, 0, ranks.Bronze, 0},
		{"a followed Task earns Effort times ten, today's included", one(done(2, 3)), 2, 30, ranks.Bronze, 0},
		{"reaching 300 promotes and protects the day and the six after", one(done(2, 30)), 3, 300, ranks.Silver, 8},
		{"a rescue-day Task adds the fixed bonus on top of Effort", one(ranks.Day{Date: day(2), Effort: 2, Rescue: 1, Proposed: true, Completed: true}), 3, 40, ranks.Bronze, 0},
		{"a Completion of a pool Task earns nothing", one(ranks.Day{Date: day(2), Proposed: true, Completed: true}), 3, 0, ranks.Bronze, 0},
		{"days 1 and 2 without a Completion cost nothing", join(one(done(2, 3)), ignoredRange(3, 4)), 5, 30, ranks.Bronze, 0},
		{"day 3 without a Completion costs", join(one(done(2, 3)), ignoredRange(3, 5)), 6, 20, ranks.Bronze, 0},
		{"each day after the third costs again", join(one(done(2, 3)), ignoredRange(3, 6)), 7, 10, ranks.Bronze, 0},
		{"a loss under 0 is not owed later: the floor stops at 0", join(one(done(2, 1)), ignoredRange(3, 6), one(done(7, 1))), 8, 10, ranks.Bronze, 0},
		{"the points floor at 0", join(one(done(2, 1)), ignoredRange(3, 6)), 7, 0, ranks.Bronze, 0},
		{"protection holds the tier while points fall", join(one(done(2, 30)), ignoredRange(3, 7)), 8, 270, ranks.Silver, 8},
		{"the tier follows the points once protection ends", join(one(done(2, 30)), ignoredRange(3, 8)), 9, 260, ranks.Bronze, 8},
		{"losses keep taking points, and the tier with them, until Bronze", join(one(done(2, 100)), ignoredRange(3, 80)), 81, 240, ranks.Bronze, 8},
		{"a Gold Resident drops to Silver once protection ends under 1000", join(one(done(2, 100)), ignoredRange(3, 8)), 9, 960, ranks.Silver, 8},
		{"a Completion resets the run", join(one(done(2, 3)), ignoredRange(3, 4), one(ranks.Day{Date: day(5), Proposed: true, Completed: true}), ignoredRange(6, 7)), 8, 30, ranks.Bronze, 0},
		{"a day with nothing proposed is not judged", join(one(done(2, 3)), []ranks.Day{{Date: day(3)}, {Date: day(4)}, {Date: day(5)}, {Date: day(6)}}), 7, 30, ranks.Bronze, 0},
		{"a day without facts is not judged", join(one(done(2, 3)), one(done(9, 0))), 10, 30, ranks.Bronze, 0},
		{"an unjudged day in the middle neither resets nor extends the run", join(one(done(2, 3)), ignoredRange(3, 4), one(ranks.Day{Date: day(5)}), one(ignored(6))), 7, 20, ranks.Bronze, 0},
		{"away days are not judged", join(one(done(2, 3)), []ranks.Day{away(ignored(3)), away(ignored(4)), away(ignored(5)), away(ignored(6))}), 7, 30, ranks.Bronze, 0},
		{"an away day in the middle neither resets nor extends the run", join(one(done(2, 3)), ignoredRange(3, 4), one(away(ignored(5))), one(notAway(ignored(6)))), 7, 20, ranks.Bronze, 0},
		{"today is not judged", join(one(done(2, 3)), ignoredRange(3, 5)), 5, 30, ranks.Bronze, 0},
		{"days after today are ignored", join(one(done(2, 3)), one(done(9, 30))), 5, 30, ranks.Bronze, 0},
		{"days given out of order are sorted by date", []ranks.Day{done(4, 0), done(2, 3), ignored(3)}, 5, 30, ranks.Bronze, 0},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			timeline := ranks.Replay(tc.days, day(tc.today))
			got := ranks.Current(timeline)
			if got.Points != tc.points || got.Tier != tc.tier {
				t.Fatalf("points %d tier %v, want points %d tier %v", got.Points, got.Tier, tc.points, tc.tier)
			}
			if want := day(tc.protected); tc.protected != 0 && got.ProtectedUntil != want {
				t.Fatalf("protected until %v, want %v", got.ProtectedUntil.Time(), want.Time())
			}
			if tc.protected == 0 && got.Protected() {
				t.Fatalf("protected until %v, want none", got.ProtectedUntil.Time())
			}
		})
	}
}

// The timeline has one state for every date from the first fact to today,
// facts or not, and keeps the raw amount of each day.
func TestTimelineHasOneStatePerDate(t *testing.T) {
	t.Parallel()
	timeline := ranks.Replay(join(one(done(2, 1)), ignoredRange(3, 5), one(done(8, 0))), day(9))
	if len(timeline) != 8 {
		t.Fatalf("%d states, want the 8 dates from the 2nd to the 9th", len(timeline))
	}
	for i, s := range timeline {
		if s.Date != day(2+i) {
			t.Fatalf("state %d is %v, want %v", i, s.Date.Time(), day(2+i).Time())
		}
	}
	if timeline[0].Amount != 10 || timeline[3].Amount != -10 || timeline[3].Points != 0 || timeline[3].Run != 3 {
		t.Fatalf("states = %+v", timeline)
	}
	if timeline[7].Run != 0 {
		t.Fatalf("the Completion of the 8th left the run at %d", timeline[7].Run)
	}
}

func TestTiers(t *testing.T) {
	t.Parallel()
	for points, want := range map[int]ranks.Tier{0: ranks.Bronze, 299: ranks.Bronze, 300: ranks.Silver, 999: ranks.Silver, 1000: ranks.Gold,
		2499: ranks.Gold, 2500: ranks.Platinum, 4999: ranks.Platinum, 5000: ranks.Diamond, 99999: ranks.Diamond} {
		if got := ranks.TierFor(points); got != want {
			t.Errorf("TierFor(%d) = %v, want %v", points, got, want)
		}
	}
	if next, ok := ranks.Diamond.Next(); ok {
		t.Errorf("Diamond has a next tier %v", next)
	}
	if ranks.Gold.String() != "gold" {
		t.Errorf("Gold is %q on the wire", ranks.Gold)
	}
}

func TestReplayFromASettledState(t *testing.T) {
	t.Parallel()
	start := ranks.State{Date: day(10), Points: 290, Run: 2}
	// A fact on or before the settled day is ignored; the 11th is the third
	// empty day in a row and the 12th has no fact at all.
	got := ranks.ReplayFrom(&start, join(one(done(9, 5)), one(done(10, 5)), one(ignored(11))), day(13))
	if len(got) != 3 || got[0].Date != day(11) {
		t.Fatalf("states = %+v, want the 11th to the 13th", got)
	}
	if got[0].Amount != -ranks.DailyLoss || got[0].Points != 280 || got[0].Run != 3 {
		t.Fatalf("11th = %+v, want the third empty day to cost %d from 290", got[0], ranks.DailyLoss)
	}
	if empty := ranks.ReplayFrom(&start, nil, day(10)); len(empty) != 0 {
		t.Fatalf("nothing after the settled day gave %+v", empty)
	}
}

func TestWeekReadsTheTiersAtBothEndsAndTheGainsInBetween(t *testing.T) {
	settled := ranks.State{Date: day(1), Points: 290, Tier: ranks.Bronze}
	// Mon 2 to Sun 8: +30 promotes to Silver on the 3rd, a loss on the 5th is not counted.
	timeline := ranks.ReplayFrom(&settled, join(one(done(3, 3)), one(ranks.Day{Date: day(4), Effort: 1, Proposed: true, Completed: true})), day(9))
	timeline[3].Amount = -10 // the 5th: a loss
	cases := []struct {
		name       string
		settled    *ranks.State
		timeline   []ranks.State
		start, end int
		earned     int
		from, to   ranks.Tier
		ok         bool
	}{
		{"promotion in the week", &settled, timeline, 2, 8, 40, ranks.Bronze, ranks.Silver, true},
		{"losses only", &ranks.State{Date: day(1), Points: 100, Run: 3}, ranks.ReplayFrom(&ranks.State{Date: day(1), Points: 100, Run: 3}, one(ignored(2)), day(4)), 2, 8, 0, ranks.Bronze, ranks.Bronze, true},
		{"no history at all", nil, nil, 2, 8, 0, ranks.Bronze, ranks.Bronze, false},
		{"history only after the week", nil, ranks.ReplayFrom(nil, one(done(10, 1)), day(10)), 2, 8, 0, ranks.Bronze, ranks.Bronze, false},
	}
	for _, c := range cases {
		earned, from, to, ok := ranks.WeekOf(c.settled, c.timeline, day(c.start), day(c.end))
		if earned != c.earned || from != c.from || to != c.to || ok != c.ok {
			t.Errorf("%s: = %d %v %v %v, want %d %v %v %v", c.name, earned, from, to, ok, c.earned, c.from, c.to, c.ok)
		}
	}
}
