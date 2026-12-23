import type { Chore } from "../../src/domains/chores/api/api";
import type { DayPlan, PlanTask } from "../../src/domains/dayplan/api/api";
import type { Insight, InsightEntry } from "../../src/domains/insight/api/api";
import type { Rank, RankingRow } from "../../src/domains/ranks/api/api";
import type { FakeState } from "../mocks/api";
import { signedInResident, withExplanation } from "../mocks/sampleHome";
import type { Data } from "./screens";

// The sample household of the artboards (Main wins where two disagree): Chore and Resident names, the Energy.
// It starts from signedInResident() and does not edit sampleHome.ts, whose values the e2e specs assert on.

// [id, name, category, effort, interval in days, demands, responsible Resident]: Chores.dc.html's 14 Chores in its 10 Categories.
// Efforts: Muito leve 1, Leve 2, Médio 3, Pesado 4.
const CHORES: [string, string, string, number, number, string[]?, string?][] = [
  ["louca", "Lavar a louça", "kitchen", 2, 1],
  ["fogao", "Limpar o fogão", "kitchen", 3, 3],
  ["pia", "Limpar a pia do banheiro", "bathroom", 2, 7, [], "resident-1"],
  ["box", "Limpar o box", "bathroom", 4, 7, ["strong_chemicals"]],
  ["cama", "Trocar a roupa de cama", "bedroom", 3, 7],
  ["po", "Tirar o pó da sala", "living_room", 2, 7],
  ["lavar", "Lavar a roupa", "laundry", 3, 3],
  ["roupa", "Dobrar a roupa", "laundry", 2, 3],
  ["aspirar", "Aspirar a sala", "floors", 3, 3, [], "resident-2"],
  ["pano", "Passar pano no chão", "floors", 4, 7, ["bending"]],
  ["lixo", "Tirar o lixo", "trash", 1, 2],
  ["plantas", "Regar as plantas", "outdoor", 2, 2],
  ["areia", "Limpar a caixa de areia", "pets", 2, 2],
  ["papel", "Repor o papel higiênico", "other", 1, 7],
];

const chore = ([id, name, category, effort, intervalDays, demands = [], responsibleResidentId]: (typeof CHORES)[number]): Chore => ({
  id, name, category, demands, baseEffort: effort, importance: "normal", people: 1, intervalDays, allowedWeekdays: [], buildsUp: false, responsibleResidentId: responsibleResidentId ?? null,
});

const task = (id: string, due: string, reason: string, lastDone?: PlanTask["lastDone"]): PlanTask => {
  const [, name, category, effort] = CHORES.find(([c]) => c === id)!;
  return { id: `task-${id}`, choreId: id, choreName: name, windowStart: "2030-01-14", windowEnd: due, currentEffort: effort, baseEffort: effort, importance: "normal", people: 1, reason, category, ...(lastDone && { lastDone }) };
};

// Main.dc.html's rescue Task (12 days late) and the pool row that waits for a better day (15 days late). Neither Chore is in
// the Home's 14, as the artboards' own; they exist only on the plan.
const rescueTask = (): PlanTask => ({ id: "task-geladeira", choreId: "geladeira", choreName: "Limpar a geladeira", windowStart: "2029-12-30", windowEnd: "2030-01-03", currentEffort: 4, baseEffort: 4, importance: "essential", people: 1, reason: "rescue_day", category: "kitchen", lastDone: { date: "2030-01-14", residentIds: ["resident-2"] } });
const freezerTask = (): PlanTask => ({ id: "task-freezer", choreId: "freezer", choreName: "Descongelar o freezer", windowStart: "2029-12-25", windowEnd: "2029-12-31", currentEffort: 3, baseEffort: 3, importance: "normal", people: 1, reason: "awaiting_rescue", category: "kitchen" });

