import { it } from "vitest";
import { CategoryTag } from "./category-tag";
import { ShareBar } from "./share-bar";

// Lives here, not in components/, because core never imports finance (layers.test.ts).
export function requiredProps() {
  // @ts-expect-error a CategoryTag needs a label
  <CategoryTag category="housing" />;
  // @ts-expect-error a ShareBar needs a label
  <ShareBar segments={[]} />;
}

it("is checked by tsc, not at runtime", () => {});
