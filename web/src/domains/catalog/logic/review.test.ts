import { describe, expect, it } from "vitest";
import type { Proposal } from "../api/api";
import type { Translate } from "../../../shared/i18n";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { afterQuestions, checkedItems, itemsFromProposals, previewOf, splitSaveErrors, toWire } from "./review";

const english: Translate = (key) => String(enUS[key]);

const FIELDS = {
  category: "bathroom",
  demands: ["bending"],
  baseEffort: 3,
  importance: "essential",
  people: 1,
  intervalDays: 7,
  allowedWeekdays: [] as number[],
  buildsUp: true,
};

const PROPOSALS: Proposal[] = [
  { catalogId: "clean_bathroom", instance: 1, name: "Clean the bathroom", ...FIELDS },
  { catalogId: "clean_bathroom", instance: 2, name: "Clean the bathroom", ...FIELDS },
  { catalogId: "put_out_trash", instance: null, name: "Put out the trash", ...FIELDS, intervalDays: 7, allowedWeekdays: [2, 5] },
];

describe("itemsFromProposals", () => {
  it("builds each Chore's name in the app's language, numbering the instances", () => {
    const items = itemsFromProposals(PROPOSALS, english);
    expect(items.map((item) => item.form.name)).toEqual([
      "Clean the bathroom 1",
      "Clean the bathroom 2",
      "Put out the trash",
    ]);
  });

  it("checks every item at first when the Home has none of them", () => {
    const items = itemsFromProposals(PROPOSALS, english);
    expect(items).toHaveLength(3);
    expect(items.every((item) => item.checked)).toBe(true);
  });

  it("keeps the proposed fields as form state and gives each item its own key", () => {
    const items = itemsFromProposals(PROPOSALS, english);
    expect(new Set(items.map((item) => item.key)).size).toBe(3);
    expect(items[2]!.form).toMatchObject({ intervalDays: "7", allowedWeekdays: [2, 5], buildsUp: true, category: "bathroom" });
  });
});

describe("itemsFromProposals with existing Chores", () => {
  const have = { id: "c1", name: "put out the trash ", responsibleResidentId: null, ...FIELDS, category: "bathroom" };
  it("leaves unchecked and marks a proposal the Home has (same name and Category)", () => {
    const items = itemsFromProposals(PROPOSALS, english, [have]);
    expect(items.map((i) => [i.existing, i.checked])).toEqual([[false, true], [false, true], [true, false]]);
  });
  it("does not match the same name in another Category", () => {
    const items = itemsFromProposals(PROPOSALS, english, [{ ...have, category: "kitchen" }]);
    expect(items.every((i) => i.checked && !i.existing)).toBe(true);
  });
});

describe("checkedItems", () => {
  it("drops the unchecked items and keeps the order", () => {
    const [a, b, c] = itemsFromProposals(PROPOSALS, english);
    expect(checkedItems([a!, { ...b!, checked: false }, c!]).map((item) => item.key)).toEqual([a!.key, c!.key]);
  });
});

describe("afterQuestions", () => {
  const YARD = '{"outdoor":{"balconies":0,"yards":1,"gardens":0}}';

  it("proposes when there is no list yet, or the list was skipped", () => {
    expect(afterQuestions("{}", null)).toBe("propose");
    expect(afterQuestions("{}", { proposedFor: null, edited: false })).toBe("propose");
  });

  it("keeps the reviewed list, unchecked items and all, when the answers are unchanged", () => {
    expect(afterQuestions(YARD, { proposedFor: YARD, edited: true })).toBe("review");
  });

  it("regenerates silently when changed answers would discard no changes", () => {
    expect(afterQuestions("{}", { proposedFor: YARD, edited: false })).toBe("propose");
  });

  it("asks first when changed answers would discard changes", () => {
    expect(afterQuestions("{}", { proposedFor: YARD, edited: true })).toBe("confirm");
  });
});

describe("previewOf", () => {
  it("reads an item as a Chore, with a blank interval as one-off", () => {
    const [item] = itemsFromProposals(PROPOSALS, english);
    expect(previewOf(item!)).toEqual({ name: "Clean the bathroom 1", ...FIELDS });
    expect(previewOf({ ...item!, form: { ...item!.form, intervalDays: "" } }).intervalDays).toBeNull();
  });
});

describe("toWire", () => {
  it("sends every item as the Chore body, with the interval as a number", () => {
    const wire = toWire(itemsFromProposals(PROPOSALS, english));
    expect(wire).toHaveLength(3);
    expect(wire[0]).toEqual({ name: "Clean the bathroom 1", ...FIELDS });
  });

  it("is empty for no items", () => {
    expect(toWire([])).toEqual([]);
  });
});

describe("splitSaveErrors", () => {
  const items = itemsFromProposals(PROPOSALS, english);

  it("maps an indexed key to the item at that position and its own field", () => {
    const result = splitSaveErrors({ "chores.2.baseEffort": "out_of_range", "chores.0.name": "required" }, items);
    expect(result.byItem).toEqual({ [items[2]!.key]: { baseEffort: "out_of_range" }, [items[0]!.key]: { name: "required" } });
    expect(result.settings).toEqual({});
  });

  it("maps by position after an item was left out, so the key names the right Chore", () => {
    const remaining = items.slice(1);
    const result = splitSaveErrors({ "chores.0.name": "too_long" }, remaining);
    expect(result.byItem).toEqual({ [items[1]!.key]: { name: "too_long" } });
  });

  it("keeps the Home's own fields apart from the Chores'", () => {
    const result = splitSaveErrors({ timezone: "unknown", "chores.1.category": "unknown" }, items);
    expect(result.settings).toEqual({ timezone: "unknown" });
    expect(result.byItem).toEqual({ [items[1]!.key]: { category: "unknown" } });
  });

  it("flags too many Chores, and ignores an index that matches no item", () => {
    expect(splitSaveErrors({ chores: "too_many" }, items).tooMany).toBe(true);
    const stray = splitSaveErrors({ "chores.9.name": "required" }, items);
    expect(stray.byItem).toEqual({});
    expect(stray.tooMany).toBe(false);
  });
});
