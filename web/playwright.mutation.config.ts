import { readFileSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// The mutation check's browser run, against the build with every mutant in it (e2e/mutation/run.ts). Without
// MUTATION_PLAN it is the control run, with no mutant active; with it, one project for each mutant.
const plan: { killed: string; mutants: [string, string[]][] } | undefined = process.env.MUTATION_PLAN
  ? JSON.parse(readFileSync(process.env.MUTATION_PLAN, "utf8"))
  : undefined;
const port = Number(process.env.E2E_PORT ?? 4173);
const baseURL = `http://127.0.0.1:${port}`;
const chromium = base.projects![0]!.use;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Playwright greps "<project> <file> <describes> <title>".
const named = (titles: string[]) => new RegExp(titles.map((title) => ` ${escape(title)}$`).join("|"));
const skipped: string[] = process.env.MUTATION_SKIP ? JSON.parse(readFileSync(process.env.MUTATION_SKIP, "utf8")) : [];

export default defineConfig({
  ...base,
  globalTimeout: Number(process.env.MUTATION_GLOBAL_TIMEOUT ?? 0),
  reporter: [["dot"], ["json", { outputFile: process.env.MUTATION_RESULTS }]],
  outputDir: "reports/mutation-browser/results",
  grepInvert: skipped.length > 0 ? named(skipped) : undefined,
  use: { ...base.use, baseURL, trace: "off" as const },
  webServer: {
    command: `npm run preview -- --outDir dist-e2e-mutation --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
  projects: plan
    ? plan.mutants.map(([mutant, titles]) => ({
        name: `mutant ${mutant}`,
        grep: named(titles),
        use: chromium,
        metadata: { mutation: { mutant, killed: plan.killed } },
      }))
    : [{ name: "control", use: chromium, metadata: { mutation: {} } }],
});
