import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { traceTable } from "../src/trace/traceTable";

const table = (code: string, inputs?: string[]) =>
  traceTable(interpret(code, { inputs }).steps);
/** Rows as a teacher would read them: the line, what it decided, what it
 * wrote, what it printed. */
const rows = (code: string, inputs?: string[]) =>
  table(code, inputs).rows.map((row) => ({
    line: row.line,
    check: row.check.map((cell) => cell.text),
    cells: Object.fromEntries(
      // What the line leaves in each column: its last write.
      Object.entries(row.cells).map(([key, writes]) => [
        key,
        writes.at(-1)!.text,
      ]),
    ),
    output: row.output.map((cell) => cell.text),
  }));
const row = (
  line: number,
  cells: Record<string, string> = {},
  check: string[] = [],
  output: string[] = [],
) => ({ line, check, cells, output });

const WHILE =
  "let i = 0, s = 0;\nwhile (i < 3) {\n  s += i;\n  i++;\n}\nconsole.log(s);";
const ADD =
  "function add(a, b) {\n  return a + b;\n}\nconst r = add(1, 2);\nconst q = add(r, 4);";
const REFERENCE =
  "const list = [1, 2];\nconst same = list;\nsame[2] = 3;\nconsole.log(list);";
const COUNTER =
  "let count = 0;\nfunction inc() {\n  count++;\n}\ninc();\ninc();";
const FACTORIAL =
  "function fat(n) {\n  if (n <= 1) return 1;\n  return n * fat(n - 1);\n}\nconst r = fat(3);";
const LONG = "let s = 0;\nfor (let i = 0; i < 400; i++) {\n  s += i;\n}";

