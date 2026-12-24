import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, TestInfo } from "@playwright/test";

/** What a project of playwright.mutation.config.ts asks of each test. Absent in every other run. */
export interface Mutation {
  /** The mutant switched on, or none in the control run. */
  mutant?: string;
  /** Holds one file for each mutant a test already failed on, across workers. */
  killed?: string;
}

/**
 * With a mutant: switches it on, and skips the test once another one failed on it. Without: annotates the test with
 * the mutants its pages reached. A page load starts the app's memory again, so the counts wait in sessionStorage.
 */
export async function mutationFixture({ context }: { context: BrowserContext }, use: () => Promise<void>, testInfo: TestInfo) {
  const mutation: Mutation | undefined = testInfo.project.metadata.mutation;
  if (!mutation) return use();
  const marker = mutation.mutant && join(mutation.killed!, mutation.mutant);
  testInfo.skip(Boolean(marker) && existsSync(marker!), "an earlier test failed on this mutant");

  await context.addInitScript((activeMutant) => {
    const saved = sessionStorage.getItem("mutantCoverage");
    const stryker = { activeMutant, mutantCoverage: saved ? JSON.parse(saved) : undefined };
    Object.assign(window, { __stryker__: stryker });
    if (!activeMutant) addEventListener("pagehide", () => stryker.mutantCoverage && sessionStorage.setItem("mutantCoverage", JSON.stringify(stryker.mutantCoverage)));
  }, mutation.mutant);
  await use();

  if (marker) {
    if (testInfo.status !== testInfo.expectedStatus && testInfo.status !== "skipped") writeFileSync(marker, testInfo.title);
    return;
  }
  const reached = new Set<string>();
  for (const page of context.pages()) {
    // `static` holds everything: the app sets no current test id.
    const ids = await page.evaluate(() => Object.keys((window as { __stryker__?: { mutantCoverage?: { static: object } } }).__stryker__?.mutantCoverage?.static ?? {}));
    for (const id of ids) reached.add(id);
  }
  testInfo.annotations.push({ type: "reached", description: [...reached].join(",") });
}