const INSIGHT: Insight = {
  weekStart: "2029-11-17",
  weekEnd: "2029-11-23",
  summary: {
    "pt-BR": "Na semana passada vocês concluíram 18 de 24 tarefas, uma a mais que na semana anterior. Cozinha e Banheiro foram os mais bem cuidados. Roupas ficou para trás: quatro tarefas passaram do prazo, quase sempre em dias de energia baixa para quem as pegou. Ninguém ficou sobrecarregado.",
    "en-US": "Last week you finished 18 of 24 tasks, one more than the week before. Kitchen and Bathroom got the most care. Laundry fell behind: four tasks slipped past their day, almost always on low-energy days for whoever took them. Nobody was overloaded.",
  },
  recommendation: {
    "pt-BR": "Que tal colocar Roupas nos dias de energia média, como quarta e sábado? Se não servir, tudo certo: o plano segue se ajustando ao que vocês fazem, e você pode mudar as preferências em Eu quando quiser.",
    "en-US": "How about putting Laundry on medium-energy days, like Wednesday and Saturday? If that does not suit, that is fine: the plan keeps adjusting to what you do, and you can change preferences in Me.",
  },
  dismissed: false,
  createdAt: "2029-11-24T10:00:00Z",
};

/** The days Main.dc.html's `view` shows besides the plan: each changes who is proposed what, not the household. */
type Day = "plan" | "done" | "rescue" | "rest" | "empty" | "before";

function plan(day: Day): DayPlan {
  const done = day === "done";
  const proposed = day === "plan" || day === "done";
  return {
    date: "2030-01-15",
    // After the capture's 10:30, so "before" still draws the time.
    allocationTime: day === "before" ? "11:00" : "07:00",
    planned: day !== "before",
    rejected: false,
    allocator: "template",
    energy: day === "rest" ? 0 : 4, // Low (4) of the Residente's Friday and Sunday
    mine: day === "rescue" ? [rescueTask()] : proposed && !done ? [task("louca", "2030-01-16", "fits_energy", { date: "2030-01-14", residentIds: ["resident-2"] }), task("lixo", "2030-01-16", "liked"), task("roupa", "2030-01-16", "deadline_today")] : [],
    // TodayDone draws no "Dos outros": Ana's day is not on that artboard.
    others: done || day === "before" ? [] : [{ residentId: "resident-2", tasks: [task("cama", "2030-01-16", "turn_taking")],
      // Ana's two Completions of today, as her Resident page lists them (8:40 and 9:15 in UTC-3).
      done: [
        { id: "task-aspirar", choreName: "Aspirar a sala", completedAt: "2030-01-15T11:40:00Z", category: "floors", with: [] },
        { id: "task-fogao", choreName: "Limpar o fogão", completedAt: "2030-01-15T12:15:00Z", category: "kitchen", with: [] },
      ],
    }],
    pool: day === "before" ? [] : done ? [task("plantas", "2030-01-15", "no_energy_left")] : [task("plantas", "2030-01-15", "no_energy_left"), task("areia", "2030-01-16", "no_energy_left"), freezerTask()],
    // The rescue day and the empty ones draw no finished Task: the artboards' hero counts none.
    doneToday: day !== "plan" && day !== "done" ? [] : [
      { id: "task-pia", choreName: "Limpar a pia do banheiro", completedAt: "2030-01-15T12:02:00Z", category: "bathroom", with: [] },
      // TodayDone.dc.html's times in UTC-3: 10:24, 13:10 and 19:45.
      ...(done ? ([["roupa", "13:24"], ["louca", "16:10"], ["lixo", "22:45"]] as const).map(([id, at]) => ({ id: `task-${id}`, choreName: CHORES.find(([c]) => c === id)![1], completedAt: `2030-01-15T${at}:00Z`, category: CHORES.find(([c]) => c === id)![2], with: [] })) : []),
    ],
  };
}

/**
 * TaskSheet.dc.html's "other" views: Lavar a louça is Ana's, not yours, and Bia is the Home's third Resident, listed in the
 * picker's order (Ana, Bia, Abner). `two`: the Chore takes two people and Ana and Bia hold it.
 */
