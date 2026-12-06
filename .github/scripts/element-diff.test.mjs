import assert from "node:assert/strict";
import { test } from "node:test";
import { diffElements } from "./element-diff.mjs";

// A page of stacked elements: each `[key, height, text]` sits 8px below the previous one.
const page = (rows, { jitter = 0 } = {}) => {
  let bottom = 0;
  return rows.map(([key, height, text = key], i) => {
    const top = bottom + (i ? 8 : 0);
    bottom = top + height;
    return { key, text, x: 16 + jitter, top: top + jitter, width: 300 + jitter, height: height + jitter, gap: i ? 8 + jitter : null };
  });
};
const base = [["h1", 24], ["p", 20], ["button", 40], ["p:foot", 16], ["a", 16]];
const keys = (list) => list.map((e) => e.key);

const cases = [
  { name: "a line moved down marks one element", after: page([["h1", 24], ["p", 20], ["button", 40], ["p:foot", 16], ["a", 16]]).map((e, i) => (i === 2 ? { ...e, gap: e.gap + 30, top: e.top + 30 } : i > 2 ? { ...e, top: e.top + 30 } : e)), changed: ["button"], added: [], removed: [] },
  { name: "a text change that wraps shifts the rest and marks one", after: page([["h1", 24], ["p", 40, "a longer text"], ["button", 40], ["p:foot", 16], ["a", 16]]), changed: ["p"], added: [], removed: [] },
  { name: "a text change at the same size marks one", after: page([["h1", 24], ["p", 20, "other words"], ["button", 40], ["p:foot", 16], ["a", 16]]), changed: ["p"], added: [], removed: [] },
  { name: "an insertion marks only the inserted element", after: page([["h1", 24], ["p", 20], ["div", 50], ["button", 40], ["p:foot", 16], ["a", 16]]), changed: [], added: ["div"], removed: [] },
  { name: "a removal marks only the removed element", after: page([["h1", 24], ["p", 20], ["p:foot", 16], ["a", 16]]), changed: [], added: [], removed: ["button"] },
  { name: "identical pages with sub-pixel jitter mark nothing (fails without the 1px tolerance)", after: page(base, { jitter: 1 }), changed: [], added: [], removed: [] },
];

for (const { name, after, changed, added, removed } of cases) {
  test(name, () => {
    const out = diffElements(page(base), after);
    assert.deepEqual(keys(out.changed.map((c) => c.after)), changed);
    assert.deepEqual(keys(out.added), added);
    assert.deepEqual(keys(out.removed), removed);
  });
}

test("a change beyond the tolerance of 1px is marked, whatever the property", () => {
  for (const prop of ["x", "width", "height", "gap"]) {
    const after = page(base).map((e, i) => (i === 1 ? { ...e, [prop]: e[prop] + 1.5 } : e));
    assert.deepEqual(keys(diffElements(page(base), after).changed.map((c) => c.after)), ["p"], prop);
  }
});

test("an empty page against a page adds all of it", () => {
  assert.equal(diffElements([], page(base)).added.length, base.length);
  assert.equal(diffElements(page(base), []).removed.length, base.length);
});
