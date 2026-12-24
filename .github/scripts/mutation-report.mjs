// Reports the mutants no test caught on the lines a pull request changes (docs/development.md, "Mutation check").
// Usage: mutation-report.mjs --base <ref> --targets                              (what to mutate, as key=value lines for $GITHUB_OUTPUT)
//        mutation-report.mjs --base <ref> --exempt <file> [--fail] <app>=<report.json>...
//        mutation-report.mjs --base <ref> --exempt <file> --left <app>=<report.json>   (the mutants it would warn about, as JSON)
// Run it at the repo root. The paths in a report are relative to its app's folder. Prints warning annotations and
// writes the full list to $GITHUB_STEP_SUMMARY, or to stdout without one. Exit 1: --fail and a mutant is left. Exit 2: it could not run.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

/** GitHub drops the warnings a step prints after the tenth. */
export const ANNOTATIONS = 10;

const TEST_FILE = /(_test\.go|\.test\.tsx?|\.test\.mjs|\.d\.ts)$|\/(e2e|testing)\/|\/testing\.tsx?$|\/test-setup\.ts$|^backend\/.*test\/[^/]+\.go$/;
const CATALOG = /^(web\/src\/shared\/i18n\/catalogs\/|revenue\/src\/shared\/i18n\/catalogs\.ts$)/;
const SOURCE = { backend: /\.go$/, web: /^web\/src\/.*\.tsx?$/, revenue: /^revenue\/src\/.*\.tsx?$/, admin: /^admin\/src\/.*\.tsx?$/ };

const git = (...args) => execFileSync("git", ["-c", "core.quotePath=false", ...args], { encoding: "utf8", maxBuffer: 1 << 28 });

/**
 * The new side's changed lines of each file: Map(path -> [[first, last]]). A moved file counts only its edited lines.
 * --ignore-space-change drops re-indented lines. Not -w, which would also drop "a b" -> "ab" inside a string.
 */
export function changedLines(base) {
  const files = new Map();
  let ranges = [];
  for (const text of git("diff", "--no-ext-diff", "-U0", "-M", "--ignore-space-change", base, "HEAD").split("\n")) {
    if (text.startsWith("+++ ")) {
      ranges = [];
      // A deleted file is "+++ /dev/null": it has no new side.
      if (text.startsWith("+++ b/")) files.set(text.slice(6).replace(/\t$/, ""), ranges);
    }
    const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(text);
    if (!hunk) continue;
    const first = Number(hunk[1]);
    const count = Number(hunk[2] ?? 1);
    if (count > 0) ranges.push([first, first + count - 1]);
  }
  return files;
}

/** Whether a mutant in this file is worth reporting: source, not a test, generated code or an i18n catalog. */
export function isSource(path) {
  if (TEST_FILE.test(path) || CATALOG.test(path)) return false;
  return !path.endsWith(".go") || !/^\/\/ Code generated .* DO NOT EDIT\.$/.test(readFileSync(path, "utf8").split("\n")[0]);
}

/** Whether any Go source line changed, and the changed line ranges of each frontend app in Stryker's --mutate form. */
export function targets(base) {
  const changed = [...changedLines(base)].filter(([, lines]) => lines.length > 0);
  const ranges = (app) =>
    changed
      .filter(([path]) => path.startsWith(`${app}/`) && SOURCE[app].test(path) && isSource(path))
      .flatMap(([path, lines]) => lines.map(([first, last]) => `${path.slice(app.length + 1)}:${first}-${last}`));
  const ts = ["web", "revenue", "admin"].map((app) => ({ app, mutate: ranges(app).join(",") })).filter(({ mutate }) => mutate !== "");
  return { backend: ranges("backend").length > 0, ts };
}

export function parseExemptions(text) {
  const rows = [];
  for (const [index, row] of text.split("\n").entries()) {
    if (row.trim() === "" || row.startsWith("#")) continue;
    const [, glob, line, reason] = /^(\S+?)(?::(\d+))?(?:\s+(.*))?$/.exec(row.trim());
    if (!reason) throw new Error(`line ${index + 1} of the exemption list has no reason: ${row}`);
    rows.push({ files: new Set(git("ls-files", "--", `:(glob)${glob}`).split("\n")), line: line === undefined ? null : Number(line) });
  }
  return rows;
}

