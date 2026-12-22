/**
 * The mutation check (docs/development.md, "Mutation check").
 * @type {import("@stryker-mutator/api/core").PartialStrykerOptions}
 */
export default {
  testRunner: "vitest",
  vitest: { configFile: "vitest.config.ts" },
  // The copy Stryker makes otherwise breaks on TypeScript 7, and leaves out ../shared and ../bedrock.
  inPlace: true,
  reporters: ["json", "clear-text"],
  // A mutant in code that runs on import would rerun the whole suite.
  ignoreStatic: true,
  // In TSX it mutates every className, i18n key and test id.
  mutator: { excludedMutations: ["StringLiteral"] },
};
