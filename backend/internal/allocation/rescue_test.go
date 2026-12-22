package allocation

import (
	"slices"
	"testing"
)

func TestPlanOrder(t *testing.T) {
	one := rs(resident("a", 2)) // room for exactly one Effort-2 Task
	withDone := func(s State, m map[Category]int) State { s.CategoryDone = m; return s }
	runPlanCases(t, []planCase{
		{"Essential overdue beats normal on-time",
			state(one, task("norm", 2), task("ess", 2, importance(Essential), overdueBy(3))),
			[]Assignment{give("ess", "a", ReasonDeadlineToday)}, []PoolEntry{pool("norm", ReasonNoEnergyLeft)}},
		{"on-time beats overdue with the same Importance",
			state(one, task("a-late", 2, overdueBy(3)), task("b-ontime", 2)),
			[]Assignment{give("b-ontime", "a", ReasonFitsEnergy)}, []PoolEntry{pool("a-late", ReasonNoEnergyLeft)}},
		{"Essential beats on-time even when overdue",
			state(one, task("late", 2, importance(Essential), overdueBy(3)), task("nice", 2, importance(NiceToHave))),
			[]Assignment{give("late", "a", ReasonDeadlineToday)}, []PoolEntry{pool("nice", ReasonNoEnergyLeft)}},
		{"the Category the Home did most comes first",
			withDone(state(one, task("a-dust", 2, category("dust")), task("b-dish", 2, category("dish"))),
				map[Category]int{"dish": 5, "dust": 1}),
			[]Assignment{give("b-dish", "a", ReasonFitsEnergy)}, []PoolEntry{pool("a-dust", ReasonNoEnergyLeft)}},
		{"a Category the Home did not do counts 0",
			withDone(state(one, task("a-none", 2, category("none")), task("b-dish", 2, category("dish"))),
				map[Category]int{"dish": 1}),
			[]Assignment{give("b-dish", "a", ReasonFitsEnergy)}, []PoolEntry{pool("a-none", ReasonNoEnergyLeft)}},
		{"Category beats deadline today",
			withDone(state(one, task("a-due", 2, category("dust"), deadlineIn(0)), task("b-dish", 2, category("dish"))),
				map[Category]int{"dish": 1}),
			[]Assignment{give("b-dish", "a", ReasonFitsEnergy)}, []PoolEntry{pool("a-due", ReasonNoEnergyLeft)}},
		{"Importance still breaks a Category tie",
			state(one, task("a-nice", 2, importance(NiceToHave)), task("b-norm", 2)),
			[]Assignment{give("b-norm", "a", ReasonFitsEnergy)}, []PoolEntry{pool("a-nice", ReasonNoEnergyLeft)}},
		{"Task ID breaks the last tie",
			state(one, task("b", 2), task("a", 2)),
			[]Assignment{give("a", "a", ReasonFitsEnergy)}, []PoolEntry{pool("b", ReasonNoEnergyLeft)}},
	})
}