describe("trace table rows", () => {
  it("writes a while loop line by line, the condition on every turn", () => {
    expect(rows(WHILE)).toEqual([
      row(1, { "global:i": "0", "global:s": "0" }),
      row(2, {}, ["i < 3 → true"]),
      // s += i with s = 0 and i = 0 still writes 0, as on paper.
      row(3, { "global:s": "0" }),
      row(4, { "global:i": "1" }),
      row(2, {}, ["i < 3 → true"]),
      row(3, { "global:s": "1" }),
      row(4, { "global:i": "2" }),
      row(2, {}, ["i < 3 → true"]),
      row(3, { "global:s": "3" }),
      row(4, { "global:i": "3" }),
      row(2, {}, ["i < 3 → false"]),
      row(6, {}, [], ["3"]),
    ]);
  });

  it("gives each turn of a one-line for loop its own rows", () => {
    expect(rows("let s = 0;\nfor (let i = 0; i < 2; i++) s += i;")).toEqual([
      row(1, { "global:s": "0" }),
      row(2, { "global:i": "0" }),
      row(2, {}, ["i < 2 → true"]),
      row(2, { "global:s": "0" }),
      row(2, { "global:i": "1" }),
      row(2, {}, ["i < 2 → true"]),
      row(2, { "global:s": "1" }),
      row(2, { "global:i": "2" }),
      row(2, {}, ["i < 2 → false"]),
    ]);
  });

  it("puts arguments on the call's line and returns in Check", () => {
    expect(rows(ADD)).toEqual([
      row(4, { "add:a": "1", "add:b": "2" }),
      row(2, {}, ["← 3"]),
      row(4, { "global:r": "3" }),
      row(5, { "add:a": "3", "add:b": "4" }),
      row(2, {}, ["← 7"]),
      row(5, { "global:q": "7" }),
    ]);
  });

  it("follows recursion in one column per variable, returns as they come back", () => {
    expect(rows(FACTORIAL)).toEqual([
      row(5, { "fat:n": "3" }),
      row(2, {}, ["n <= 1 → false"]),
      row(3, { "fat:n": "2" }),
      row(2, {}, ["n <= 1 → false"]),
      row(3, { "fat:n": "1" }),
      row(2, {}, ["n <= 1 → true", "← 1"]),
      row(3, {}, ["← 2"]),
      row(3, {}, ["← 6"]),
      row(5, { "global:r": "6" }),
    ]);
  });

  it("shows a reference as the way to a box, and the box's contents in its own column", () => {
    expect(rows(REFERENCE)).toEqual([
      row(1, { "#1": "[1, 2]", "global:list": "→ #1" }),
      row(2, { "global:same": "→ #1" }),
      // Writing through `same` changes the box, not either name.
      row(3, { "#1": "[1, 2, 3]" }),
      row(4, {}, [], ["[1, 2, 3]"]),
    ]);
  });

  it("writes a global changed inside a function in the global column", () => {
    expect(rows(COUNTER)).toEqual([
      row(1, { "global:count": "0" }),
      row(5),
      row(3, { "global:count": "1" }),
      row(6),
      row(3, { "global:count": "2" }),
    ]);
  });

  it("reads `while (true)` without an arrow", () => {
    expect(
      rows(
        "let i = 0;\nwhile (true) {\n  if (i === 2) break;\n  i++;\n}",
      ).slice(0, 3),
    ).toEqual([
      row(1, { "global:i": "0" }),
      row(2, {}, ["true"]),
      row(3, {}, ["i === 2 → false"]),
    ]);
  });

  it("prints output as the Console card does: strings bare", () => {
    expect(
      rows(
        'const n = 5;\nif (n > 3) {\n  console.log("big");\n} else {\n  console.log("small");\n}',
      ),
    ).toEqual([
      row(1, { "global:n": "5" }),
      row(2, {}, ["n > 3 → true"]),
      row(3, {}, [], ["big"]),
    ]);
    expect(
      rows('const name = prompt("Name?");\nconsole.log("Hi", name);', ["Ana"]),
    ).toEqual([row(1, { "global:name": '"Ana"' }), row(2, {}, [], ["Hi Ana"])]);
  });

  it("keeps a row for a prompt still waiting for its answer", () => {
    expect(
      rows('const name = prompt("Name?");\nconsole.log("Hi", name);'),
    ).toEqual([row(1)]);
  });

  it("stops where a runtime error ends the run", () => {
    expect(rows("let a = 1;\na.b.c = 2;\nlet z = 3;")).toEqual([
      row(1, { "global:a": "1" }),
      row(2),
    ]);
  });

  it("leaves the event loop out: a callback's lines are rows, its pickup is not", () => {
    expect(
      rows(
        "console.log(1);\nsetTimeout(() => {\n  console.log(3);\n}, 0);\nconsole.log(2);",
      ),
    ).toEqual([
      row(1, {}, [], ["1"]),
      row(2),
      row(5, {}, [], ["2"]),
      row(3, {}, [], ["3"]),
    ]);
  });

  it("keeps every write to a column within one line, in order", () => {
    const [first] = table("let a = 1; a = 2; a = 3;").rows;
    expect([first.cells["global:a"]].flat().map((write) => write.text)).toEqual(
      ["1", "2", "3"],
    );
  });

  it("gives the setTimeout line only its own steps, not the wait after it", () => {
    const scheduled = table(
      "console.log(1);\nsetTimeout(() => {\n  console.log(2);\n}, 0);",
    ).rows.find((r) => r.line === 2)!;
    // Seeking to the row's end stops at the line, before the timer fires.
    expect(scheduled.last).toBe(scheduled.first);
  });

  it("writes a callback's parameters in its own frame when the event loop calls it", () => {
    const code = "Promise.resolve(4).then((v) => {\n  console.log(v);\n});";
    const called = table(code).rows.find((r) =>
      Object.keys(r.cells).some((key) => key.endsWith(":v")),
    );
    expect(called?.frame).not.toBe("global");
    // The promise settling afterwards is a real change to its box, so the
    // callback's output is not necessarily the last row.
    expect(rows(code)).toContainEqual(row(2, {}, [], ["4"]));
  });

  it("does not credit an awaiting function's line to the code that goes on", () => {
    const awaiting = table(
      "async function f() {\n  const v = await 5;\n  console.log(v);\n}\nf();\nconsole.log(0);",
    ).rows.filter(
      (r) => r.frame === "global" && (r.line === 2 || r.line === 3),
    );
    expect(awaiting).toEqual([]);
  });

  it("keeps a bounded heap run responsive while retaining complete rows", () => {
    const code =
      "let head = null;\nfor (let i = 0; i < 180; i++) {\n  head = { value: i, next: head };\n}";
    const steps = interpret(code).steps;
    for (let i = 0; i < 3; i++) traceTable(steps);
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      traceTable(steps);
      times.push(performance.now() - start);
    }
    const result = traceTable(steps);
    // A bounded interactive fixture should finish within 100 ms. Comparing
    // two different algorithms made the gate depend on interpreter speed.
    expect(times.sort((a, b) => a - b)[2]).toBeLessThan(100);
    expect(result.rows).toHaveLength(543);
    expect(result.rows.at(-1)!.live["global:head"]).toBe("→ #180");
    expect(result.rows.at(-1)!.live["#180"]).toBe("{value: 179, next: → #179}");
  });

  it("builds complete variable state once per row, not at every intermediate step", () => {
    const steps = interpret(
      "const n = 3;\nconsole.log(n + 1 + n + 2 + n + 3);",
    ).steps;
    // Count actual reads of an immutable binding in the public snapshots.
    // Differencing needs at most two per step; final state needs one per row.
    let reads = 0;
    const variables = new Set(
      steps.flatMap((s) => s.state.contexts.flatMap((c) => c.variables)),
    );
    for (const variable of variables) {
      const value = variable.value;
      Object.defineProperty(variable, "value", {
        get: () => {
          reads++;
          return value;
        },
      });
    }
    const result = traceTable(steps);
    expect(result.rows.at(-1)!.live["global:n"]).toBe("3");
    expect(reads).toBeLessThanOrEqual(2 * steps.length + result.rows.length);
  });

  it("keeps each row's historical heap version across later mutation and collection", () => {
    const result = table(
      "let box = { value: 1 };\nconsole.log(box.value);\nbox.value = 2;\nconsole.log(box.value);\nbox = null;\nconsole.log(0);",
    );
    expect(result.rows.find((r) => r.line === 2)!.live["#1"]).toBe(
      "{value: 1}",
    );
    expect(result.rows.find((r) => r.line === 4)!.live["#1"]).toBe(
      "{value: 2}",
    );
    expect(result.rows.find((r) => r.line === 6)!.live["#1"]).toBeUndefined();
    expect(result.rows.find((r) => r.line === 6)!.live["global:box"]).toBe(
      "null",
    );
  });

  it("formats an unchanged heap version once while completing later rows", () => {
    const steps = interpret(
      "const box = { value: 1 };\nconsole.log(1);\nconsole.log(2);\nconsole.log(3);",
    ).steps;
    const versions = new Set(steps.flatMap((s) => s.state.heap));
    let reads = 0;
    for (const object of versions) {
      const entries = object.entries;
      Object.defineProperty(object, "entries", {
        get: () => {
          reads++;
          return entries;
        },
      });
    }
    const result = traceTable(steps);
    expect(result.rows.at(-1)!.live["#1"]).toBe("{value: 1}");
    expect(reads).toBe(versions.size);
  });

  it("visits heap snapshots for changes and final rows, not unchanged intermediate steps", () => {
    const steps = interpret(
      "const box = { value: 1 };\nconsole.log(1 + 2 + 3 + 4);\nconsole.log(5 + 6 + 7 + 8);",
    ).steps;
    const heaps = new Set(steps.map((s) => s.state.heap));
    let visited = 0;
    for (const heap of heaps) {
      const iterate = heap[Symbol.iterator].bind(heap);
      heap[Symbol.iterator] = function* () {
        for (const object of iterate()) {
          visited++;
          yield object;
        }
        return undefined;
      };
    }
    const result = traceTable(steps);
    const changedWork = [...heaps].reduce((n, heap) => n + heap.length, 0);
    const rowWork = result.rows.reduce(
      (n, row) => n + steps[row.last].state.heap.length,
      0,
    );
    expect(visited).toBeLessThanOrEqual(changedWork + rowWork);
    expect(result.rows.at(-1)!.live["#1"]).toBe("{value: 1}");
  });

  it("builds a long run's table in one pass", () => {
    const long = table(LONG).rows;
    // One row for s, one for i = 0, then condition, s and i on every turn,
    // and the last condition.
    expect(long).toHaveLength(1203);
    expect(long.at(-1)!.check.map((cell) => cell.text)).toEqual([
      "i < 400 → false",
    ]);
  });

  it("keeps every cell inside its row's steps, so seeking to the row's end shows it all", () => {
    for (const code of [WHILE, ADD, REFERENCE, COUNTER, FACTORIAL])
      for (const r of table(code).rows)
        for (const cell of [
          ...Object.values(r.cells).flat(),
          ...r.check,
          ...r.output,
        ]) {
          expect(cell.step).toBeGreaterThanOrEqual(r.first);
          expect(cell.step).toBeLessThanOrEqual(r.last);
        }
  });
});

