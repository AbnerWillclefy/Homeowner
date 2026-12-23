// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderWithQueryClient, type Rendered } from "../../shared/query/testing";

vi.mock("./SessionProvider", () => ({ useSession: () => ({ after: "already-here" }) }));
vi.mock("../../shared/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("../../shared/ui/PageLoading", () => ({ PageLoading: ({ children }: { children: unknown }) => children }));
vi.mock("../../domains/home/components/HomeGate", () => ({ HomeGate: () => null }));
vi.mock("../../domains/home/components/HomeDay", () => ({ HomeDay: () => null }));

const { TodayPage } = await import("./pages");

describe("Today", () => {
  let view: Rendered;
  afterEach(() => view.unmount());

  it("draws no notice of its own, whatever the session still holds", () => {
    view = renderWithQueryClient(createElement(TodayPage));
    expect(view.container.textContent).toBe("");
  });
});
