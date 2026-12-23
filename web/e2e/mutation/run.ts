// Runs the mutants vitest left against the browser specs, and rewrites Stryker's report with what they say
// (docs/development.md, "Mutation check"). Usage, in web/:
//   node e2e/mutation/run.ts <mutation.json> <left.json> [playwright arguments]
// left.json is mutation-report.mjs --left. Exit 1: the run broke, and the report is as it was.
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Instrumenter } from "@stryker-mutator/instrumenter";
import { build } from "vite";
// @ts-expect-error a JavaScript config with no types
import stryker from "../../stryker.config.mjs";
import { applyVerdicts, localeTwins, matchMutants, testsFor, verdict, type Result, type Verdict } from "./select.ts";

const [reportFile, leftFile, ...playwrightArgs] = process.argv.slice(2);
const started = Date.now();
const deadline = Number(process.env.MUTATION_BROWSER_DEADLINE ?? 10) * 60_000;
const work = resolve("reports/mutation-browser");
rmSync(work, { recursive: true, force: true });
mkdirSync(`${work}/killed`, { recursive: true });

const report = JSON.parse(readFileSync(reportFile!, "utf8"));
const left: Parameters<typeof matchMutants>[0] = JSON.parse(readFileSync(leftFile!, "utf8"));

// One build holds every mutant of the files that have one left, behind a switch.
const quiet = { debug: () => {}, info: () => {}, warn: console.warn, error: console.error, isDebugEnabled: () => false };
const instrumented = await new Instrumenter(quiet as never).instrument(
  [...new Set(left.map((m) => m.path.replace(/^web\//, "")))].map((name) => ({ name, content: readFileSync(name, "utf8"), mutate: true })),
  { plugins: null, ignorers: [], excludedMutations: stryker.mutator.excludedMutations },
);
const sources = new Map(instrumented.files.map((file) => [resolve(file.name), file.content]));
await build({
  mode: "e2e",
  logLevel: "warn",
  build: { outDir: "dist-e2e-mutation" },
  plugins: [{ name: "mutants", enforce: "pre", load: (id: string) => sources.get(id) }],
});

interface Suite {
  title: string;
  suites?: Suite[];
  specs?: { title: string; tests: { projectName: string; annotations: { type: string; description?: string }[]; results: { status?: string }[] }[] }[];
}

/** Runs Playwright, and gives each test's project, title, status and reached mutants. */
function playwright(name: string, env: Record<string, string>, args: string[] = []) {
  const file = `${work}/${name}.json`;
  const { status } = spawnSync("npx", ["playwright", "test", "-c", "playwright.mutation.config.ts", ...playwrightArgs, ...args], {
    stdio: "inherit",
    env: { ...process.env, ...env, MUTATION_RESULTS: file },
  });
  const tests: (Result & { project: string })[] = [];
  const walk = (suite: Suite, titles: string[]) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        const reached = test.annotations.find((a) => a.type === "reached")?.description?.split(",") ?? [];
        tests.push({ project: test.projectName, title: [...titles, spec.title].join(" "), status: test.results.at(-1)?.status ?? "skipped", reached });
      }
    }
    for (const child of suite.suites ?? []) walk(child, [...titles, child.title]);
  };
  for (const suite of JSON.parse(readFileSync(file, "utf8")).suites as Suite[]) walk(suite, [suite.title]);
  return { status, tests };
}

writeFileSync(`${work}/twins.json`, JSON.stringify(localeTwins(playwright("list", {}, ["--list"]).tests.map((test) => test.title))));
const control = playwright("control", { MUTATION_SKIP: `${work}/twins.json` });
if (control.status !== 0) {
  console.error("::error::the browser suite fails with no mutant active");
  process.exit(1);
}
const controlSeconds = Math.round((Date.now() - started) / 1000);

const ids = matchMutants(left, instrumented.mutants as Parameters<typeof matchMutants>[1]);
const selected = testsFor([...ids.values()], control.tests);
const remaining = deadline - (Date.now() - started);
let ran: ReturnType<typeof playwright>["tests"] = [];
let timedOut = remaining <= 0;
if (selected.size > 0 && !timedOut) {
  writeFileSync(`${work}/plan.json`, JSON.stringify({ killed: `${work}/killed`, mutants: [...selected] }));
  const from = Date.now();
  ran = playwright("mutants", { MUTATION_PLAN: `${work}/plan.json`, MUTATION_GLOBAL_TIMEOUT: String(remaining) }).tests;
  timedOut = Date.now() - from >= remaining;
}

const statuses = new Map<string, Map<string, string>>();
for (const test of ran) {
  if (!statuses.has(test.project)) statuses.set(test.project, new Map());
  statuses.get(test.project)!.set(test.title, test.status);
}
const verdicts = new Map<string, Verdict>();
const count = { caught: 0, "not caught": 0, "with no verdict": 0, "no spec reaches": 0 };
for (const [mutant, id] of ids) {
  const tests = selected.get(id);
  const result = tests ? verdict(tests, statuses.get(`mutant ${id}`) ?? new Map()) : null;
  // Only the deadline may stop a test: anything else would silence a warning without a run.
  if (result === "Pending" && !timedOut) throw new Error(`mutant ${id}: a selected test did not run`);
  if (result) verdicts.set(mutant, result);
  count[!tests ? "no spec reaches" : result === "Killed" ? "caught" : result === "Pending" ? "with no verdict" : "not caught"]++;
}
applyVerdicts(report, verdicts);
writeFileSync(reportFile!, JSON.stringify(report));

const summary =
  `web: ${left.length} mutants vitest left, against the browser specs: ` +
  Object.entries(count).map(([name, n]) => `${n} ${name}`).join(", ") +
  (ids.size < left.length ? `, ${left.length - ids.size} not found in the build` : "") +
  `. Control run ${controlSeconds}s, all ${Math.round((Date.now() - started) / 1000)}s.`;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