describe("trace table columns", () => {
  it("lists globals, then each function's group in call order, then boxes", () => {
    expect(
      table(ADD).columns.map(({ key, group, kind }) => [key, group, kind]),
    ).toEqual([
      ["global:r", "global", "variable"],
      ["global:q", "global", "variable"],
      ["add:a", "add()", "variable"],
      ["add:b", "add()", "variable"],
    ]);
    expect(
      table(REFERENCE).columns.map(({ key, group, kind }) => [
        key,
        group,
        kind,
      ]),
    ).toEqual([
      ["global:list", "global", "variable"],
      ["global:same", "global", "variable"],
      ["#1", "heap", "box"],
    ]);
  });

  it("gives a declared function no column", () => {
    expect(table(COUNTER).columns.map((column) => column.key)).toEqual([
      "global:count",
    ]);
  });
});

describe("what each row holds when it ends", () => {
  it("carries every variable a line did not write", () => {
    const [, check] = table(WHILE).rows;
    expect(check.line).toBe(2);
    expect(check.live).toEqual({ "global:i": "0", "global:s": "0" });
  });
  it("drops a function's variables once it has returned", () => {
    const last = table(ADD).rows.at(-1)!;
    expect(last.live).toEqual({ "global:r": "3", "global:q": "7" });
  });
  it("reads a shared column from the innermost call still running", () => {
    // Back in fat(3) after fat(2) returned: n is 3 again, not 2 or 1.
    const back = table(FACTORIAL).rows.filter(
      (r) => r.line === 3 && r.check.some((c) => c.text === "← 6"),
    )[0];
    expect(back.live["fat:n"]).toBe("3");
  });
  it("carries a box while it is in the heap", () => {
    const last = table(REFERENCE).rows.at(-1)!;
    expect(last.live["#1"]).toBe("[1, 2, 3]");
  });
});
