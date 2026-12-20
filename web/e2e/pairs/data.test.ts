import { describe, expect, it } from "vitest";
import { pairsHome } from "./data";

describe("pairsHome", () => {
  it("is the artboards' household: 14 Chores in 10 Categories, Abner and Ana", () => {
    const state = pairsHome();
    expect(state.chores).toHaveLength(14);
    expect(new Set(state.chores.map((c) => c.category)).size).toBe(10);
    expect(state.user).toMatchObject({ displayName: "Abner", email: "abner@exemplo.com" });
    expect(state.residents?.find((r) => r.you)).toMatchObject({ name: "Abner", streak: 6, doneToday: 1 });
    expect(state.residents?.find((r) => r.name === "Ana")).toMatchObject({ streak: 11, doneToday: 2 });
    expect(state.streakTodayGrew).toBe(false);
  });

  it("is the artboards' rank: Ouro with 1.240 to Platina, housemates Ouro and Platina, and the other chip states by data", () => {
    const state = pairsHome();
    expect(state.rank).toEqual({ points: 1760, tier: "gold", nextTier: "platinum", toNextTier: 1240, protectedUntil: null });
    expect(state.residents?.map((r) => [r.name, r.tier])).toEqual([["Abner", "gold"], ["Ana", "platinum"]]);
    expect(pairsHome("rank-protected").rank?.protectedUntil).toBe("2030-11-28");
    expect(pairsHome("rank-start").rank).toMatchObject({ points: 0, tier: "bronze" });
    expect(pairsHome("rank-max").rank).toMatchObject({ tier: "diamond", nextTier: null, toNextTier: null });
    expect(pairsHome("rank-up").rank).toMatchObject({ tier: "platinum", seenTier: "gold" });
    expect(pairsHome("rank-up-skipped").rank).toMatchObject({ tier: "platinum", seenTier: "silver" });
  });

  it("puts the Resident in the ranking as Abner, 312th by default (Me), 7th for Ranking, and out of it for the invitation", () => {
    expect(pairsHome().ranking?.me).toMatchObject({ position: 312, nickname: "Abner", tier: "gold", points: 1760, you: true });
    expect(pairsHome().user.nickname).toBe("Abner");
    const top = pairsHome("ranking-top").ranking!;
    expect(top.rows).toHaveLength(7);
    expect(top.rows.at(-1)).toEqual(top.me);
    expect(pairsHome("ranking-notin").user.nickname).toBeUndefined();
    expect(pairsHome("ranking-longest").user.nickname).toBe("NomeDeVinteLetras_02");
    expect(pairsHome("ranking-longest").ranking?.me).toMatchObject({ position: 1204, nickname: "NomeDeVinteLetras_02" });
    expect(pairsHome("ranking-ties").ranking?.rows.map((r) => r.position)).toEqual([1, 2, 3, 4, 4, 6, 7]);
    expect(pairsHome("ranking-alone").ranking?.rows).toHaveLength(1);
    expect(pairsHome("ranking-error").rankingFailing).toBe(true);
    expect(pairsHome().rankingFailing).toBe(false);
  });

  it("carries louça's last Completion (Ana, yesterday), the week and the commands left", () => {
    const state = pairsHome();
    expect(state.dayPlan?.mine.find((t) => t.choreId === "louca")?.lastDone).toEqual({ date: "2030-01-14", residentIds: ["resident-2"] });
    expect(state.streakWeek?.map((d) => d.state)).toEqual(["grew", "grew", "grew", "paused", "grew", "grew", "open"]);
    expect(state.streakWeek?.map((d) => d.date)[0]).toBe("2030-01-09");
    expect(state.voiceRemaining).toBe(4);
    expect(state.dayPlan?.others[0]?.done.map((d) => [d.choreName, d.completedAt])).toEqual([["Aspirar a sala", "2030-01-15T11:40:00Z"], ["Limpar o fogão", "2030-01-15T12:15:00Z"]]);
  });

  it("gives the Responsible Chores their Residents and the Demands their ids", () => {
    const byName = (name: string) => pairsHome().chores.find((c) => c.name === name);
    expect(byName("Limpar a pia do banheiro")?.responsibleResidentId).toBe("resident-1");
    expect(byName("Aspirar a sala")?.responsibleResidentId).toBe("resident-2");
    expect(byName("Limpar o box")?.demands).toEqual(["strong_chemicals"]);
    expect(byName("Passar pano no chão")?.demands).toEqual(["bending"]);
  });

  it("is the Me artboard's Resident: Low on Friday and Sunday, likes Roupas and Cozinha, Altura, five Completions", () => {
    const state = pairsHome();
    expect(Object.entries(state.profile.baseline).filter(([, points]) => points === 4).map(([day]) => day).sort()).toEqual(["friday", "sunday"]);
    expect(Object.entries(state.profile.preferences).filter(([, p]) => p === "like").map(([c]) => c).sort()).toEqual(["kitchen", "laundry"]);
    expect(state.profile.restrictions).toEqual(["heights"]);
    expect(state.residents?.find((r) => r.you)?.completions).toHaveLength(5);
  });

  it("has an empty `mine` and a streak of 7 that grew today for `done`", () => {
    const state = pairsHome("done");
    expect(state.dayPlan?.mine).toEqual([]);
    expect([state.streak, state.streakTodayGrew]).toEqual([7, true]);
    expect(state.streakWeek?.map((d) => d.state)).toEqual(["grew", "grew", "grew", "paused", "grew", "grew", "grew"]);
  });

  it("shapes the days of Main's views: a rescue Task alone, an empty list on rest and empty, no plan before the run", () => {
    const rescue = pairsHome("rescue").dayPlan!;
    expect(rescue.mine.map((t) => [t.choreName, t.reason, t.windowEnd])).toEqual([["Limpar a geladeira", "rescue_day", "2030-01-03"]]);
    expect(rescue.pool.map((t) => [t.choreName, t.reason])).toContainEqual(["Descongelar o freezer", "awaiting_rescue"]);
    for (const data of ["rest", "empty"] as const) expect(pairsHome(data).dayPlan?.mine, data).toEqual([]);
    expect(pairsHome("rest").dayPlan?.energy).toBe(0);
    expect(pairsHome("empty").dayPlan?.energy).toBeGreaterThan(0);
    expect(pairsHome("before").dayPlan).toMatchObject({ planned: false, mine: [], pool: [] });
  });

  it("keeps the default household for `loading` and `offline`", () => {
    for (const data of ["loading", "offline"] as const) expect(pairsHome(data).dayPlan?.mine.length, data).toBeGreaterThan(0);
  });

  it("leaves `joined` false on the onboarding pairs, so they count 'de 5'", () => {
    expect(pairsHome("onboarding", "home").joined ?? false).toBe(false);
  });
});
