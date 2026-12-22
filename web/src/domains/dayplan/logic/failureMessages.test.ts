import { describe, expect, it } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { ACTION_FAILURE_KEY, conflictMessageKey, recordFailureKey } from "./failureMessages";

const both = (key: string) => key in enUS && key in ptBR;

describe("conflictMessageKey", () => {
  it.each([
    "no_plan_today",
    "not_proposed",
    "not_in_pool",
    "not_yours",
    "already_done",
    "two_person_task",
    "restricted",
    "already_recorded",
    "before_last_completion",
  ])("has a message in both languages for the API's %s", (code) => {
    const key = conflictMessageKey(code);
    expect(both(key)).toBe(true);
    expect(key).toBe(`dayplan.conflict.${code}`);
  });

  it("no longer has a message for already_committed, which the API stopped sending", () => {
    expect(conflictMessageKey("already_committed")).toBe("dayplan.conflict.unknown");
    expect("dayplan.conflict.already_committed" in enUS || "dayplan.conflict.already_committed" in ptBR).toBe(false);
  });

  it("no longer has a message for drained, which the API stopped sending", () => {
    expect(conflictMessageKey("drained")).toBe("dayplan.conflict.unknown");
    expect("dayplan.conflict.drained" in enUS || "dayplan.conflict.drained" in ptBR).toBe(false);
  });

  it("has a generic message for a code the app does not know, never one built from the code", () => {
    expect(conflictMessageKey("unknown")).toBe("dayplan.conflict.unknown");
    expect(conflictMessageKey("something_new")).toBe("dayplan.conflict.unknown");
    expect(conflictMessageKey("toString")).toBe("dayplan.conflict.unknown");
    // A code of the removed Swap routes is just unknown now.
    expect(conflictMessageKey("swap_stale")).toBe("dayplan.conflict.unknown");
  });
});

describe("ACTION_FAILURE_KEY", () => {
  it("has a message in both languages for each failure kind", () => {
    for (const key of Object.values(ACTION_FAILURE_KEY)) expect(both(key)).toBe(true);
    expect(Object.keys(ACTION_FAILURE_KEY).sort()).toEqual(["error", "none", "not-signed-in", "offline"]);
  });
});

describe("recordFailureKey", () => {
  it.each([
    [{ kind: "conflict", code: "already_recorded" }, "dayplan.conflict.already_recorded"],
    [{ kind: "conflict", code: "before_last_completion" }, "dayplan.conflict.before_last_completion"],
    [{ kind: "conflict", code: "already_done" }, "dayplan.conflict.already_done"],
    [{ kind: "invalid", code: "not_a_resident" }, "dayplan.markDone.invalid"],
    [{ kind: "invalid", code: "wrong_resident_count" }, "dayplan.markDone.invalid"],
    [{ kind: "none" }, "dayplan.action.failed.error"],
    [{ kind: "offline" }, "dayplan.action.failed.offline"],
    [{ kind: "error" }, "dayplan.action.failed.error"],
    [{ kind: "not-signed-in" }, "dayplan.notSignedIn"],
  ] as const)("says %j with %s, in both languages", (result, key) => {
    expect(recordFailureKey(result)).toBe(key);
    expect(both(key)).toBe(true);
  });
});
