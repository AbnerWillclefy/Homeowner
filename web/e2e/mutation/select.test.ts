import { describe, expect, it } from "vitest";
import { applyVerdicts, localeTwins, matchMutants, testsFor, verdict } from "./select.ts";

const at = (line: number, column: number, endColumn: number) => ({ start: { line, column }, end: { line, column: endColumn } });
const left = (id: string, replacement: string, location = at(3, 5, 9), path = "web/src/a.ts") => ({ path, id, mutatorName: "ConditionalExpression", replacement, location });
// The instrumenter's locations count from 0, the report's from 1; its ids are its own.
const built = (id: string, replacement: string, column = 4, endColumn = 8, fileName = "src/a.ts") => ({
  fileName,
  id,
  mutatorName: "ConditionalExpression",
  replacement,
  location: { start: { line: 2, column }, end: { line: 2, column: endColumn } },
});

describe("matchMutants", () => {
  it("tells two mutants of one place apart by their replacement, whatever their ids", () => {
    const matched = matchMutants([left("7", "true"), left("8", "false")], [built("0", "false"), built("1", "true")]);
    expect([...matched]).toEqual([
      ["7", "1"],
      ["8", "0"],
    ]);
  });

  it("tells a && b from a && b && c, which start at the same place, by their end", () => {
    const matched = matchMutants([left("7", "true", at(3, 5, 20))], [built("1", "true", 4, 19), built("0", "true", 4, 8)]);
    expect([...matched]).toEqual([["7", "1"]]);
  });

  it("leaves out a mutant of another file, mutator or line that the build has no mutant for", () => {
    const mutants = [left("1", "true", at(3, 5, 9), "web/src/b.ts"), { ...left("2", "true"), mutatorName: "BooleanLiteral" }, left("3", "true", at(4, 5, 9))];
    expect(matchMutants(mutants, [built("0", "true")]).size).toBe(0);
  });
});

describe("localeTwins", () => {
  it("is the pt-BR tests an en-US test walks already, not the ones only pt-BR has", () => {
    const titles = ["a.spec.ts blocked, en-US says so", "a.spec.ts blocked, pt-BR says so", "b.spec.ts pt-BR shows the name"];
    expect(localeTwins(titles)).toEqual(["a.spec.ts blocked, pt-BR says so"]);
  });
});

describe("testsFor", () => {
  const control = [
    { title: "a.spec.ts passes and reaches 1 and 2", status: "passed", reached: ["1", "2"] },
    { title: "a.spec.ts passes and reaches 1", status: "passed", reached: ["1"] },
    { title: "a.spec.ts is skipped", status: "skipped", reached: ["3"] },
  ];

  it("gives each mutant the tests that passed with no mutant active and reached it, fewest first", () => {
    expect([...testsFor(["1", "2", "3", "4"], control)]).toEqual([
      ["2", ["a.spec.ts passes and reaches 1 and 2"]],
      ["1", ["a.spec.ts passes and reaches 1 and 2", "a.spec.ts passes and reaches 1"]],
    ]);
  });
});

describe("verdict", () => {
  const tests = ["one", "two"];
  const results = (...statuses: [string, string][]) => new Map(statuses);

  it("is killed when one of the tests fails or times out", () => {
    expect(verdict(tests, results(["one", "failed"], ["two", "skipped"]), false)).toBe("Killed");
    expect(verdict(tests, results(["one", "passed"], ["two", "timedOut"]), false)).toBe("Killed");
  });

  it("is left as vitest had it only when every test ran and passed", () => {
    expect(verdict(tests, results(["one", "passed"], ["two", "passed"]), false)).toBeNull();
  });

  it("has no verdict when the deadline stopped a test before it ran or while it ran", () => {
    expect(verdict(tests, results(["one", "passed"]), true)).toBe("Pending");
    expect(verdict(tests, results(["one", "passed"], ["two", "interrupted"]), true)).toBe("Pending");
    expect(verdict(tests, results(["one", "passed"], ["two", "skipped"]), true)).toBe("Pending");
  });

  it("throws when a test did not run and no deadline stopped it", () => {
    expect(() => verdict(tests, results(["one", "passed"]), false)).toThrow("did not run: two");
  });
});

describe("applyVerdicts", () => {
  it("rewrites the status of the mutants with a verdict and leaves the others", () => {
    const report = { files: { "src/a.ts": { mutants: [{ id: "1", status: "Survived" }, { id: "2", status: "NoCoverage" }, { id: "3", status: "Survived" }] } } };
    applyVerdicts(report, new Map([["1", "Killed"], ["2", "Pending"]]));
    expect(report.files["src/a.ts"].mutants.map((m) => m.status)).toEqual(["Killed", "Pending", "Survived"]);
  });
});
