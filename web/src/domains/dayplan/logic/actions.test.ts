import { describe, expect, it } from "vitest";
import { actionsFor, pendingAction, planActions, type TaskRole } from "./actions";

const TASK = { people: 1, committed: false };

describe("actionsFor", () => {
  it("gives a Proposed Task of your own Recusar then Aceitar in the primary area, with no Done", () => {
    const actions = actionsFor(TASK, "mine");
    expect(actions).toEqual({ primary: ["refuse", "accept"], menu: [], committed: false });
    expect([...actions.primary, ...actions.menu]).not.toContain("done");
  });

  it("treats a Task without a committed flag (an older API) as Proposed", () => {
    expect(actionsFor({ people: 1 }, "mine")).toEqual({ primary: ["refuse", "accept"], menu: [], committed: false });
  });

  it("gives a Committed Task of your own one action, Concluir, and marks it Committed", () => {
    expect(actionsFor({ people: 1, committed: true }, "mine")).toEqual({ primary: ["done"], menu: [], committed: true });
  });

  it("gives a pool Task Pegar as its one action and the one-step Done in the menu", () => {
    expect(actionsFor(TASK, "pool")).toEqual({ primary: ["take"], menu: ["done"], committed: false });
  });

  it("gives a two-person pool Task nothing, which the API refuses until it is supported", () => {
    expect(actionsFor({ people: 2, committed: false }, "pool")).toEqual({ primary: [], menu: [], committed: false });
  });

  it("gives another Resident's Task no button, and the quiet markDone in its menu, Committed or not, one person or two", () => {
    const quiet = { primary: [], menu: ["markDone"], committed: false };
    expect(actionsFor(TASK, "other")).toEqual(quiet);
    expect(actionsFor({ people: 1, committed: true }, "other")).toEqual(quiet);
    expect(actionsFor({ people: 2, committed: false }, "other")).toEqual(quiet);
  });

  it.each<[TaskRole, boolean]>([["mine", false], ["pool", false], ["other", true]])("gives %s markDone: %s", (role, has) => {
    for (const task of [{ people: 1, committed: false }, { people: 1, committed: true }, { people: 2, committed: false }]) {
      const { primary, menu } = actionsFor(task, role);
      expect([...primary, ...menu].includes("markDone" as never)).toBe(has);
    }
  });

  it("gives a two-person Task of your own the same actions as a one-person one", () => {
    expect(actionsFor({ people: 2, committed: false }, "mine")).toEqual(actionsFor(TASK, "mine"));
    expect(actionsFor({ people: 2, committed: true }, "mine")).toEqual(
      actionsFor({ people: 1, committed: true }, "mine"),
    );
  });
});

describe("pendingAction", () => {
  it("gives the matching card its action", () => {
    expect(pendingAction({ taskId: "a", action: "accept" }, "a")).toBe("accept");
  });

  it("gives another card nothing", () => {
    expect(pendingAction({ taskId: "a", action: "accept" }, "b")).toBeNull();
  });

  it("gives every card nothing while Accept all runs", () => {
    expect(pendingAction({ taskId: null, action: "acceptAll" }, "a")).toBeNull();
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
