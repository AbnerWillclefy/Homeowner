// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeSettings } from "../api/api";
import type { ReviewItem } from "../../catalog/logic/review";
import { emptyForm } from "../../chores/logic/form";
import { I18nProvider } from "../../../shared/i18n";
import { useCreateHomeFlow } from "./useCreateHomeFlow";

const createOrLoad = vi.hoisted(() => vi.fn());
vi.mock("../logic/createOrLoad", () => ({ createOrLoad }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item: ReviewItem = { key: 5, catalogId: "dishes", instance: null, checked: true, existing: false, form: emptyForm() };
const settings = { timezone: "Europe/Lisbon", allocationTime: "07:00" } as HomeSettings;

describe("useCreateHomeFlow", () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

  async function submitRefused(fields: Record<string, string>) {
    createOrLoad.mockResolvedValue({ kind: "invalid", fields });
    let flow!: ReturnType<typeof useCreateHomeFlow>;
    const Probe = () => {
      flow = useCreateHomeFlow(settings, { onSaved: () => {}, onRecovered: () => {} });
      return null;
    };
    const root = createRoot(document.createElement("div"));
    cleanups.push(() => act(() => root.unmount()));
    await act(async () => root.render(createElement(I18nProvider, null, createElement(Probe))));
    act(() => flow.changeItems([item]));
    await act(async () => flow.submit());
    return () => flow;
  }

  it("drops the item-errors summary once the refused Chore is unchecked", async () => {
    const flow = await submitRefused({ "chores.0.name": "required" });
    expect(flow().hasItemErrors).toBe(true);
    act(() => flow().changeItems([{ ...item, checked: false }]));
    expect(flow().hasItemErrors).toBe(false);
  });

  it("drops the too-many refusal once the list changes", async () => {
    const flow = await submitRefused({ chores: "too_many" });
    expect(flow().tooMany).toBe(true);
    expect(flow().hasItemErrors).toBe(true);
    act(() => flow().changeItems([{ ...item, checked: false }]));
    expect(flow().tooMany).toBe(false);
    expect(flow().hasItemErrors).toBe(false);
  });
});
