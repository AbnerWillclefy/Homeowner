package allocation

import "testing"

func ptr(n int) *int { return &n }

// ago is the Date n days before today.
func ago(n int) Date { return today - Date(n) }

func TestTodayIsASaturday(t *testing.T) {
	if today.Weekday() != 6 {
		t.Fatalf("the tests below assume today is a Saturday, got weekday %d", today.Weekday())
	}
}

func TestLearnEnergy(t *testing.T) {
	sat := func(effort ...int) []DayEffort { // Efforts on the last 4 Saturdays, newest first
		var out []DayEffort
		for k, e := range effort {
			out = append(out, DayEffort{ago(7 * (k + 1)), e})
		}
		return out
	}
	cases := []struct {
		name     string
		baseline [7]*int
		done     []DayEffort
		joined   Date
		want     int // Energy for Saturday
	}{
		{"mean rounds up", [7]*int{6: ptr(9)}, sat(3, 4, 4, 4), 0, 4},
		{"mean is over four dates, a missing date is 0", [7]*int{6: ptr(9)}, sat(4, 0, 4, 0), 0, 2},
		{"capped at the Baseline", [7]*int{6: ptr(3)}, sat(5, 5, 5, 5), 0, 3},
		{"no Completion in 28 days gives the Baseline", [7]*int{6: ptr(4)}, nil, 0, 4},
		{"a Completion on another weekday means this one is 0", [7]*int{6: ptr(4)}, []DayEffort{{ago(1), 2}}, 0, 0},
		{"nil Baseline gives 0", [7]*int{}, sat(5, 5, 5, 5), 0, 0},
		{"0 Baseline gives 0 even with history", [7]*int{6: ptr(0)}, sat(5, 5, 5, 5), 0, 0},
		{"today is ignored", [7]*int{6: ptr(9)}, append(sat(2, 2, 2, 2), DayEffort{today, 9}), 0, 2},
		{"joined 8 days ago averages over 1 date", [7]*int{6: ptr(9)}, sat(5, 1, 1, 1), ago(8), 5},
		{"joined after every date gives the Baseline", [7]*int{6: ptr(4)}, sat(1, 1, 1, 1), ago(3), 4},
		{"a two-person Effort counts in full", [7]*int{6: ptr(9)}, []DayEffort{{ago(7), 5}, {ago(14), 5}, {ago(21), 5}, {ago(28), 5}}, 0, 5},
		{"two Completions on one date add up", [7]*int{6: ptr(9)}, []DayEffort{{ago(7), 2}, {ago(7), 2}, {ago(14), 4}, {ago(21), 4}, {ago(28), 4}}, 0, 4},
		{"older than 4 weeks is ignored", [7]*int{6: ptr(9)}, []DayEffort{{ago(35), 5}, {ago(7), 1}, {ago(14), 1}, {ago(21), 1}, {ago(28), 1}}, 0, 1},
	}
	if len(cases) == 0 {
		t.Fatal("no cases")
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := LearnEnergy(c.baseline, c.done, c.joined, today)[6]; got != c.want {
				t.Errorf("Saturday Energy = %d, want %d", got, c.want)
			}
		})
	}
}

func TestLearnEnergyOtherWeekday(t *testing.T) {
	// Monday is 5 days before today (Saturday): its last 4 dates are 5, 12, 19, 26.
	done := []DayEffort{{ago(5), 2}, {ago(12), 2}, {ago(19), 2}, {ago(26), 2}, {ago(33), 5}}
	if got := LearnEnergy([7]*int{1: ptr(9)}, done, 0, today)[1]; got != 2 {
		t.Errorf("Monday Energy = %d, want 2", got)
	}
}

func TestFloor(t *testing.T) {
	a := resident("a", 5)
	cases := []struct {
		name string
		r    Resident
		ts   []Task
		want int
	}{
		{"smallest eligible Effort", a, []Task{task("t1", 3), task("t2", 2), task("t3", 4)}, 2},
		{"restricted Task ignored", a.cannotDo("lift"), []Task{task("t1", 1, demands("lift")), task("t2", 3)}, 3},
		{"wrong weekday ignored", a, []Task{task("t1", 1, onlyOn(1)), task("t2", 3)}, 3},
		{"rescue-queue Task ignored", a, []Task{task("t1", 1, overdueBy(11)), task("t2", 3)}, 3},
		{"a Task overdue by 10 days counts", a, []Task{task("t1", 1, overdueBy(10)), task("t2", 3)}, 1},
		{"other's responsibility ignored", a, []Task{task("t1", 1, responsible("b")), task("t2", 3)}, 3},
		{"none eligible gives 0", a, []Task{task("t1", 1, onlyOn(1))}, 0},
		{"no Tasks gives 0", a, nil, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := Floor(c.r, state(rs(c.r), c.ts...)); got != c.want {
				t.Errorf("Floor = %d, want %d", got, c.want)
			}
		})
	}
}
