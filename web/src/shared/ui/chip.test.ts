import { expect, it } from "vitest";
import { CHIP } from "./chip";

it("rings a chip inside its own box, which a sideways strip does not cut", () => {
  expect(CHIP).toContain("focus-visible:-outline-offset-2");
});
