import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./lib/contrast";

// Paths are relative to bedrock/, the vitest root (import.meta.url is not a file URL under jsdom).
const css = readFileSync("src/tokens.css", "utf8");
const spec = readFileSync("../docs/design/bedrock/tokens.css", "utf8");
// shortcut: chore-* checked from tokens.json, drop once the canvas generates them into tokens.css
const json = JSON.parse(readFileSync("../docs/design/bedrock/tokens.json", "utf8")) as {
  color: { tokens: { name: string; value: Record<"dark" | "light", string> }[] };
};
const choreSpec = json.color.tokens.filter((t) => t.name.startsWith("chore-"));
// tier-* come from docs/design/homeowner/tier.css (#1161), not the Bedrock spec: tested below.
const notChore = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([n]) => !n.startsWith("chore-") && !n.startsWith("tier-")));

/** The `--name: value` declarations of the block that starts with `selector`, keyed without `--`. */
function block(selector: string, source: string = css): Record<string, string> {
  const start = source.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`No ${selector} block`);
  const end = source.indexOf("\n}", start);
  const out: Record<string, string> = {};
  for (const m of source.slice(start, end).matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

const primitives = block(":root");

/** Colours of a theme as hex, following `var(--x)` to a primitive or to another token of the same theme. Skips rgba (the scrim). */
function theme(selector: string): Record<string, string> {
  const raw = block(selector);
  const resolve = (value: string, depth = 0): string | undefined => {
    const ref = value.match(/^var\(--([a-z0-9-]+)\)$/);
    if (!ref) return value;
    const next = raw[ref[1]!] ?? primitives[ref[1]!];
    return next && depth < 4 ? resolve(next, depth + 1) : undefined;
  };
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(raw)) {
    const hex = resolve(value);
    if (hex && /^#[0-9a-fA-F]{3,6}$/.test(hex)) out[name] = hex;
  }
  return out;
}

const themes = { dark: theme('[data-theme="dark"]'), light: theme('[data-theme="light"]') };
const cats = Object.keys(themes.dark).filter((n) => n.startsWith("cat-") && !n.endsWith("-soft"));
const chores = Object.keys(themes.dark).filter((n) => n.startsWith("chore-") && !n.endsWith("-soft"));
const tiers = Object.keys(themes.dark).filter((n) => n.startsWith("tier-"));
const surfaces = ["bg", "surface", "surface-raised", "surface-sunken", "surface-hover"];

// [foreground, background, minimum ratio]
const pairs: [string, string, number][] = [
  ...["text", "text-muted"].flatMap((fg) => surfaces.map((bg): [string, string, number] => [fg, bg, 4.5])),
  ...["brand", "brand-hover", "positive"].map((bg): [string, string, number] => ["on-brand", bg, 4.5]),
  ["on-danger", "danger", 4.5],
  ["on-hero", "hero", 4.5],
  ["on-hero-muted", "hero", 4.5],
  ["brand", "surface", 4.5],
  ["brand", "brand-soft", 4.5],
  ...["positive", "warning", "danger"].flatMap((c): [string, string, number][] => [
    [c, "surface", 4.5],
    [c, `${c}-soft`, 4.5],
  ]),
  ["bg", "text", 4.5],
  ...cats.map((c): [string, string, number] => [c, "surface", 4.5]),
  ...chores.map((c): [string, string, number] => [c, "surface", 4.5]),
  // The chip sits on surface, the frame badge on bg, the sheet on surface-raised; light bronze and platinum are just under 4.5:1 on the sunken wash, which no tier is drawn on.
  ...tiers.flatMap((c) => ["bg", "surface", "surface-raised"].map((bg): [string, string, number] => [c, bg, 4.5])),
  ...surfaces.map((bg): [string, string, number] => ["focus", bg, 3]),
  ["border-strong", "surface-sunken", 3],
  ["border-strong", "surface", 3],
  ["border-strong", "surface-raised", 3],
  ["danger", "surface-raised", 4.5],
  ["hero-line", "hero", 3],
  ...cats.map((c): [string, string, number] => [c, `${c}-soft`, 3]),
  ...chores.map((c): [string, string, number] => [c, `${c}-soft`, 3]),
  ...["brand", "warning", "danger"].map((c): [string, string, number] => [c, "surface-sunken", 3]),
  ...["entry-accent"].flatMap((c): [string, string, number][] => [
    ["on-entry-accent", c, 4.5],
    [c, "surface", 4.5],
    [c, "entry-accent-soft", 4.5],
  ]),
  ["chart-bar", "surface", 3],
  ["text", "chart-bar", 3],
];

describe("tokens.css", () => {
  it("declares every custom property of the spec", () => {
    const names = (src: string) => [...src.matchAll(/^\s+(--[a-z0-9-]+):/gm)].map((m) => m[1]!);
    const ours = new Set(names(css));
    expect(names(spec).filter((n) => !ours.has(n))).toEqual([]);
  });

  // Values, not just names: a spec fix must be re-copied into src/tokens.css.
  it.each([':root, [data-theme="dark"]', '[data-theme="light"]'])("%s matches the spec", (sel) => {
    expect(notChore(block(sel))).toEqual(block(sel, spec));
  });

  describe("chore-*", () => {
    it("the spec has 10 Categories, each with a -soft pair, and so do we", () => {
      expect(choreSpec).toHaveLength(20);
      expect(chores).toHaveLength(10);
    });

    it.each(["dark", "light"] as const)("every %s value in tokens.json is declared, and nothing else", (name) => {
      const declared = Object.fromEntries(Object.entries(themes[name]).filter(([n]) => n.startsWith("chore-")));
      expect(declared).toEqual(Object.fromEntries(choreSpec.map((t) => [t.name, t.value[name]])));
    });

    it("maps each one into Tailwind", () => {
      for (const t of choreSpec) expect(css).toContain(`--color-${t.name}: var(--${t.name});`);
    });
  });

  describe("tier-*", () => {
    it("has the five tiers in both themes, each mapped into Tailwind", () => {
      expect(tiers).toEqual(["tier-bronze", "tier-silver", "tier-gold", "tier-platinum", "tier-diamond"]);
      expect(Object.keys(themes.light).filter((n) => n.startsWith("tier-"))).toEqual(tiers);
      for (const t of tiers) expect(css).toContain(`--color-${t}: var(--${t});`);
    });

    it("matches tier.css, the artboards' local values", () => {
      const art = readFileSync("../docs/design/homeowner/tier.css", "utf8");
      const values = (re: RegExp) => Object.fromEntries([...art.match(re)![0].matchAll(/--(tier-[a-z]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
      const pick = (name: "dark" | "light") => Object.fromEntries(tiers.map((n) => [n, themes[name][n]]));
      expect(pick("dark")).toEqual(values(/:root, \.hm-phone[^{]*\{[^}]*\}/));
      expect(pick("light")).toEqual(values(/\.hm-phone\[data-theme="light"\] \{[^}]*\}/));
    });
  });

  it("primitives match the spec, bar what moved to @theme static", () => {
    const moved = /^(radius-|ease-|font-sans$)/;
    const want = Object.fromEntries(Object.entries(block(":root", spec)).filter(([n]) => !moved.test(n)));
    expect(primitives).toEqual(want);
  });

  it("puts dark on :root and light under data-theme=light", () => {
    expect(css).toContain(':root, [data-theme="dark"] {');
    expect(css.indexOf('[data-theme="light"] {')).toBeGreaterThan(css.indexOf('[data-theme="dark"] {'));
  });

  it("the contrast helper matches known ratios", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#777777")).toBe(1);
  });

  for (const name of ["dark", "light"] as const) {
    describe(name, () => {
      for (const [fg, bg, min] of pairs) {
        // Spec defect (raised on the pull request): light border-strong on surface-sunken is 2.63:1.
        // it.fails keeps the bar at 3:1 and turns red once src/tokens.css is re-copied from the fixed spec, so this entry gets deleted.
        const run = name === "light" && fg === "border-strong" && bg === "surface-sunken" ? it.fails : it;
        run(`${fg} on ${bg} is at least ${min}:1`, () => {
          const t = themes[name];
          expect(t[fg], `${fg} missing`).toBeDefined();
          expect(t[bg], `${bg} missing`).toBeDefined();
          expect(contrastRatio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(min);
        });
      }
    });
  }

  describe("entry tokens", () => {
    it.each(["dark", "light"] as const)("default to the brand colours in %s", (name) => {
      const t = themes[name];
      expect([t["entry-accent"], t["entry-accent-soft"], t["on-entry-accent"]]).toEqual([t.brand, t["brand-soft"], t["on-brand"]]);
    });

    // The override of the showcase (.entry-blue), read from showcase.css so a failing colour there fails here.
    const showcase = readFileSync("showcase/showcase.css", "utf8");
    const dark = block(".entry-blue", showcase);
    const overrides = { dark, light: { ...dark, ...block('[data-theme="light"] .entry-blue', showcase) } };
    it.each(["dark", "light"] as const)("an overridden accent passes AA in %s", (name) => {
      const t = themes[name];
      const hex = (token: string) => {
        const ref = overrides[name][token]!.match(/^var\(--([a-z0-9-]+)\)$/)![1]!;
        return primitives[ref] ?? t[ref]!;
      };
      expect(contrastRatio(hex("entry-accent"), t.surface!)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(hex("on-entry-accent"), hex("entry-accent"))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(hex("entry-accent"), hex("entry-accent-soft"))).toBeGreaterThanOrEqual(4.5);
    });
  });
});
