import { describe, expect, it } from "vitest";
import type { ItemDetail, ItemPrice } from "../api";
import { saoPauloDay } from "../../../shared/month/month";
import { chartPoints, daysCopy, detailView, lastsKey, lowestPoint, ranOutBounds, ranOutDayError } from "./itemDetail";

const ITEM = { id: "p1", name: "Arroz", preferredBrand: null, fixed: false, state: "in_stock", ranOutOn: null, unitKind: "weight" } as const;
const price = (issuedOn: string, unitPriceCents: number, storeName = "Bom Preço"): ItemPrice => ({ issuedOn, unitPriceCents, storeName, receiptId: "r1", n: 1, unit: "KG", amountMilli: 5000, totalCents: unitPriceCents });
const detail = (over: Partial<ItemDetail>): ItemDetail => ({ item: ITEM, avgDurationDays: null, prices: [], ...over });

describe("chartPoints", () => {
  it("puts the oldest purchase first by reversing the API's newest-first list", () => {
    const newestFirst = [price("2030-01-02", 2790), price("2029-12-01", 2400), price("2029-06-10", 2600)];
    expect(chartPoints(newestFirst).map((p) => p.day)).toEqual(["2029-06-10", "2029-12-01", "2030-01-02"]);
  });

  it("keeps the last point equal to the API's first price when two purchases share a day", () => {
    const prices = [price("2030-01-02", 2790), price("2030-01-02", 2400)];
    const view = detailView(detail({ prices }));
    expect(view.kind === "ready" && view.last.cents).toBe(2790);
  });

  it("keeps each point's price and store", () => {
    expect(chartPoints([price("2030-01-02", 2790, "Atacadão")])).toEqual([{ day: "2030-01-02", cents: 2790, store: "Atacadão" }]);
  });
});

describe("lowestPoint", () => {
  it("finds the cheapest purchase, the latest on a tie, and none for no purchases", () => {
    const points = chartPoints([price("2030-01-02", 2400), price("2029-12-01", 2400), price("2029-06-10", 2900)]);
    expect(lowestPoint(points)?.day).toBe("2030-01-02");
    expect(lowestPoint([])).toBeUndefined();
  });
});

describe("detailView", () => {
  it("is empty for an item never bought, even with an average", () => {
    expect(detailView(detail({}))).toEqual({ kind: "empty" });
  });

  it("has no cycle when bought but never finished, and a cycle once an average exists", () => {
    const prices = [price("2030-01-02", 2790)];
    expect(detailView(detail({ prices }))).toMatchObject({ kind: "ready", avgDays: null });
    expect(detailView(detail({ prices, avgDurationDays: 22, item: { ...ITEM, avgDurationDays: 22, durationAmountMilli: 500 } }))).toMatchObject({ kind: "ready", avgDays: 22 });
  });

  it("carries the reference amount and kind beside the days, and drops all three unless the item has them all", () => {
    const prices = [price("2030-01-02", 2790)];
    const item = { ...ITEM, avgDurationDays: 22, durationAmountMilli: 500 };
    expect(detailView(detail({ prices, avgDurationDays: 22, item }))).toMatchObject({ avgDays: 22, amountMilli: 500, unitKind: "weight" });
    expect(detailView(detail({ prices, avgDurationDays: null, item }))).toMatchObject({ avgDays: null, amountMilli: null, unitKind: null });
    expect(detailView(detail({ prices, avgDurationDays: 22, item: ITEM }))).toMatchObject({ avgDays: null, amountMilli: null, unitKind: null });
    expect(detailView(detail({ prices, avgDurationDays: 22, item: { ...item, unitKind: null } }))).toMatchObject({ avgDays: null, amountMilli: null, unitKind: null });
  });

  it("takes the last price from the newest purchase", () => {
    const view = detailView(detail({ prices: [price("2030-01-02", 2790), price("2029-12-01", 2400)] }));
    expect(view).toMatchObject({ last: { cents: 2790 }, lowest: { cents: 2400 } });
  });
});

describe("daysCopy", () => {
  it.each([[1, "pantry.item.days.one"], [2, "pantry.item.days.many"], [22, "pantry.item.days.many"], [0, "pantry.item.days.many"]])("%i days uses %s", (n, key) => {
    expect(daysCopy(n)).toEqual({ key, count: n });
  });
});

describe("lastsKey", () => {
  it.each([
    [500, "weight", "pt-BR", "many"], [999, "weight", "pt-BR", "many"], [1000, "weight", "pt-BR", "one"], [1500, "weight", "pt-BR", "one"], [2000, "weight", "pt-BR", "many"],
    [1000, "count", "pt-BR", "one"], [2000, "count", "pt-BR", "many"], [2500, "count", "pt-BR", "many"],
    [1000, "weight", "en", "one"], [1500, "weight", "en", "many"], [500, "weight", "en", "many"], [1000, "count", "en", "one"], [2000, "count", "en", "many"],
  ] as const)("%i %s in %s takes the %s form", (milli, kind, locale, form) => {
    expect(lastsKey(milli, kind, locale)).toBe(`pantry.item.lasts.${form}`);
  });
});

describe("ranOutBounds", () => {
  it("allows any past day for an item never bought", () => {
    expect(ranOutBounds([], "2030-01-10")).toEqual({ min: null, max: "2030-01-10", any: true });
  });

  it("starts the day after the newest purchase, across a month end", () => {
    expect(ranOutBounds([price("2030-01-31", 1), price("2029-12-01", 1)], "2030-02-10").min).toBe("2030-02-01");
    expect(ranOutBounds([price("2030-01-09", 1)], "2030-01-10")).toMatchObject({ min: "2030-01-10", any: true });
  });

  it("has no valid day when bought today", () => {
    expect(ranOutBounds([price("2030-01-10", 1)], "2030-01-10").any).toBe(false);
  });

  it("ends on the São Paulo day, not the UTC one", () => {
    expect(ranOutBounds([], saoPauloDay(new Date("2030-01-10T01:00:00Z"))).max).toBe("2030-01-09");
  });
});

describe("ranOutDayError", () => {
  const b = { min: "2030-01-05", max: "2030-01-10" };
  it("answers the API's codes", () => {
    expect(ranOutDayError("", b)).toBe("invalid");
    expect(ranOutDayError("2030-02-30x", b)).toBe("invalid");
    expect(ranOutDayError("2030-01-11", b)).toBe("future");
    expect(ranOutDayError("2030-01-04", b)).toBe("before_purchase");
    expect(ranOutDayError("2030-01-05", b)).toBeNull();
    expect(ranOutDayError("2030-01-10", b)).toBeNull();
    expect(ranOutDayError("2000-01-01", { min: null, max: "2030-01-10" })).toBeNull();
  });
});
