package streak_test

import (
	"testing"
	"time"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/allocation"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/streak"
)

// day returns a Date of March 2026 (the 2nd is a Monday).
func day(n int) allocation.Date { return allocation.NewDate(2026, time.March, n) }

func TestJudgeOneDay(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name string
		day  streak.Day
		want streak.Outcome
	}{
		{"a Completion grows", streak.Day{Completions: 1}, streak.Grow},
		{"several Completions grow", streak.Day{Completions: 3}, streak.Grow},
		{"no Completion pauses", streak.Day{}, streak.Pause},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			if got := streak.Judge(tc.day); got != tc.want {
				t.Fatalf("Judge(%+v) = %v, want %v", tc.day, got, tc.want)
			}
		})
	}
}

func TestCurrentStreak(t *testing.T) {
	t.Parallel()
	grow := func(n int) streak.Day { return streak.Day{Date: day(n), Completions: 1} }
	pause := func(n int) streak.Day { return streak.Day{Date: day(n)} }
	tests := []struct {
		name      string
		days      []streak.Day
		today     allocation.Date
		want      int
		wantToday bool
	}{
		{"no history is 0", nil, day(10), 0, false},
		{"grow, pause, grow counts 2", []streak.Day{grow(5), pause(6), grow(7)}, day(8), 2, false},
		{"gaps are pauses", []streak.Day{grow(2), grow(7)}, day(9), 2, false},
		{"a pause between two grown days keeps the run (a Streak never breaks)", []streak.Day{grow(3), grow(4), pause(5), grow(6)}, day(7), 3, false},
		{"a pause as the latest final day keeps the run", []streak.Day{grow(3), pause(4)}, day(5), 1, false},
		{"days given out of order are sorted", []streak.Day{grow(7), pause(5), grow(6), grow(3)}, day(8), 3, false},
		{"today with nothing adds nothing and keeps the run", []streak.Day{grow(3), pause(4)}, day(4), 1, false},
		{"today with a Completion counts", []streak.Day{grow(3), grow(4)}, day(4), 2, true},
		{"days after today are ignored", []streak.Day{grow(3), grow(9)}, day(4), 1, false},
		{"today grows on top of a run", []streak.Day{grow(2), pause(3), grow(4)}, day(4), 2, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			got, grew := streak.Current(tc.days, tc.today)
			if got != tc.want || grew != tc.wantToday {
				t.Fatalf("Current = %d, %v; want %d, %v", got, grew, tc.want, tc.wantToday)
			}
		})
	}
}

func TestWeekIsSevenDaysOldestFirstWithTodayLast(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name string
		days []streak.Day
		want []string // states for the 4th ..= 10th, today the 10th
	}{
		{"no facts at all is six pauses then open", nil,
			[]string{"paused", "paused", "paused", "paused", "paused", "paused", "open"}},
		{"grows and pauses keep their own words",
			[]streak.Day{{Date: day(4), Completions: 1}, {Date: day(7), Completions: 2}},
			[]string{"grew", "paused", "paused", "grew", "paused", "paused", "open"}},
		{"today with a Completion grew",
			[]streak.Day{{Date: day(10), Completions: 1}},
			[]string{"paused", "paused", "paused", "paused", "paused", "paused", "grew"}},
		{"a fact after today is ignored and facts before the week are not shown",
			[]streak.Day{{Date: day(11), Completions: 1}, {Date: day(3), Completions: 1}},
			[]string{"paused", "paused", "paused", "paused", "paused", "paused", "open"}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			got := streak.Week(tc.days, day(10))
			if len(got) != 7 || len(tc.want) != 7 {
				t.Fatalf("Week has %d entries, want 7", len(got))
			}
			for i, w := range got {
				if w.Date != day(4+i) || w.State != tc.want[i] {
					t.Errorf("entry %d = %v %q, want %v %q", i, w.Date, w.State, day(4+i), tc.want[i])
				}
			}
		})
	}
}
