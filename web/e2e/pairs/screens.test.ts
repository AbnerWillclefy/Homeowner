import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OPENERS } from "./openers";
import { AXE_EXEMPT, captionOf, changedArtboards, MAX_AXE_EXEMPT, MAX_EXEMPT, OVERFLOW_EXEMPT, SCREENS, STATES, type Screen } from "./screens";

const ARTBOARD_DIR = new URL("../../../docs/design/homeowner/", import.meta.url);
const DOMAINS_DIR = new URL("../../src/domains/", import.meta.url);
const files = readdirSync(ARTBOARD_DIR).filter((f) => f.endsWith(".dc.html")).map((f) => f.replace(/\.dc\.html$/, ""));
const screens = Object.entries(SCREENS).flatMap(([name, entry]) => ("domains" in entry ? [{ name, ...entry }] : []));

describe("the artboard mapping", () => {
  it("covers every artboard file, and names only files that exist", () => {
    expect(files).toHaveLength(59);
    expect(Object.keys(SCREENS).sort()).toEqual([...files].sort());
  });

  it("gives every state an opener, and uses only known states", () => {
    expect(Object.keys(OPENERS).sort()).toEqual([...STATES].sort());
    const used = screens.flatMap((s) => [...(s.state ? [s.state] : []), ...Object.values(s.views ?? {}).flatMap((v) => (v.state ? [v.state] : []))]);
    expect(used.length).toBeGreaterThan(0);
    for (const state of used) expect(STATES).toContain(state);
  });

  it("shoots the Home step without the Catalog and the reminders step as an iPhone Safari tab", () => {
    expect(SCREENS["OnboardHome"]).toMatchObject({ domains: ["onboarding", "home"] });
    expect(SCREENS["OnboardReminders"]).toMatchObject({ userAgent: expect.stringContaining("iPhone") });
  });

  it("shoots the edit Sheets and their Toast from the Histórico on Lar", () => {
    for (const name of ["EditCompletionSheet", "EditCompletionPair", "HistoryToast"]) {
      expect(SCREENS[name], name).toMatchObject({ path: "/home", domains: ["residents", "home"], state: expect.any(String) });
    }
  });

  it("shoots each view of an artboard that the artboard declares, so a renamed view cannot be shot as the default", () => {
    const withViews = screens.filter((s) => s.views);
    expect(withViews.map((s) => s.name)).toEqual(["Main", "TodayInsight", "TaskSheet", "TierSheet", "VoiceSheet", "CatalogQuestions", "CatalogReview", "HomeSettings", "Me", "MeInsights", "Ranking", "NicknameEdit", "NoHome", "JoinInvite", "RankUp"]);
    for (const s of withViews.filter((v) => !["HomeSettings", "Me", "RankUp"].includes(v.name))) {
      const source = readFileSync(new URL(`${s.name}.dc.html`, ARTBOARD_DIR), "utf8");
      const declared = JSON.parse(/data-props='([^']*)'/.exec(source)![1]!).view.options as string[];
      const byView = Object.entries(s.views!).filter(([, v]) => !v.props);
      expect(byView.length, s.name).toBeGreaterThan(0);
      for (const [view] of byView) expect(declared, `${s.name}: ${view}`).toContain(view);
    }
  });

  it("shoots Main's tier chip in each state by the artboard's chip prop", () => {
    const source = readFileSync(new URL("Main.dc.html", ARTBOARD_DIR), "utf8");
    const chip = JSON.parse(/data-props='([^']*)'/.exec(source)![1]!).chip.options as string[];
    const views = Object.values((SCREENS["Main"] as Screen).views!).flatMap((v) => (v.props ? [v.props] : []));
    expect(views.sort()).toEqual(chip.filter((c) => c !== "normal").map((c) => `chip=${c}`).sort());
  });

  it("shoots the Home settings' time zone step in each state by the artboard's zone prop", () => {
    const source = readFileSync(new URL("HomeSettings.dc.html", ARTBOARD_DIR), "utf8");
    const zone = JSON.parse(/data-props='([^']*)'/.exec(source)![1]!).zone.options as string[];
    const views = Object.values((SCREENS["HomeSettings"] as Screen).views!).map((v) => v.props);
    expect(views).toEqual(zone.filter((z) => z !== "closed").map((z) => `zone=${z}`));
  });

  it("shoots Me a second time with the artboard's voiceConfirm prop on", () => {
    const source = readFileSync(new URL("Me.dc.html", ARTBOARD_DIR), "utf8");
    expect(Object.keys(JSON.parse(/data-props='([^']*)'/.exec(source)![1]!)), "Me declares voiceConfirm").toContain("voiceConfirm");
    expect((SCREENS["Me"] as Screen).views).toMatchObject({ "voice-confirm-on": { props: "voiceConfirm=true", state: "me-voice-confirm" } });
  });

  it("gives every Sheet artboard a state with an opener", () => {
    const sheets = ["TaskSheet", "BaselineSheet", "PreferencesSheet", "RestrictionsSheet", "AppearanceSheet", "AccountSheet", "HomeSettings", "InviteSheet"];
    for (const name of sheets) {
      const entry = SCREENS[name];
      const state = entry && "state" in entry ? entry.state : undefined;
      expect(state, name).toBeDefined();
      expect(OPENERS[state!], name).toBeTypeOf("function");
    }
  });

  it("names only domain folders that exist", () => {
    expect(screens.length).toBeGreaterThan(0);
    for (const s of screens) {
      expect(s.domains.length, s.name).toBeGreaterThan(0);
      for (const d of s.domains) expect(existsSync(new URL(`${d}/`, DOMAINS_DIR)), `${s.name}: ${d}`).toBe(true);
    }
  });

  it("gives every artboard that has no screen a reason", () => {
    const reasons = Object.values(SCREENS).flatMap((e) => ("none" in e ? [e.none] : []));
    expect(reasons.length).toBeGreaterThan(0);
    for (const reason of reasons) expect(reason.length).toBeGreaterThan(10);
  });
});

