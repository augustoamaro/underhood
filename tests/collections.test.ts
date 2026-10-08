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
const events = (code: string) => run(code).steps.map((s) => s.event);
const failure = (code: string) => interpret(code).error?.message;

describe("a Map keeps entries by key", () => {
  it("answers get, has, size and delete as JavaScript does", () => {
    expect(
      output(
        'const m = new Map();\nm.set("ana", 31).set("bob", 27);\nconsole.log(m.get("ana"), m.has("bob"), m.get("eve"), m.size, m.delete("bob"), m.delete("bob"), m.size);',
      ),
    ).toEqual(["31 true undefined 2 true false 1"]);
  });
  it("tells keys apart with SameValueZero", () => {
    expect(
      output(
        'const m = new Map([[1, "number"], ["1", "text"], [NaN, "nan"], [0, "zero"]]);\nconst a = {};\nconst b = {};\nm.set(a, "a");\nconsole.log(m.get(1), m.get("1"), m.get(NaN), m.get(-0), m.get(a), m.get(b), m.size);',
      ),
    ).toEqual(['"number" "text" "nan" "zero" "a" undefined 5']);
  });
  it("keeps an updated key in its place, and a re-added one at the end", () => {
    expect(
      output(
        'const m = new Map([["a", 1], ["b", 2]]);\nm.set("a", 9);\nconsole.log(m);\nm.delete("a");\nm.set("a", 3);\nconsole.log(m);',
      ),
    ).toEqual(['Map(2) {"a" => 9, "b" => 2}', 'Map(2) {"b" => 2, "a" => 3}']);
  });
  it("finds a key in one Look up step", () => {
    const steps = events('const m = new Map([["a", 1]]);\nm.get("a");');
    const last = steps.filter((e) => e.line === 2);
    expect(last.filter((e) => e.type === "lookup")).toMatchObject([
      { method: "get", key: '"a"', found: true, value: 1 },
    ]);
    expect(last.some((e) => e.type === "property-read")).toBe(false);
  });
  it("is an object of class Map", () => {
    expect(
      output(
        "const m = new Map();\nconsole.log(typeof m, m instanceof Map, Array.isArray(m), JSON.stringify(m), String(m), Object.keys(m).length);",
      ),
    ).toEqual(['"object" true false "{}" "[object Map]" 0']);
  });
});

describe("a Set keeps each value once", () => {
  it("adds, finds and removes values", () => {
    expect(
      output(
        "const s = new Set([1, 1, 2]);\ns.add(2).add(3);\nconsole.log(s.size, s.has(3), s.has(4), s.delete(1), s);",
      ),
    ).toEqual(["3 true false true Set(2) {2, 3}"]);
  });
  it("shows a repeated value as a Look up that finds it", () => {
    const steps = events("const s = new Set([7, 7]);");
    expect(steps.filter((e) => e.type === "property-write")).toHaveLength(1);
    expect(steps.filter((e) => e.type === "lookup")).toMatchObject([
      { method: "add", found: true },
    ]);
  });
  it("clears every entry", () => {
    expect(
      output("const s = new Set([1, 2]);\ns.clear();\nconsole.log(s.size, s);"),
    ).toEqual(["0 Set(0) {}"]);
  });
});

describe("entries are not properties", () => {
  it("reads undefined for a property, as JavaScript does", () => {
    expect(
      output('const m = new Map([["a", 1]]);\nconsole.log(m.a, m["a"]);'),
    ).toEqual(["undefined undefined"]);
  });
  it("refuses writing a property by name", () => {
    expect(failure("const m = new Map();\nm.a = 1;")).toMatch(
      /m\.set\(key, value\)/,
    );
    expect(failure("const s = new Set();\ns.size = 3;")).toMatch(
      /not supported/,
    );
  });
  it("refuses a method a Map does not have", () => {
    expect(failure("const m = new Map();\nm.add(1);")).toMatch(
      /is not a function/,
    );
  });
});

describe("reachability and limits", () => {
  it("keeps a key's box alive while it is a key", () => {
    const trace = run(
      'let o = { id: 1 };\nconst m = new Map();\nm.set(o, "seen");\no = null;\nconsole.log(m.size);',
    );
    expect(trace.steps.at(-1)!.state.heap.map((h) => h.id)).toContain("#2");
  });
  it("holds a map to the entry limit", () => {
    expect(
      failure(
        "const m = new Map();\nfor (let i = 0; i < 101; i++) m.set(i, i);",
      ),
    ).toMatch(/more than 100 entries/);
  });
  it("refuses what the first version leaves out, by name", () => {
    expect(failure("class Cache extends Map {}")).toMatch(/extends Map/);
    expect(failure("new Set([1]).union(new Set([2]));")).toMatch(/union/);
    expect(failure("Map.groupBy([1], (x) => x);")).toMatch(/Map\.groupBy/);
  });
  it("spreads its first argument, as JavaScript does", () => {
    expect(failure("new Set(...[1, 2]);")).toMatch(/1 is not iterable/);
  });
  it("refuses the weak collections with a reason", () => {
    expect(failure("const w = new WeakMap();")).toMatch(/Use a Map/);
    expect(failure("const w = new WeakSet();")).toMatch(/Use a Set/);
  });
});
