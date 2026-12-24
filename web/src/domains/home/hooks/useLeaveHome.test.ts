// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithQueryClient, type Rendered } from "../../../shared/query/testing";

const leaveHome = vi.fn<(homeId: string) => Promise<{ kind: string }>>();
vi.mock("../api/api", () => ({ leaveHome }));
const show = vi.fn();
vi.mock("../../../shared/ui/useToast", () => ({ useToast: () => ({ show }) }));

const { useLeaveHome } = await import("./useLeaveHome");

const onLeft = vi.fn();
const onMoved = vi.fn();
let leave: ReturnType<typeof useLeaveHome>;
function Probe() {
  leave = useLeaveHome("h1", onLeft, onMoved);
  return null;
}

describe("useLeaveHome", () => {
  let view: Rendered;
  afterEach(() => view.unmount());

  it("after a move elsewhere closes the Dialog, says nothing changed and does not report a leave", async () => {
    leaveHome.mockResolvedValue({ kind: "moved" });
    view = renderWithQueryClient(createElement(Probe));
    act(() => leave.open());
    await act(async () => void leave.confirm());
    expect(leaveHome).toHaveBeenCalledWith("h1");
    expect(leave.state.kind).toBe("closed");
    expect(show).toHaveBeenCalledWith({ messageKey: "home.moved", tone: "error" });
    expect(onMoved).toHaveBeenCalledOnce();
    expect(onLeft).not.toHaveBeenCalled();
  });
});
