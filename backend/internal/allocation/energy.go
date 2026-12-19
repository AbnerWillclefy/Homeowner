package allocation

// weeksLearned is how many same weekdays LearnEnergy averages.
const weeksLearned = 4

// LearnEnergy is a Resident's Energy for each weekday from what they did. For
// a weekday it takes the Effort completed on its last 4 dates before today
// (today excluded), skips dates before joined, counts a date with no Completion
// as 0, rounds the mean up and caps it at the Baseline. A weekday with no
// Baseline (nil) or a 0 Baseline gets 0 (a rest day stays one). With no
// Completion in the whole 28 days, or no date left after joined, the weekday
// gets its Baseline. The caller raises today's slot to Floor.
func LearnEnergy(baseline [7]*int, done []DayEffort, joined, today Date) [7]int {
	byDate := map[Date]int{}
	any := false
	for _, d := range done {
		byDate[d.Date] += d.Effort
		any = any || (d.Date < today && d.Date >= today-7*weeksLearned)
	}
	var out [7]int
	for w := range out {
		base := 0
		if baseline[w] != nil {
			base = max(*baseline[w], 0)
		}
		back := (today.Weekday() - w + 7) % 7
		if back == 0 {
			back = 7
		}
		var sum, n int
		for k := range weeksLearned {
			if d := today - Date(back) - Date(7*k); d >= joined {
				sum += byDate[d]
				n++
			}
		}
		if !any || n == 0 {
			out[w] = base
			continue
		}
		out[w] = min((sum+n-1)/n, base)
	}
	return out
}

// Floor is the smallest Effort among the daily-queue Tasks the Resident is
// eligible for today, 0 when there is none. Tasks waiting for a rescue are not
// in the daily queue. The caller sets today's Energy to
// max(learned, min(Floor, Baseline)) so a Resident with Energy is never left
// with a day too small for any Task.
func Floor(r Resident, s State) int {
	floor := 0
	for _, t := range uniqueTasks(s.Tasks) {
		if t.Effort >= 1 && !inRescueQueue(t, s.Today) && Eligible(r, t, s.Today) && (floor == 0 || t.Effort < floor) {
			floor = t.Effort
		}
	}
	return floor
}
