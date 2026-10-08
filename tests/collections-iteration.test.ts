import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { formatValue } from "../src/trace/events";

const run = (code: string) => {
  const trace = interpret(code);
  expect(trace.error).toBeUndefined();
  return trace;
};
const output = (code: string) =>
  run(code)
    .steps.at(-1)!
    .state.console.map((e) =>
      e.values.map((v, i) => e.previews?.[i] ?? formatValue(v)).join(" "),
    );
const failure = (code: string) => interpret(code).error?.message;

describe("walking a map or a set", () => {
  it("goes through a map's entries in order, a pair at a time", () => {
    expect(
      output(
        'const m = new Map([["a", 1], ["b", 2]]);\nfor (const [k, v] of m) console.log(k, v);',
      ),
    ).toEqual(['"a" 1', '"b" 2']);
  });
  it("binds [k, v] straight from the row, without a pair box", () => {
    const trace = run(
      'const m = new Map([["a", 1], ["b", 2]]);\nfor (const [k, v] of m) console.log(k);',
    );
    const pairs = trace.steps.filter(
      (s) => s.event.type === "heap-allocate" && s.event.line === 2,
    );
    expect(pairs).toHaveLength(0);
    expect(
      trace.steps.some((s) => s.event.type === "property-read" && s.event.pair),
    ).toBe(true);
  });
  it("makes real pairs where the program holds them", () => {
    expect(
      output(
        'const m = new Map([["a", 1]]);\nconst all = [...m];\nfor (const pair of m) console.log(Array.isArray(pair), pair[0]);\nconsole.log(all);',
      ),
    ).toEqual(['true "a"', '[["a", 1]]']);
  });
  it("spreads, copies and converts", () => {
    expect(
      output(
        'const s = new Set([3, 1, 3, 2]);\nconst m = new Map([["x", 1]]);\nconsole.log([...s], Array.from(s, (v) => v * 10), Math.max(...s), Object.fromEntries(m), new Set("aab").size, new Map(m).get("x"), new Map(Object.entries({ y: 2 })).get("y"));',
      ),
    ).toEqual(["[3, 1, 2] [30, 10, 20] 3 {x: 1} 2 1 2"]);
  });
  it("reads keys(), values() and entries() where they are consumed", () => {
    expect(
      output(
        'const m = new Map([["a", 1], ["b", 2]]);\nconsole.log([...m.keys()], [...m.values()], Array.from(m.entries()).length);\nfor (const k of m.keys()) console.log(k);',
      ),
    ).toEqual(['["a", "b"] [1, 2] 2', '"a"', '"b"']);
  });
  it("refuses an iterator kept for later, with the way out", () => {
    expect(failure("const m = new Map();\nconst it = m.keys();")).toMatch(
      /\[\.\.\.m\.keys\(\)\]/,
    );
  });
  it("calls forEach with value, key and the collection", () => {
    expect(
      output(
        'const m = new Map([["a", 1]]);\nm.forEach((v, k, all) => console.log(v, k, all === m));\nnew Set([5]).forEach((v, k) => console.log(v, k));',
      ),
    ).toEqual(['1 "a" true', "5 5"]);
  });
  it("walks live: added entries are visited, deleted ones are not", () => {
    expect(
      output(
        'const m = new Map([["a", 1], ["b", 2]]);\nfor (const [k] of m) {\n  if (k === "a") { m.delete("b"); m.set("c", 3); }\n  console.log(k);\n}',
      ),
    ).toEqual(['"a"', '"c"']);
  });
  it("refuses destructuring a set directly, with the way out", () => {
    expect(failure("const s = new Set([1]);\nconst [a] = s;")).toMatch(
      /\[\.\.\.s\]/,
    );
  });
});