describe("changedArtboards", () => {
  it("selects the screens of each changed domain", () => {
    const picked = changedArtboards(["web/src/domains/ranks/components/RankButton.tsx"]);
    expect(picked).toContain("TierSheet");
    expect(picked).toContain("Main");
    expect(picked).not.toContain("Chores");
    expect(changedArtboards(["web/src/domains/chores/api/api.ts", "web/src/domains/ranks/x.ts"])).toEqual(expect.arrayContaining(["Chores", "ChoreSheet", "TierSheet"]));
  });

  it("shoots the four tabs for an app frame change alone", () => {
    expect(changedArtboards(["web/src/app/components/Shell.tsx"])).toEqual(["Chores", "Home", "Main", "Me"]);
  });

  it("leaves the tabs out when the frame change comes with a domain's screens", () => {
    expect(changedArtboards(["web/src/app/logic/routes.ts", "web/src/domains/push/x.ts"])).toEqual(["Me", "OnboardReminders"]);
  });

  it("shoots Main when only shared code changed", () => {
    for (const file of ["web/src/shared/ui/Button.tsx", "web/index.html", "web/public/icon.svg"]) expect(changedArtboards([file]), file).toEqual(["Main"]);
  });

  it("shoots every screen when the base styles changed", () => {
    expect(changedArtboards(["web/src/index.css"])).toEqual(screens.map((s) => s.name).sort());
    expect(screens.length).toBeGreaterThan(1);
  });

  it("ignores test files and the service worker", () => {
    expect(changedArtboards(["web/src/domains/chores/components/ChoreForm.test.tsx", "web/src/sw.ts", "web/src/swHelpers.ts"])).toEqual(["Main"]);
  });
});

describe("the overflow exemptions", () => {
  it("only shrink: at most the recorded count, and each names an artboard", () => {
    expect(OVERFLOW_EXEMPT.size).toBeLessThanOrEqual(MAX_EXEMPT);
    for (const name of OVERFLOW_EXEMPT) expect(Object.keys(SCREENS)).toContain(name);
  });
});

describe("the axe exemptions", () => {
  it("only shrink: at most the recorded count, and each names an artboard", () => {
    expect(AXE_EXEMPT.size).toBeLessThanOrEqual(MAX_AXE_EXEMPT);
    for (const name of AXE_EXEMPT) expect(Object.keys(SCREENS)).toContain(name);
  });
});

describe("captionOf", () => {
  it("names the data and the state, and leaves the defaults out", () => {
    expect(captionOf(SCREENS["HistoryEmpty"] as Screen)).toBe("data=no-history · state=home-history");
    expect(captionOf(SCREENS["Main"] as Screen)).toBe("default");
    expect(captionOf(SCREENS["TaskSheet"] as Screen)).toBe("state=task");
    expect(captionOf({ path: "/", domains: [], data: "default" })).toBe("default");
    expect(captionOf(SCREENS["VoiceSheet"] as Screen)).toBe("state=voice · view=listening");
  });

  it("gives every screen a caption", () => {
    expect(screens.length).toBeGreaterThan(0);
    for (const s of screens) expect(captionOf(s), s.name).not.toBe("");
  });
});
