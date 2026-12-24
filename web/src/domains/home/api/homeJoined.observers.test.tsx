// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestQueryClient, renderWithQueryClient, type Rendered } from "../../../shared/query/testing";
import { undoHarness } from "../../../shared/undo/testing";
import { dayPlan } from "../../dayplan/testing/fixtures";
import { resident } from "../../residents/testing/fixtures";
import type { DayPlanResult } from "../../dayplan/api/api";
import type { ResidentsResult } from "../../residents/api/api";
import type { GetHomeResult } from "./api";

const getDayPlan = vi.fn<() => Promise<DayPlanResult>>();
const getResidents = vi.fn<() => Promise<ResidentsResult>>();
const getHome = vi.fn<() => Promise<GetHomeResult>>();
vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getHome: () => getHome(),
}));
vi.mock("../../dayplan/api/api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getDayPlan: () => getDayPlan(),
}));
vi.mock("../../residents/api/api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getResidents: () => getResidents(),
}));

const { homeJoined, homeKey } = await import("./queries");
const { useHome } = await import("../hooks/useHome");
const { onboardingKey } = await import("../../onboarding/api/queries");
const { dayPlanKey } = await import("../../dayplan/api/queries");
const { residentsKey } = await import("../../residents/api/queries");
const { useDayPlan } = await import("../../dayplan/hooks/useDayPlan");
const { useResidents } = await import("../../residents/hooks/useResidents");

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));

describe("joining a Home while the Shell's observers are mounted", () => {
  let rendered: Rendered | undefined;
  let day!: ReturnType<typeof useDayPlan>;
  let residents!: ReturnType<typeof useResidents>;
  const OLD_HOME = [resident("r1", "Ana")];
  const NEW_HOME = [resident("r9", "Bruna")];
  beforeEach(() => {
    getDayPlan.mockReset();
    getResidents.mockReset();
  });
  afterEach(() => rendered?.unmount());

  it("makes each observer read again and end ready with the new Home's data", async () => {
    const client = createTestQueryClient();
    client.setQueryData(dayPlanKey, dayPlan({ energy: 3 }));
    client.setQueryData(residentsKey, OLD_HOME);
    getDayPlan.mockResolvedValue({ kind: "ok", plan: dayPlan({ energy: 8 }) });
    getResidents.mockResolvedValue({ kind: "ok", date: "2030-01-15", residents: NEW_HOME });
    rendered = renderWithQueryClient(
      undoHarness().wrap(
        createElement(() => {
          day = useDayPlan();
          residents = useResidents(true);
          return null;
        }),
      ),
      client,
    );
    await settle();
    getDayPlan.mockClear();
    getResidents.mockClear();

    await act(() => homeJoined(client));
    await settle();

    expect(getDayPlan).toHaveBeenCalledTimes(1);
    expect(getResidents).toHaveBeenCalledTimes(1);
    expect(residents.state).toEqual({ kind: "ready", residents: NEW_HOME });
    expect(day.state).toMatchObject({ kind: "ready", plan: { energy: 8 } });
  });
});

describe("joining a Home while the old one is on screen", () => {
  const OLD = { id: "h1", name: "Casa A", timezone: "America/Sao_Paulo", allocationTime: "07:00" };
  const NEW = { ...OLD, id: "h2", name: "Casa B" };
  let rendered: Rendered | undefined;
  let home!: ReturnType<typeof useHome>;
  let answer!: (result: GetHomeResult) => void;
  const Observer = () => {
    home = useHome();
    return null;
  };
  beforeEach(() => {
    getHome.mockReset();
    getHome.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  });
  afterEach(() => rendered?.unmount());

  function seeded() {
    const client = createTestQueryClient();
    client.setQueryData(homeKey, OLD);
    client.setQueryData(onboardingKey, { step: "home", joined: false });
    return client;
  }

  it("shows no Home until the new one is read, and does not hold the onboarding reset back meanwhile", async () => {
    const client = seeded();
    rendered = renderWithQueryClient(createElement(Observer), client);
    await settle();
    expect(home.state).toEqual({ kind: "ready", home: OLD });

    let joined!: Promise<void>;
    await act(async () => {
      joined = homeJoined(client);
    });
    await settle();

    expect(home.state).toEqual({ kind: "loading" });
    expect(client.getQueryData(onboardingKey)).toBeUndefined();

    await act(async () => {
      answer({ kind: "ok", home: NEW });
      await joined;
    });
    await settle();
    expect(home.state).toEqual({ kind: "ready", home: NEW });
  });

  it("with no screen showing the Home, the next one to mount reads it and never gets the old one", async () => {
    const client = seeded();
    await homeJoined(client);
    expect(getHome).not.toHaveBeenCalled();

    rendered = renderWithQueryClient(createElement(Observer), client);
    await settle();

    expect(getHome).toHaveBeenCalledTimes(1);
    expect(home.state).toEqual({ kind: "loading" });
  });
});