function withOthersTask(state: FakeState, two: boolean): void {
  const dayPlan = state.dayPlan!;
  const louca = dayPlan.mine.find((t) => t.choreId === "louca")!;
  dayPlan.mine = dayPlan.mine.filter((t) => t !== louca);
  const held = (partner: string) => ({ ...louca, ...(two && { people: 2, with: [partner] }) });
  dayPlan.others[0]!.tasks.unshift(held("resident-3"));
  if (two) {
    dayPlan.others.push({ residentId: "resident-3", tasks: [held("resident-2")], done: [] });
    state.chores.find((c) => c.id === "louca")!.people = 2;
  }
  const [you, ana] = state.residents!;
  state.residents = [ana!, { id: "resident-3", you: false, name: "Bia", photoUrl: null, joinedAt: "2029-09-10" }, you!];
}

// MeInsights.dc.html's five weeks, newest first (Mondays of 2025, as the artboard's dates read). The first holds the
// summary and the idea the Sheet shows in full; the others only need the line their row shows and a recommendation the parser accepts.
const weekOf = (weekStart: string, weekEnd: string, pt: string, en: string): InsightEntry => ({
  weekStart,
  weekEnd,
  summary: { "pt-BR": pt, "en-US": en },
  recommendation: { "pt-BR": "Siga o plano da semana.", "en-US": "Follow the week's plan." },
  dismissed: false,
});
const INSIGHTS: InsightEntry[] = [
  {
    ...weekOf(
      "2025-11-17",
      "2025-11-23",
      "Na semana passada vocês concluíram 18 de 24 tarefas, uma a mais que na semana anterior. Cozinha e Banheiro foram os mais bem cuidados. Roupas ficou para trás: quatro tarefas passaram do prazo, quase sempre em dias de energia baixa para quem as pegou. Ninguém ficou sobrecarregado.",
      "Last week you finished 18 of 24 tasks, one more than the week before. Kitchen and Bathroom got the most care. Laundry fell behind: four tasks slipped past their day, almost always on low-energy days for whoever took them. Nobody was overloaded.",
    ),
    recommendation: {
      "pt-BR": "Que tal colocar Roupas nos dias de energia média, como quarta e sábado? Se não servir, tudo certo: o plano segue se ajustando ao que vocês fazem, e você pode mudar as preferências em Eu quando quiser.",
      "en-US": "How about putting Laundry on medium-energy days, like Wednesday and Saturday? If that does not suit, that is fine: the plan keeps adjusting to what you do, and you can change preferences in Me.",
    },
  },
  weekOf("2025-11-10", "2025-11-16", "Semana mais leve: 17 de 22 tarefas concluídas, e Plantas ganhou um novo ritmo.", "A lighter week: 17 of 22 tasks done, and Plants found a new rhythm."),
  { ...weekOf("2025-11-03", "2025-11-09", "Vocês cuidaram do banheiro três vezes. A cozinha ficou para o fim de semana.", "You looked after the bathroom three times. The kitchen waited for the weekend."), dismissed: true },
  weekOf("2025-10-27", "2025-11-02", "Uma semana cheia: 21 de 26 tarefas, com o lixo sempre em dia.", "A full week: 21 of 26 tasks, with the trash always on time."),
  weekOf("2025-10-20", "2025-10-26", "A primeira semana com o plano completo. Vocês concluíram 12 de 15 tarefas.", "The first week with the full plan. You finished 12 of 15 tasks."),
];

// Ranking.dc.html's rows: the six above the Resident, whose own row is 7th (the default) or 312th (Me.dc.html's).
const ranked = (position: number, nickname: string, tier: RankingRow["tier"], points: number, you = false): RankingRow => ({ position, nickname, tier, points, you });
const RANKING_ROWS = [
  ranked(1, "Marina", "diamond", 12480),
  ranked(2, "CasaLimpa", "diamond", 11905),
  ranked(3, "Zé do Rodo", "diamond", 10240),
  ranked(4, "Bia", "platinum", 8730),
  ranked(5, "LavaTudo", "platinum", 8115),
  ranked(6, "Pietro", "gold", 6990),
];

