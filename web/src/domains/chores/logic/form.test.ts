import { describe, expect, it } from "vitest";
import type { Chore } from "../api/api";
import { effortToLevel, levelToEffort } from "./effortLevels";
import { daysFromStepper, daysToStepper, emptyForm, formFromChore, toChoreInput, toggled, MAX_INTERVAL_DAYS, type ChoreFormState } from "./form";

const FORM: ChoreFormState = {
  name: "Wash dishes",
  category: "kitchen",
  demands: ["bending"],
  baseEffort: 2,
  importance: "normal",
  people: 1,
  intervalDays: "3",
  allowedWeekdays: [3, 1],
  buildsUp: true,
  responsible: "",
};

describe("toChoreInput", () => {
  it("sends a repeating Chore with its interval as a number and its weekdays sorted", () => {
    expect(toChoreInput(FORM)).toEqual({
      name: "Wash dishes",
      category: "kitchen",
      demands: ["bending"],
      baseEffort: 2,
      importance: "normal",
      people: 1,
      intervalDays: 3,
      allowedWeekdays: [1, 3],
      buildsUp: true,
    });
  });

  it("reads a blank interval as one-off", () => {
    expect(toChoreInput({ ...FORM, intervalDays: "" }).intervalDays).toBeNull();
    expect(toChoreInput({ ...FORM, intervalDays: "   " }).intervalDays).toBeNull();
  });

  it("sends Sunday as 0 and Saturday as 6, once each", () => {
    expect(toChoreInput({ ...FORM, allowedWeekdays: [6, 0, 6] }).allowedWeekdays).toEqual([0, 6]);
  });

  it("passes an interval that is not a whole number through for the API to reject", () => {
    expect(toChoreInput({ ...FORM, intervalDays: "2.5" }).intervalDays).toBe(2.5);
    expect(toChoreInput({ ...FORM, intervalDays: "soon" }).intervalDays).toBe("soon");
  });

  it("does not trim or alter the name, so the API's answer is about what was typed", () => {
    expect(toChoreInput({ ...FORM, name: "  " }).name).toBe("  ");
  });

  it("does not change the form's own lists", () => {
    const weekdays = [3, 1];
    toChoreInput({ ...FORM, allowedWeekdays: weekdays });
    expect(weekdays).toEqual([3, 1]);
  });
});

describe("responsible", () => {
  const chore: Chore = { ...toChoreInput(FORM), id: "c1", intervalDays: null, responsibleResidentId: "r1" };

  it("opens the form on the Chore's Resident, and Nobody on an empty form or a null", () => {
    expect(formFromChore(chore).responsible).toBe("r1");
    expect(formFromChore({ ...chore, responsibleResidentId: null }).responsible).toBe("");
    expect(emptyForm().responsible).toBe("");
  });

  it("never puts the Resident in the request body, which the API refuses", () => {
    const body = toChoreInput({ ...formFromChore(chore), responsible: "r2" });
    expect(Object.keys(body)).not.toContain("responsible");
    expect(Object.keys(body)).not.toContain("responsibleResidentId");
  });
});

describe("formFromChore", () => {
  const chore: Chore = { ...toChoreInput(FORM), id: "c1", intervalDays: null, responsibleResidentId: null };

  it("shows a one-off Chore with a blank interval", () => {
    expect(formFromChore(chore).intervalDays).toBe("");
  });

  it("shows a repeating Chore's interval as text", () => {
    expect(formFromChore({ ...chore, intervalDays: 7 }).intervalDays).toBe("7");
  });

  it("round-trips back to the same request", () => {
    const stored: Chore = { ...chore, intervalDays: 3, allowedWeekdays: [1, 3] };
    const { id: _id, responsibleResidentId: _responsible, ...input } = stored;
    expect(toChoreInput(formFromChore(stored))).toEqual(input);
  });
});

describe("emptyForm", () => {
  it("starts a one-person, one-off Chore of normal Importance with nothing chosen", () => {
    expect(emptyForm()).toMatchObject({
      name: "",
      category: "",
      demands: [],
      importance: "normal",
      people: 1,
      intervalDays: "",
      allowedWeekdays: [],
      buildsUp: false,
    });
  });

  it("starts with the Category it is given", () => {
    expect(emptyForm("pets").category).toBe("pets");
  });
});

describe("named levels on the wire", () => {
  it("sends the same numbers a named level and a monthly interval stand for", () => {
    const sent = toChoreInput({
      ...FORM,
      baseEffort: levelToEffort("very_heavy"),
      intervalDays: "30",
    });
    expect(sent.baseEffort).toBe(5);
    expect(sent.intervalDays).toBe(30);
  });

  it("opens an existing Chore on its level and days", () => {
    const chore = { id: "c1", ...toChoreInput(FORM), baseEffort: 4, intervalDays: 10 } as unknown as Chore;
    const form = formFromChore(chore);
    expect(effortToLevel(form.baseEffort)).toBe("heavy");
    expect(form.intervalDays).toBe("10");
    expect(formFromChore({ ...chore, intervalDays: null }).intervalDays).toBe("");
  });
});

describe("toggled", () => {
  it("adds a missing value and removes a present one without changing the original", () => {
    const list = [1, 2];
    expect(toggled(list, 3)).toEqual([1, 2, 3]);
    expect(toggled(list, 1)).toEqual([2]);
    expect(list).toEqual([1, 2]);
  });
});

describe("the stepper's days", () => {
  it("reads a blank or odd text as 0, the one-off", () => {
    for (const text of ["", "  ", "abc", "0", "-3", "7.5"]) expect(daysToStepper(text)).toBe(0);
    expect(daysToStepper("3")).toBe(3);
    expect(daysToStepper(" 14 ")).toBe(14);
  });

  it("writes 0 as blank (one-off) and any other number as its digits", () => {
    expect(daysFromStepper(0)).toBe("");
    expect(daysFromStepper(1)).toBe("1");
    expect(daysFromStepper(MAX_INTERVAL_DAYS)).toBe("365");
  });

  it("a one-off Chore opens at 0 and saves null; 1 saves 1", () => {
    const oneOff = { id: "c1", ...toChoreInput(FORM), intervalDays: null } as unknown as Chore;
    expect(daysToStepper(formFromChore(oneOff).intervalDays)).toBe(0);
    expect(toChoreInput({ ...FORM, intervalDays: daysFromStepper(0) }).intervalDays).toBeNull();
    expect(toChoreInput({ ...FORM, intervalDays: daysFromStepper(1) }).intervalDays).toBe(1);
  });
});
