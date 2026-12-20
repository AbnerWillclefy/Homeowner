import { describe, expect, it, vi } from "vitest";
import type { Home, HomeSettings } from "../api/api";
import type { ChoreWire } from "../../chores/api/api";
import type { ReviewItem } from "../../catalog/logic/review";
import { emptyForm } from "../../chores/logic/form";
import { createHomeSubmitter, type CreateStatus } from "./createHomeSubmit";
import type { CreateOutcome } from "./createOrLoad";

const home = { timezone: "Europe/Lisbon", allocationTime: "07:00" } as Home;
const item: ReviewItem = { key: 7, catalogId: "dishes", instance: null, checked: true, existing: false, form: emptyForm() };

function setup(outcome: CreateOutcome, items: ReviewItem[] = [item]) {
  const create = vi.fn(() => Promise.resolve(outcome));
  const statuses: CreateStatus[] = [];
  const onSaved = vi.fn();
  const onRecovered = vi.fn();
  const onInvalid = vi.fn();
  const submit = createHomeSubmitter({
    create,
    getSettings: () => ({ timezone: "Europe/Lisbon", allocationTime: "07:00" }),
    getItems: () => items,
    onStatus: (status) => statuses.push(status),
    onInvalid,
    onSaved,
    onRecovered,
  });
  return { create, statuses, onSaved, onRecovered, onInvalid, submit };
}

describe("create home submit", () => {
  it("creates one Home for a double click in the same tick", async () => {
    const { create, onSaved, submit } = setup({ kind: "ok", home });
    await Promise.all([submit(), submit()]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("returns to normal after a failure so the retry sends again", async () => {
    const { create, statuses, submit } = setup({ kind: "offline" });
    await submit();
    expect(statuses.at(-1)).toEqual({ kind: "failed", reason: "offline" });
    await submit();
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("says the reviewed Chores were dropped when the person already had a Home", async () => {
    const { onRecovered, submit } = setup({ kind: "recovered", home });
    await submit();
    expect(onRecovered).toHaveBeenCalledWith(home, true);
  });

  it("splits the API's field errors between the Home and the reviewed Chores", async () => {
    const { onInvalid, statuses, submit } = setup({
      kind: "invalid",
      fields: { timezone: "unknown", "chores.0.name": "required" },
    });
    await submit();
    expect(statuses.at(-1)).toEqual({ kind: "idle" });
    expect(onInvalid).toHaveBeenCalledWith({
      settings: { timezone: "unknown" },
      byItem: { 7: { name: "required" } },
      tooMany: false,
    });
  });

  it("sends only the checked items, and a refusal lands on the item at that position among them", async () => {
    const [a, b, c] = [{ ...item, key: 1, checked: false }, { ...item, key: 2 }, { ...item, key: 3 }];
    const { create, onInvalid, submit } = setup({ kind: "invalid", fields: { "chores.0.name": "required" } }, [a, b, c]);
    await submit();
    expect((create.mock.calls as unknown as [HomeSettings, ChoreWire[]][])[0]![1]).toHaveLength(2);
    expect(onInvalid).toHaveBeenCalledWith({ settings: {}, byItem: { 2: { name: "required" } }, tooMany: false });
  });

  it("says the reviewed Chores were not dropped when none was checked", async () => {
    const { onRecovered, submit } = setup({ kind: "recovered", home }, [{ ...item, checked: false }]);
    await submit();
    expect(onRecovered).toHaveBeenCalledWith(home, false);
  });
});
