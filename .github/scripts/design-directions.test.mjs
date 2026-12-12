import assert from "node:assert/strict";
import { test } from "node:test";
import { directionFiles, pngName } from "./design-directions.mjs";

test("a direction file is published as a PNG of the same name", () => {
  assert.equal(pngName("direction-a.dc.html"), "direction-a.png");
});

test("only .dc.html files are directions, in name order", () => {
  assert.deepEqual(directionFiles(["b.dc.html", "home.css", "a.dc.html", "notes.md"]), ["a.dc.html", "b.dc.html"]);
});
