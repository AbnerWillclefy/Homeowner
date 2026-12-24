import { describe, expect, it } from "vitest";
import { awayCaption, isAwayNow } from "./awayDates";

describe("awayCaption", () => {
  const t = (key: string, p?: Record<string, string | number>) => `${key}|${p?.start ?? ""}|${p?.end ?? ""}`;
  const caption = (away: { startsOn: string; endsOn: string } | null) => awayCaption(away, "2026-12-01", t as never, "pt-BR");

  it("none, scheduled and running", () => {
    expect(caption(null)).toBe("away.row.none||");
    expect(caption({ startsOn: "2026-12-02", endsOn: "2026-12-12" })).toBe("away.upcoming|02/12|12/12");
    expect(caption({ startsOn: "2026-11-28", endsOn: "2026-12-12" })).toBe("away.current||12/12");
  });

  it("writes day then month in pt-BR and month then day in English", () => {
    const away = { startsOn: "2026-12-02", endsOn: "2026-12-12" };
    const en = (_key: string, p?: Record<string, string | number>) => `${p?.start}`;
    expect(awayCaption(away, "2026-12-01", en as never, "en-US")).toBe("12/02");
    expect(awayCaption(away, "2026-12-01", en as never, "pt-BR")).toBe("02/12");
  });

  it("a period starting today is running", () => {
    expect(isAwayNow({ startsOn: "2026-12-01" }, "2026-12-01")).toBe(true);
    expect(isAwayNow({ startsOn: "2026-12-02" }, "2026-12-01")).toBe(false);
  });
});