/** What `GET /ranking` shows for the Resident: Main's points and tier on their own row, at the position the artboard draws. */
function rankingWorld(data: Data, rank: Pick<Rank, "tier" | "points">): NonNullable<FakeState["ranking"]> {
  const you = (position: number, nickname = "Abner") => ranked(position, nickname, rank.tier, rank.points, true);
  switch (data) {
    case "ranking-top": {
      const own = you(7);
      return { rows: [...RANKING_ROWS, own], me: own };
    }
    case "ranking-ties": {
      const own = you(7);
      return { rows: [...RANKING_ROWS.slice(0, 4), { ...RANKING_ROWS[4]!, position: 4, points: 8730 }, { ...RANKING_ROWS[5]!, position: 6 }, own], me: own };
    }
    case "ranking-alone": {
      const own = you(1);
      return { rows: [own], me: own };
    }
    case "ranking-longest":
      return { rows: [ranked(1, "NomeDeVinteLetras_01", "diamond", 112480), ...RANKING_ROWS.slice(1, 4)], me: you(1204, "NomeDeVinteLetras_02") };
    default:
      // Outside the top 50 (the default, Me.dc.html's 312th): the rows are the six, the own row is apart.
      return { rows: RANKING_ROWS, me: you(312) };
  }
}

/** The FakeState a screen is shot with: the household above, shaped by what its `data` asks for. */
export function pairsHome(data: Data = "default", stored?: string): FakeState {
  const state = signedInResident();
  state.user = { ...state.user, displayName: "Abner", email: "abner@exemplo.com" };
  state.home = { ...state.home!, name: "Nosso lar" };
  // Local times of 2030-01-15 (UTC-3) as the Resident artboard lists them: "Hoje" and "Ontem".
  state.residents = [
    {
      id: "resident-1", you: true, name: "Abner", photoUrl: null, tier: "gold", doneToday: 1, joinedAt: "2029-09-10",
      // The days of Resident.dc.html and HistorySheet.dc.html: today, yesterday and the Sunday before.
      completions: [
        { id: "c-pia", choreName: "Limpar a pia do banheiro", category: "bathroom", completedAt: "2030-01-15T12:02:00Z" },
        { id: "c-roupa", choreName: "Lavar a roupa", category: "laundry", completedAt: "2030-01-14T21:30:00Z" },
        { id: "c-lixo", choreName: "Tirar o lixo", category: "trash", completedAt: "2030-01-14T10:50:00Z" },
        { id: "c-plantas", choreName: "Regar as plantas", category: "outdoor", completedAt: "2030-01-13T13:15:00Z" },
        { id: "c-dobrar", choreName: "Dobrar a roupa", category: "laundry", completedAt: "2030-01-13T19:40:00Z" },
      ],
    },
    {
      id: "resident-2", you: false, name: "Ana", photoUrl: null, tier: "platinum", doneToday: 2, joinedAt: "2029-09-10",
      completions: [
        { id: "c-fogao", choreName: "Limpar o fogão", category: "kitchen", completedAt: "2030-01-15T12:15:00Z" },
        { id: "c-aspirar", choreName: "Aspirar a sala", category: "floors", completedAt: "2030-01-15T11:40:00Z" },
        { id: "c-louca", choreName: "Lavar a louça", category: "kitchen", completedAt: "2030-01-14T23:10:00Z" },
        { id: "c-lavar", choreName: "Lavar a roupa", category: "laundry", completedAt: "2030-01-14T21:30:00Z", with: [{ id: "resident-1", name: "Abner" }] },
        { id: "c-areia", choreName: "Limpar a caixa de areia", category: "pets", completedAt: "2030-01-14T11:05:00Z" },
        // HistorySheet.dc.html's last entry: older than the 30 days, so it cannot be corrected.
        { id: "c-fogao-old", choreName: "Limpar o fogão", category: "kitchen", completedAt: "2029-10-14T19:40:00Z" },
      ],
    },
  ];
  // HistorySheet.dc.html's "Quem fez saiu do lar": a Completion whose Resident left, at 7:50 today.
  state.leftCompletions = [{ id: "c-lixo-left", choreName: "Tirar o lixo", category: "trash", completedAt: "2030-01-15T10:50:00Z" }];
  if (data === "no-history") {
    for (const resident of state.residents) resident.completions = [];
    state.leftCompletions = [];
  }
  // Me.dc.html: Low on Friday and Sunday, Normal on the other days, likes Roupas and Cozinha, and the Altura Restriction.
  state.profile = {
    baseline: { sunday: 4, monday: 8, tuesday: 8, wednesday: 8, thursday: 8, friday: 4, saturday: 8 },
    preferences: { laundry: "like", kitchen: "like", bathroom: "dislike" },
    restrictions: ["heights"],
    away: null,
  };
  // InviteRating.dc.html shows three Chores, so the "invite" Home has only these (the rating page lists up to eight).
  const INVITE_CHORES = ["box", "pano", "cama"];
  state.chores = data === "no-chores" ? [] : CHORES.filter(([id]) => data !== "invite" || INVITE_CHORES.includes(id)).map(chore);
  if (data === "two-people") {
    // EditCompletionPair.dc.html: Lavar a louça, done by Ana and Abner at 9:15 today.
    state.chores.find((c) => c.id === "louca")!.people = 2;
    const louca = state.residents[1]!.completions!.find((c) => c.id === "c-louca")!;
    louca.completedAt = "2030-01-15T12:15:00Z";
    louca.with = [{ id: "resident-1", name: "Abner" }];
  }
  state.dayPlan = plan(data === "done" || data === "rescue" || data === "rest" || data === "empty" || data === "before" ? data : "plan");
  if (data === "before") state.home = { ...state.home!, allocationTime: "11:00" };
  if (data === "other-task" || data === "other-task-two") withOthersTask(state, data === "other-task-two");
  withExplanation(state, "llm"); // the TaskSheet's paragraph and "Escrito pelo assistente"
  // TaskSheet.dc.html's rescue view lists Demands too, so the Home has the Chore of the rescue Task.
  if (data === "rescue") state.chores.push({ ...chore(["geladeira", "Limpar a geladeira", "kitchen", 4, 14]) });
  // Main.dc.html's chip and TierSheet.dc.html: Ouro with 1.760 points and 1.240 to Platina, or one of its other states.
  const rank: Record<string, NonNullable<FakeState["rank"]>> = {
    "rank-protected": { points: 1760, tier: "gold", nextTier: "platinum", toNextTier: 1240, protectedUntil: "2030-11-28" },
    "rank-start": { points: 0, tier: "bronze", nextTier: "silver", toNextTier: 500, protectedUntil: null },
    // RankUp.dc.html: Platina reached from Ouro (the default) or from Prata (the artboard's `skipped`).
    "rank-up": { points: 3000, tier: "platinum", nextTier: "diamond", toNextTier: 3000, protectedUntil: null, seenTier: "gold" },
    "rank-up-skipped": { points: 3000, tier: "platinum", nextTier: "diamond", toNextTier: 3000, protectedUntil: null, seenTier: "silver" },
    "rank-max": { points: 9420, tier: "diamond", nextTier: null, toNextTier: null, protectedUntil: null },
  };
  state.rank = rank[data] ?? { points: 1760, tier: "gold", nextTier: "platinum", toNextTier: 1240, protectedUntil: null };
  // The Resident is in the ranking as Abner (Me.dc.html's "Competição" row), except in the data that shows the invitation or a failed read.
  state.ranking = rankingWorld(data, state.rank);
  if (data !== "ranking-notin") state.user.nickname = data === "ranking-longest" ? "NomeDeVinteLetras_02" : "Abner";
  state.rankingFailing = data === "ranking-error";
  state.voiceRemaining = 4;
  state.insights = data === "insights-empty" ? [] : INSIGHTS;
  state.insightsFailing = data === "insights-error";
  // TodayInsight.dc.html's week (the 17th to the 23rd) with its full-length pt-BR and English texts.
  if (data === "insight" || data === "insight-offline") state.currentInsight = INSIGHT;
  if (data === "onboarding") {
    // With `stored` the Home exists and that step is done; without it the Resident has no Home yet.
    if (!stored) state.home = null;
    state.onboardingStored = stored ?? null;
  }
  // NoHome.dc.html: a Resident with onboarding done and no Home, or one who leaves a Home (named as the artboard's line, or unnamed).
  if (data === "no-home") state.home = null;
  if (data === "left-home") state.home = { ...state.home!, name: "Apartamento 42, Rua das Flores" };
  if (data === "left-home-unnamed") state.home = { ...state.home!, name: "" };
  return state;
}
