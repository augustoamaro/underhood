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

describe("a method called through ?.", () => {
  it("calls it when it is there, and stops when it is not", () => {
    expect(
      output(
        "const xs = [1];\nconst o = { f() {\n  return 7;\n} };\nconst none = {};\nconsole.log(xs.push?.(2), o.f?.(), none.f?.(), xs);",
      ),
    ).toEqual(["2 7 undefined [1, 2]"]);
  });
  it("stops before the call when the box itself is missing", () => {
    expect(
      output("const maybe = null;\nconsole.log(maybe?.f?.(), maybe?.[0]?.());"),
    ).toEqual(["undefined undefined"]);
  });
  it("still says when something there is not a function", () => {
    expect(failure("const o = { f: 1 };\no.f?.();")).toMatch(
      /o\.f is not a function/,
    );
  });
});

describe("the rest of the small vocabulary", () => {
  it("fills entries in place", () => {
    expect(
      output(
        "const xs = [1, 2, 3, 4];\nconst same = xs.fill(0, 1, 3);\nconsole.log(xs, same === xs, [1, 2].fill(7), [1, 2, 3].fill(9, 1));",
      ),
    ).toEqual(["[1, 0, 0, 4] true [7, 7] [1, 9, 9]"]);
    // One write per entry it changes, and none for the entries it keeps.
    expect(
      events("const xs = [1, 2, 3];\nxs.fill(1, 0, 2);").filter(
        (e) => e.type === "property-write",
      ),
    ).toHaveLength(1);
  });
  it("copies entries with Object.assign, into the same box", () => {
    expect(
      output(
        "const target = { a: 1 };\nconst back = Object.assign(target, { b: 2 }, { a: 9 });\nconsole.log(target, back === target);",
      ),
    ).toEqual(["{a: 9, b: 2} true"]);
  });
  it("builds an object from pairs with Object.fromEntries", () => {
    expect(
      output(
        "const o = { a: 1, b: 2 };\nconst back = Object.fromEntries(Object.entries(o));\nconsole.log(back, back === o);",
      ),
    ).toEqual(["{a: 1, b: 2} false"]);
  });
});

describe("a method that builds a new array shows the work", () => {
  const computation = (code: string, expression: string) =>
    events(code).find(
      (e) => e.type === "evaluate" && e.expression === expression,
    );
  it("says what it was given, and what came out", () => {
    expect(
      computation('const parts = "a,b".split(",");', '"a,b".split(",")'),
    ).toMatchObject({
      resolved: '"a,b".split(",")',
      operands: [{ label: '"a,b"' }, { label: '","' }],
    });
    expect(
      computation(
        "const xs = [1, 2, 3];\nconst part = xs.slice(1);",
        "xs.slice(1)",
      ),
    ).toMatchObject({ resolved: "[1, 2, 3].slice(1)" });
    expect(
      computation("const a = [1];\nconst b = a.concat([2]);", "a.concat([2])"),
    ).toBeTruthy();
    expect(
      computation(
        "const o = { a: 1 };\nconst keys = Object.keys(o);",
        "Object.keys(o)",
      ),
    ).toBeTruthy();
  });
  it("hands back the box it just made", () => {
    const trace = run('const parts = "a,b".split(",");');
    const made = trace.steps
      .map((s) => s.event)
      .find((e) => e.type === "evaluate")!;
    const heap = trace.steps.at(-1)!.state.heap;
    expect(made.value).toEqual({ kind: "ref", id: heap[0].id });
  });
});

describe("console.error, warn, info, and console.log as a value", () => {
  it("prints each with its level", () => {
    const trace = run(
      "console.error('bad');\nconsole.warn('careful');\nconsole.info('fyi');\nconsole.debug('d');",
    );
    const entries = trace.steps.at(-1)!.state.console;
    expect(entries.map((e) => [e.values[0], e.level])).toEqual([
      ["bad", "error"],
      ["careful", "warn"],
      ["fyi", "info"],
      ["d", undefined],
    ]);
  });
  it("hands console.log to a method, as forEach and then do", () => {
    expect(
      output(
        "[1, 2].forEach(console.log);\nPromise.resolve('done').then(console.log);",
      ),
    ).toEqual(["1 0 [1, 2]", "2 1 [1, 2]", '"done"']);
  });
});
