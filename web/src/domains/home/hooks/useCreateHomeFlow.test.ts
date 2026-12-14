// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeSettings } from "../api/api";
import type { ReviewItem } from "../../catalog/logic/review";
import { emptyForm } from "../../chores/logic/form";
import { I18nProvider } from "../../../shared/i18n";
import { useCreateHomeFlow } from "./useCreateHomeFlow";

vi.mock("../logic/createOrLoad", () => ({
  createOrLoad: () => Promise.resolve({ kind: "invalid", fields: { "chores.0.name": "required" } }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item: ReviewItem = { key: 5, catalogId: "dishes", instance: null, checked: true, form: emptyForm() };
const settings = { timezone: "Europe/Lisbon", allocationTime: "07:00" } as HomeSettings;

describe("useCreateHomeFlow", () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

  it("drops the item-errors summary once the refused Chore is unchecked", async () => {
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
    expect(flow.hasItemErrors).toBe(true);
    act(() => flow.changeItems([{ ...item, checked: false }]));
    expect(flow.hasItemErrors).toBe(false);
  });
});
