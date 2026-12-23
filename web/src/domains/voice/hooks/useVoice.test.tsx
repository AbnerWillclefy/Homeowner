// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { interpret } from "../api/api";
import { useVoice, type Voice } from "./useVoice";

vi.mock("../../../app/components/ShellContext", () => ({
  useShell: () => ({ home: { state: { kind: "ready", home: { timezone: "America/Sao_Paulo" } } } }),
}));
vi.mock("../../../shared/i18n", () => ({ useI18n: () => ({ locale: "en-US" }) }));
vi.mock("../../../shared/undo/useUndoable", () => ({ useUndoFlush: () => async () => {} }));
vi.mock("../logic/speech", () => ({
  recognitionCtor: () => class {},
  listenOnce: async () => ({ kind: "transcript", text: "I did the dishes" }),
}));
vi.mock("../api/api", () => ({
  getVoiceAllowance: async () => ({ kind: "error" }),
  interpret: vi.fn(async () => ({ kind: "limit" })),
}));
vi.mock("../../residents/api/queries", () => ({ residentsKey: ["r"], residentsQuery: { queryKey: ["r"], queryFn: async () => [] } }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let voice: Voice;
function Harness() {
  voice = useVoice();
  return null;
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // 23:00 on the 15th in the Home's zone, already the 16th in UTC.
  vi.setSystemTime(new Date("2030-01-16T02:00:00Z"));
  root = createRoot(document.createElement("div"));
  act(() => root.render(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(Harness))));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

const open = () => act(async () => voice.open());

describe("useVoice and the daily limit", () => {
  it("stays refused for the rest of the Home's day and listens again the next one", async () => {
    await open();
    await vi.waitFor(() => expect(voice.state).toEqual({ kind: "message", message: "limit" }));
    await open();
    expect(interpret).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date("2030-01-16T03:00:00Z"));
    await open();
    await vi.waitFor(() => expect(interpret).toHaveBeenCalledTimes(2));
  });
});
