/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "@babel/parser";
import { expect, it } from "vitest";

// The same guard is in web/src/aria-label.test.ts and bedrock/src/aria-label.test.ts.
const src = import.meta.dirname;

function unnamed(file: string): string[] {
  const found: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const n = node as { type?: string; name?: { name?: unknown }; attributes?: { name?: { name?: unknown } }[]; loc?: { start: { line: number } } };
    if (n.type === "JSXOpeningElement") {
      const tag = String(n.name?.name);
      const has = (attr: string) => n.attributes!.some((a) => a.name?.name === attr);
      // Card is a plain div that takes any attribute.
      if (["span", "div", "p", "td", "Card"].includes(tag) && has("aria-label") && !has("role"))
        found.push(`${file}:${n.loc!.start.line} <${tag}> has aria-label and no role; use sr-only text`);
    }
    Object.values(node).forEach(walk);
  };
  walk(parse(readFileSync(resolve(src, file), "utf8"), { sourceType: "module", plugins: ["jsx", "typescript"] }));
  return found;
}

it("no span, div, p, td or Card has aria-label and no role", () => {
  const files = readdirSync(src, { recursive: true, encoding: "utf8" })
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"));
  expect(files).toContain("domains/pantry/components/AddReceiptSheet.tsx");
  expect(files.flatMap(unnamed)).toEqual([]);
});