func TestPlanRescue(t *testing.T) {
	runPlanCases(t, []planCase{
		{"best day is today: alone, with Energy left for more",
			state(rs(resident("a", 0).onDays(map[int]int{6: 5, 0: 2})), task("big", 5, overdueBy(11)), task("small", 1)),
			[]Assignment{give("big", "a", ReasonRescueDay)}, []PoolEntry{pool("small", ReasonNoEnergyLeft)}},
		{"Effort above Energy is still given on the rescue day",
			state(rs(resident("a", 0).onDays(map[int]int{6: 2})), task("big", 5, overdueBy(11))),
			[]Assignment{give("big", "a", ReasonRescueDay)}, nil},
		{"best day is later: awaits, and the day carries on",
			state(rs(resident("a", 0).onDays(map[int]int{6: 2, 1: 5})), task("big", 5, overdueBy(11)), task("small", 2)),
			[]Assignment{give("small", "a", ReasonFitsEnergy)}, []PoolEntry{pool("big", ReasonAwaitingRescue)}},
		{"ten days overdue stays in the daily queue",
			state(rs(resident("a", 3).onDays(map[int]int{6: 3, 1: 5})), task("t", 3, overdueBy(10))),
			[]Assignment{give("t", "a", ReasonDeadlineToday)}, nil},
		{"eleven days overdue leaves it",
			state(rs(resident("a", 3).onDays(map[int]int{6: 3, 1: 5})), task("t", 3, overdueBy(11))),
			nil, []PoolEntry{pool("t", ReasonAwaitingRescue)}},
		{"tie goes to today when today is the earliest",
			state(rs(resident("a", 0).onDays(map[int]int{6: 3, 2: 3})), task("t", 3, overdueBy(11))),
			[]Assignment{give("t", "a", ReasonRescueDay)}, nil},
		{"an allowed weekday only: today is not allowed",
			state(rs(resident("a", 5)), task("t", 3, overdueBy(11), onlyOn(1))),
			nil, []PoolEntry{pool("t", ReasonAwaitingRescue)}},
		{"a pair is rescued together on a shared day",
			state(rs(resident("a", 0).onDays(map[int]int{6: 3}), resident("b", 0).onDays(map[int]int{6: 2})),
				task("t", 4, overdueBy(11), people(2))),
			[]Assignment{give("t", "a", ReasonRescueDay), give("t", "b", ReasonRescueDay)}, nil},
		{"the responsible Resident gets it though another has more Energy",
			state(rs(resident("a", 5), resident("b", 0).onDays(map[int]int{6: 1})), task("t", 4, overdueBy(11), responsible("b"))),
			[]Assignment{give("t", "b", ReasonRescueDay)}, nil},
		{"two rescue Tasks for one Resident: the first in order is placed",
			state(rs(resident("a", 0).onDays(map[int]int{6: 3})), task("t1", 3, overdueBy(11)), task("t2", 3, overdueBy(11))),
			[]Assignment{give("t1", "a", ReasonRescueDay)}, []PoolEntry{pool("t2", ReasonAwaitingRescue)}},
		{"nobody has Energy in the week: the daily reason stays",
			state(rs(resident("a", 0)), task("t", 3, overdueBy(11))),
			nil, []PoolEntry{pool("t", ReasonNoEnergyLeft)}},
		{"restricted for all: the daily reason stays",
			state(rs(resident("a", 5).cannotDoChore(choreOf("t"))), task("t", 3, overdueBy(11))),
			nil, []PoolEntry{pool("t", ReasonRestrictedForAll)}},
		{"the better later day is away: the rescue is today",
			state(rs(resident("a", 0).onDays(map[int]int{6: 4, 1: 5}).awayOn(2)), task("t", 5, overdueBy(11)), task("small", 2)),
			[]Assignment{give("t", "a", ReasonRescueDay)}, []PoolEntry{pool("small", ReasonNoEnergyLeft)}},
		{"responsible Resident without Energy: the daily reason stays",
			state(rs(resident("a", 5), resident("b", 0)), task("t", 3, overdueBy(11), responsible("b"))),
			nil, []PoolEntry{pool("t", ReasonWaitingForResponsible)}},
	})
}