const OUTCOME = {
  LIVED: "survived",
  Survived: "survived",
  "NOT COVERED": "no coverage",
  NoCoverage: "no coverage",
  KILLED: "caught",
  Killed: "caught",
  "TIMED OUT": "caught",
  Timeout: "caught",
  // The browser step ran out of time (web/e2e/mutation/run.ts).
  Pending: "no verdict",
  // The tool gave up on these, so they are neither caught nor missed.
  ERRORED: "no verdict",
  "RUN TIMED OUT": "no verdict",
  FLAKY: "no verdict",
  RuntimeError: "no verdict",
};

/** The mutants of a gremlins or a Stryker report, with repo paths. Statuses left out (not viable, ignored, outside the diff) were never tested. */
export function readMutants(app, report) {
  const files = Array.isArray(report.files)
    ? report.files.map((file) => [file.file_name, file.mutations.map((m) => ({ line: m.line, mutator: m.type, status: m.status }))])
    : Object.entries(report.files ?? {}).map(([path, file]) => [path, file.mutants.map((m) => ({ line: m.location.start.line, mutator: m.mutatorName, status: m.status, stryker: m }))]);
  return files.flatMap(([path, mutants]) =>
    mutants.filter((m) => m.status in OUTCOME).map((m) => ({ path: `${app}/${path}`, line: m.line, mutator: m.mutator, outcome: OUTCOME[m.status], stryker: m.stryker })),
  );
}

const message = ({ outcome, mutator, line }) =>
  outcome === "survived" ? `mutant survived: ${mutator} on line ${line}; no test fails when this line changes` : `no test runs line ${line} (${mutator})`;

export function report({ base, exemptions, reports }) {
  const changed = changedLines(base);
  const totals = { tested: 0, survived: 0, "no coverage": 0, "no verdict": 0, exempted: 0 };
  const left = [];
  for (const mutant of reports.flatMap(([app, json]) => readMutants(app, json))) {
    const { path, line, outcome } = mutant;
    if (!changed.get(path)?.some(([first, last]) => line >= first && line <= last) || !isSource(path)) continue;
    if (exemptions.some((row) => row.files.has(path) && (row.line === null || row.line === line))) {
      totals.exempted++;
      continue;
    }
    totals.tested++;
    if (outcome === "caught") continue;
    totals[outcome]++;
    if (outcome !== "no verdict") left.push(mutant);
  }
  const count = Object.entries(totals).map(([name, n]) => `${n} ${name}`).join(", ");
  const lines = [reports.length > 0 ? `Mutants on changed lines: ${count}.` : "No changed source line to mutate."];
  if (left.length > 0) lines.push("", "| File | Line | Mutator | Result |", "|---|---|---|---|", ...left.map((m) => `| \`${m.path}\` | ${m.line} | ${m.mutator} | ${m.outcome} |`));
  return { left, annotations: left.slice(0, ANNOTATIONS).map((m) => `::warning file=${m.path},line=${m.line}::${message(m)}`), summary: lines.join("\n") };
}

function main(args) {
  const options = { base: { type: "string" }, exempt: { type: "string" }, targets: { type: "boolean" }, fail: { type: "boolean" }, left: { type: "boolean" } };
  const { values, positionals } = parseArgs({ args, options, allowPositionals: true });
  const { base, exempt, fail } = values;
  if (!base || (!values.targets && !exempt)) throw new Error("usage: see the top of mutation-report.mjs");
  if (values.targets) {
    const { backend, ts } = targets(base);
    console.log(`backend=${backend}\nts=${JSON.stringify(ts)}`);
    return;
  }

  const reports = positionals.map((arg) => {
    const [name, file] = arg.split("=");
    return [name, JSON.parse(readFileSync(file, "utf8"))];
  });
  const { left, annotations, summary } = report({ base, exemptions: parseExemptions(readFileSync(exempt, "utf8")), reports });
  if (values.left) {
    console.log(JSON.stringify(left.map(({ path, stryker: { id, mutatorName, replacement, location } }) => ({ path, id, mutatorName, replacement, location }))));
    return;
  }
  for (const annotation of annotations) console.log(annotation);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  else console.log(summary);
  if (fail && left.length > 0) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`::error::mutation-report: ${error.message}`);
    process.exitCode = 2;
  }
}
