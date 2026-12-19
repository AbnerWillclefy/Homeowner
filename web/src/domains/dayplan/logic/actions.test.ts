import { describe, expect, it } from "vitest";
import { actionsFor, pendingAction, planActions, type TaskRole } from "./actions";

const TASK = { people: 1 };

describe("actionsFor", () => {
  it("gives a proposed Task of your own Recusar then Concluir, in that order, and no Aceitar", () => {
    const actions = actionsFor(TASK, "mine");
    expect(actions).toEqual({ primary: ["refuse", "done"], menu: [] });
    expect([...actions.primary, ...actions.menu]).not.toContain("accept");
  });

  it("ignores a committed flag an older API still sends: the actions are the same", () => {
    expect(actionsFor({ people: 1, committed: true } as typeof TASK, "mine")).toEqual({ primary: ["refuse", "done"], menu: [] });
  });

  it("gives a pool Task Pegar as its one action and the one-step Done in the menu", () => {
    expect(actionsFor(TASK, "pool")).toEqual({ primary: ["take"], menu: ["done"] });
  });

  it("gives a two-person pool Task nothing, which the API refuses until it is supported", () => {
    expect(actionsFor({ people: 2 }, "pool")).toEqual({ primary: [], menu: [] });
  });

  it("gives another Resident's Task no button, and the quiet markDone in its menu, one person or two", () => {
    const quiet = { primary: [], menu: ["markDone"] };
    expect(actionsFor(TASK, "other")).toEqual(quiet);
    expect(actionsFor({ people: 2 }, "other")).toEqual(quiet);
  });

  it.each<[TaskRole, boolean]>([["mine", false], ["pool", false], ["other", true]])("gives %s markDone: %s", (role, has) => {
    for (const task of [{ people: 1 }, { people: 2 }]) {
      const { primary, menu } = actionsFor(task, role);
      expect([...primary, ...menu].includes("markDone" as never)).toBe(has);
    }
  });

  it("gives a two-person Task of your own the same actions as a one-person one", () => {
    expect(actionsFor({ people: 2 }, "mine")).toEqual(actionsFor(TASK, "mine"));
  });
});

describe("pendingAction", () => {
  it("gives the matching card its action", () => {
    expect(pendingAction({ taskId: "a", action: "done" }, "a")).toBe("done");
  });

  it("gives another card nothing", () => {
    expect(pendingAction({ taskId: "a", action: "done" }, "b")).toBeNull();
  });

  it("gives nothing when no action runs", () => {
    expect(pendingAction(null, "a")).toBeNull();
  });
});

describe("planActions", () => {
  it("keeps the Day Plan actions of a menu and drops markDone", () => {
    expect(planActions(["done", "markDone"])).toEqual(["done"]);
    expect(planActions(["markDone"])).toEqual([]);
  });
});
