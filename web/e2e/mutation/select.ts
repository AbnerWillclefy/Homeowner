// The browser half of the mutation check, as plain functions (run.ts drives them, docs/development.md, "Mutation check").

interface Location {
  start: { line: number; column: number };
  end: { line: number; column: number };
}
interface Mutant {
  id: string;
  mutatorName: string;
  replacement?: string;
  location: Location;
}

export interface Result {
  title: string;
  status: string;
  reached: string[];
}

export type Verdict = "Killed" | "Pending";

/**
 * Stryker's id of each mutant to the instrumenter's. Ids differ between runs, so they are matched by what the mutant
 * is. `left` comes from the report, with `web/` paths and positions from 1; `built` from the instrumenter, from 0.
 */
export function matchMutants(left: (Mutant & { path: string })[], built: (Mutant & { fileName: string })[]): Map<string, string> {
  const key = (file: string, m: Mutant, base: number) => {
    const position = ({ line, column }: Location["start"]) => `${line + base}:${column + base}`;
    return [file, position(m.location.start), position(m.location.end), m.mutatorName, m.replacement].join("\n");
  };
  const ids = new Map(built.map((m) => [key(m.fileName, m, 1), m.id]));
  return new Map(left.flatMap((m) => {
    const id = ids.get(key(m.path.replace(/^web\//, ""), m, 0));
    return id === undefined ? [] : [[m.id, id]];
  }));
}

/** The pt-BR tests with an en-US twin, which walks the same code. Many specs run in pt-BR only, and those stay. */
export function localeTwins(titles: string[]): string[] {
  const all = new Set(titles);
  return titles.filter((title) => title.includes("pt-BR") && all.has(title.replaceAll("pt-BR", "en-US")));
}

/** The tests to run against each mutant: those that passed with none active and reached it. Cheapest mutant first. */
export function testsFor(mutants: string[], control: Result[]): Map<string, string[]> {
  const passed = control.filter((test) => test.status === "passed");
  return new Map(
    mutants
      .map((id): [string, string[]] => [id, passed.filter((test) => test.reached.includes(id)).map((test) => test.title)])
      .filter(([, tests]) => tests.length > 0)
      .sort(([, a], [, b]) => a.length - b.length),
  );
}

/** What the browser run says of a mutant, from its tests' statuses. Null: every test passed, so vitest's verdict stands. */
export function verdict(tests: string[], statuses: Map<string, string>, timedOut: boolean): Verdict | null {
  if (tests.some((title) => ["failed", "timedOut"].includes(statuses.get(title) ?? ""))) return "Killed";
  const unfinished = tests.filter((title) => statuses.get(title) !== "passed");
  if (unfinished.length === 0) return null;
  // Only the deadline may stop a test: anything else would silence a warning without a run.
  if (!timedOut) throw new Error(`a selected test did not run: ${unfinished[0]}`);
  return "Pending";
}

export function applyVerdicts(report: { files: Record<string, { mutants: { id: string; status: string }[] }> }, verdicts: Map<string, Verdict>) {
  for (const mutant of Object.values(report.files).flatMap((file) => file.mutants)) mutant.status = verdicts.get(mutant.id) ?? mutant.status;
}
