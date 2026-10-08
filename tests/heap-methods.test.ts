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
const types = (code: string) => run(code).steps.map((s) => s.event.type);

describe("array methods that need no callback", () => {
  it("push adds at the end and returns the new length; pop takes it back", () => {
    expect(
      output(
        "const xs = [1];\nconst n = xs.push(2, 3);\nconst last = xs.pop();\nconsole.log(xs, n, last, xs.length);",
      ),
    ).toEqual(["[1, 2] 3 3 2"]);
  });
  it("shows push as writes and pop as a read followed by a removal", () => {
    expect(types("const xs = [];\nxs.push(7);\nxs.pop();")).toEqual([
      "heap-allocate",
      "declare",
      "read",
      "property-write",
      "read",
      "property-read",
      "property-delete",
      "complete",
    ]);
  });
  it("shift and unshift move every entry, and the trace shows the cost", () => {
    const code =
      "const xs = [1, 2, 3];\nconst first = xs.shift();\nxs.unshift(9);\nconsole.log(first, xs);";
    expect(output(code)).toEqual(["1 [9, 2, 3]"]);
    const writes = run("const xs = [1, 2, 3];\nxs.shift();").steps.filter(
      (s) => s.event.type === "property-write",
    );
    expect(writes).toHaveLength(2);
  });
  it("searches and joins without changing the array", () => {
    expect(
      output(
        'const xs = ["a", "b", "c"];\nconsole.log(xs.includes("b"), xs.indexOf("c"), xs.indexOf("z"), xs.join("-"), xs.length);',
      ),
    ).toEqual(['true 2 -1 "a-b-c" 3']);
  });
  it("slice and concat build a new box and leave the old one alone", () => {
    const state = run(
      "const xs = [1, 2, 3];\nconst ys = xs.slice(1);\nconst zs = xs.concat(ys, 9);\nys[0] = 0;",
    ).steps.at(-1)!.state;
    expect(
      state.heap.map((h) => formatValue({ kind: "ref", id: h.id }, state.heap)),
    ).toEqual(["[1, 2, 3]", "[0, 3]", "[1, 2, 3, 2, 3, 9]"]);
  });
  it("knows Object.keys, Object.values and Array.isArray", () => {
    expect(
      output(
        "const o = { a: 1, b: 2 };\nconsole.log(Object.keys(o), Object.values(o), Array.isArray(o), Array.isArray([]));",
      ),
    ).toEqual(['["a", "b"] [1, 2] false true']);
  });
  it("says plainly what is not available", () => {
    expect(
      interpret("const xs = [1];\nxs.copyWithin(0);").error?.message,
    ).toMatch(/\.copyWithin\(\) is not available/);
    expect(
      interpret("const b = true;\nb.toUpperCase();").error?.message,
    ).toMatch(/only arrays/i);
    expect(
      interpret('const xs = [1];\nxs["push"](2);').error?.message,
    ).toBeTruthy();
  });
});

describe("for…of", () => {
  it("visits every entry in order, with a fresh variable each time", () => {
    expect(
      output(
        "const xs = [10, 20];\nlet sum = 0;\nfor (const x of xs) {\n  sum += x;\n}\nconsole.log(sum);",
      ),
    ).toEqual(["30"]);
    const code =
      "let keep = null;\nfor (const x of [1, 2]) {\n  if (x === 1) keep = () => x;\n}\nconsole.log(keep());";
    expect(output(code)).toEqual(["1"]);
  });
  it("reads each entry from the heap, and says why it stops", () => {
    const steps = run("for (const x of [5]) {\n  console.log(x);\n}").steps;
    const events = steps.map((s) => s.event);
    expect(events.map((e) => e.type)).toContain("property-read");
    const exit = events.find((e) => e.type === "loop-exit")!;
    expect(exit).toMatchObject({ loopKind: "for-of", iteration: 1 });
  });
  it("sees entries added while it runs, and honours break and continue", () => {
    expect(
      output(
        "const xs = [1, 2, 3, 4];\nfor (const x of xs) {\n  if (x === 2) continue;\n  if (x === 4) break;\n  console.log(x);\n}",
      ),
    ).toEqual(["1", "3"]);
    expect(
      interpret("const xs = [1];\nfor (const x of xs) {\n  xs.push(x);\n}")
        .error?.message,
    ).toMatch(/more than/);
  });
  it("refuses what cannot be walked, as JavaScript does", () => {
    expect(interpret("for (const x of 5) {}").error?.message).toMatch(
      /5 is not iterable/,
    );
  });
});

describe("flatMap, entries and new Array", () => {
  it("maps each entry to a list and joins the lists", () => {
    expect(
      output(
        "console.log([1, 2].flatMap((n) => [n, n * 10]), [1, 2].flatMap((n) => n));",
      ),
    ).toEqual(["[1, 10, 2, 20] [1, 2]"]);
  });
  it("walks entries, keys and values in for…of", () => {
    expect(
      output(
        "for (const [i, v] of ['a', 'b'].entries()) {\n  console.log(i, v);\n}\nconsole.log([...['x', 'y'].keys()], ['x'].values());",
      ),
    ).toEqual(['0 "a"', '1 "b"', '[0, 1] ["x"]']);
  });
  it("makes an array of n copies with new Array(n).fill(v)", () => {
    expect(
      output(
        "const zeros = new Array(3).fill(0);\nconst row = Array(2).fill('-');\nconsole.log(zeros, row, new Array(1, 2), Array('a'));",
      ),
    ).toEqual(['[0, 0, 0] ["-", "-"] [1, 2] ["a"]']);
  });
  it("refuses new Array(n) alone, which leaves empty slots, and says what to write", () => {
    const error = interpret("const a = new Array(3);").error!;
    expect(error.message).toContain("new Array(3).fill(");
    expect(error.message).toContain("Array.from({ length: 3 }");
  });
});