func TestRescueDay(t *testing.T) {
	day := func(n int) Date { return today + Date(n) } // 0 = Saturday, 2 = Monday
	cases := []struct {
		name     string
		s        State
		t        Task
		wantDay  Date
		wantWho  []string
		wantOkay bool
	}{
		{"highest Energy wins", state(rs(resident("a", 0).onDays(map[int]int{6: 2, 1: 5, 3: 4}))), task("t", 3, overdueBy(11)), day(2), []string{"a"}, true},
		{"a tie goes to the earliest", state(rs(resident("a", 0).onDays(map[int]int{1: 4, 3: 4}))), task("t", 3, overdueBy(11)), day(2), []string{"a"}, true},
		{"a disallowed weekday is skipped", state(rs(resident("a", 0).onDays(map[int]int{1: 5, 3: 4}))), task("t", 3, overdueBy(11), onlyOn(3)), day(4), []string{"a"}, true},
		{"the window is 7 days: day 8 is out", state(rs(resident("a", 0).onDays(map[int]int{6: 1}))), task("t", 3, overdueBy(11), onlyOn(2)), 0, nil, false},
		{"a pair uses the max of the min", state(rs(
			resident("a", 0).onDays(map[int]int{6: 5, 1: 3}), resident("b", 0).onDays(map[int]int{6: 1, 1: 3}))),
			task("t", 3, overdueBy(11), people(2)), day(2), []string{"a", "b"}, true},
		{"a pair needs a day both have Energy", state(rs(
			resident("a", 0).onDays(map[int]int{1: 5}), resident("b", 0).onDays(map[int]int{2: 5}))),
			task("t", 3, overdueBy(11), people(2)), 0, nil, false},
		{"a pair keeps its responsible Resident", state(rs(
			resident("a", 4), resident("b", 4), resident("c", 0).onDays(map[int]int{6: 1}))),
			task("t", 3, overdueBy(11), people(2), responsible("c")), day(0), []string{"c", "a"}, true},
		{"16 days: the best day", state(rs(resident("a", 0).onDays(map[int]int{6: 1, 1: 5}))), task("t", 3, overdueBy(16)), day(2), []string{"a"}, true},
		{"17 days: the first eligible day", state(rs(resident("a", 0).onDays(map[int]int{6: 1, 1: 5}))), task("t", 3, overdueBy(17)), day(0), []string{"a"}, true},
		{"17 days skips a day without Energy", state(rs(resident("a", 0).onDays(map[int]int{0: 1, 1: 5}))), task("t", 3, overdueBy(17)), day(1), []string{"a"}, true},
		{"the Resident who ranks first: a Like beats Energy", state(rs(
			resident("a", 2), resident("b", 5).likes("t"))), task("t", 3, overdueBy(11)), day(0), []string{"b"}, true},
		{"no one eligible", state(rs(resident("a", 5).cannotDoChore(choreOf("t")))), task("t", 3, overdueBy(11)), 0, nil, false},
		{"the best day is away: the next best day", state(rs(resident("a", 0).onDays(map[int]int{6: 2, 1: 5, 3: 4}).awayOn(2))), task("t", 3, overdueBy(11)), day(4), []string{"a"}, true},
		{"every day of the 7 is away: no rescue day", state(rs(resident("a", 5).awayOn(0, 1, 2, 3, 4, 5, 6))), task("t", 3, overdueBy(11)), 0, nil, false},
		{"17 days: the first day is away", state(rs(resident("a", 3).awayOn(0))), task("t", 3, overdueBy(17)), day(1), []string{"a"}, true},
		{"a pair skips a day either partner is away", state(rs(
			resident("a", 0).onDays(map[int]int{6: 5, 1: 3}), resident("b", 0).onDays(map[int]int{6: 5, 1: 3}).awayOn(0))),
			task("t", 3, overdueBy(11), people(2)), day(2), []string{"a", "b"}, true},
	}
	if len(cases) == 0 {
		t.Fatal("no cases")
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			day, who, ok := RescueDay(c.t, c.s)
			if ok != c.wantOkay || (ok && (day != c.wantDay || !slices.Equal(who, c.wantWho))) {
				t.Errorf("RescueDay = %v %v %v, want %v %v %v", day, who, ok, c.wantDay, c.wantWho, c.wantOkay)
			}
		})
	}
}

func TestCheckRescueException(t *testing.T) {
	r := resident("a", 0).onDays(map[int]int{6: 2, 1: 5})
	rToday := resident("a", 0).onDays(map[int]int{6: 5, 1: 3})
	over := []key{{OverEnergy, "", "a", ""}}
	cases := []struct {
		name  string
		state State
		plan  DayPlan
		want  []key
	}{
		{"a single rescue Task above Energy on its rescue day",
			state(rs(rToday.onDays(map[int]int{6: 2, 0: 1})), task("t", 5, overdueBy(11))),
			plan(give("t", "a", ReasonRescueDay)), nil},
		{"the same Task on another day",
			state(rs(r), task("t", 5, overdueBy(11))), plan(give("t", "a", ReasonRescueDay)), over},
		{"a rescue Task plus a second Task",
			state(rs(rToday.onDays(map[int]int{6: 2})), task("t", 5, overdueBy(11)), task("u", 1)),
			plan(give("t", "a", ReasonRescueDay), give("u", "a", ReasonFitsEnergy)), over},
		{"a single Task above Energy that is not in rescue",
			state(rs(resident("a", 2)), task("t", 5, overdueBy(10))), plan(give("t", "a", ReasonFitsEnergy)), over},
		{"a rescue Task given to someone who is not its rescue Resident",
			state(rs(resident("a", 0).onDays(map[int]int{6: 1}), resident("b", 0).onDays(map[int]int{6: 4})), task("t", 5, overdueBy(11))),
			plan(give("t", "a", ReasonRescueDay)), over},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := keys(Check(c.plan, c.state)); !slices.Equal(got, c.want) && !(len(got) == 0 && len(c.want) == 0) {
				t.Errorf("Check = %+v, want %+v", got, c.want)
			}
		})
	}
}
