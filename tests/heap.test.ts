import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { formatValue, isReference } from "../src/trace/events";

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
const last = (code: string) => run(code).steps.at(-1)!.state;

describe("the heap: values that live outside their variable", () => {
  it("stores a reference in the variable and the array in the heap", () => {
    const state = last("const xs = [1, 2, 3];");
    const value = state.contexts[0].variables[0].value;
    expect(isReference(value)).toBe(true);
    expect(state.heap).toMatchObject([
      {
        id: "#1",
        type: "array",
        entries: [
          { key: "0", value: 1 },
          { key: "1", value: 2 },
          { key: "2", value: 3 },
        ],
      },
    ]);
    expect(formatValue(value)).toBe("→ #1");
    expect(formatValue(value, state.heap)).toBe("[1, 2, 3]");
  });
  it("copies the reference, not the array: two names, one box", () => {
    const code =
      "const a = [1, 2];\nconst b = a;\nb[2] = 3;\nconsole.log(a, a === b, a.length);";
    expect(output(code)).toEqual(["[1, 2, 3] true 3"]);
    expect(last(code).heap).toHaveLength(1);
  });
  it("tells equal-looking boxes apart", () => {
    expect(output("console.log([1] === [1], typeof [], typeof {});")).toEqual([
      'false "object" "object"',
    ]);
  });
  it("reads and writes object properties, by name and by computed key", () => {
    expect(
      output(
        'const p = { name: "Ana", age: 30 };\nconst key = "age";\np.name = "Bia";\np[key] += 1;\np.city = "Rio";\nconsole.log(p.name, p[key], p.city, p.missing);',
      ),
    ).toEqual(['"Bia" 31 "Rio" undefined']);
  });
  it("nests: an object can hold a reference to another", () => {
    const state = last(
      'const o = { tags: ["a"], inner: { n: 1 } };\no.inner.n++;',
    );
    expect(state.heap).toHaveLength(3);
    expect(formatValue(state.contexts[0].variables[0].value, state.heap)).toBe(
      "{tags: → #1, inner: → #2}",
    );
    expect(state.heap.find((h) => h.id === "#2")!.entries).toMatchObject([
      { key: "n", value: 2 },
    ]);
  });
  it("keeps what console.log printed, even if the object changes later", () => {
    expect(
      output("const xs = [1];\nconsole.log(xs);\nxs[1] = 2;\nconsole.log(xs);"),
    ).toEqual(["[1]", "[1, 2]"]);
  });
  it("records each step: allocation, property reads and writes, with their place in the line", () => {
    const code = "const xs = [5, 6];\nxs[0] = xs[1];";
    const events = run(code).steps.map((s) => s.event);
    expect(events.map((e) => e.type)).toEqual([
      "heap-allocate",
      "declare",
      "read",
      "read",
      "property-read",
      "property-write",
      "complete",
    ]);
    const write = events[5];
    expect(write).toMatchObject({
      objectId: "#1",
      key: "0",
      previousValue: 5,
      value: 6,
      source: { kind: "heap", id: "#1", key: "1" },
    });
    expect(
      code.split("\n")[1].slice(events[4].span!.start, events[4].span!.end),
    ).toBe("xs[1]");
  });
  it("keeps earlier snapshots untouched, and shares an object's copy until it changes", () => {
    const steps = run("const xs = [1];\nconst n = 1;\nxs[0] = 9;").steps;
    const at = (type: string) => steps.find((s) => s.event.type === type)!;
    expect(at("heap-allocate").state.heap[0].entries[0].value).toBe(1);
    expect(steps.at(-1)!.state.heap[0].entries[0].value).toBe(9);
    const declareN = steps.filter((s) => s.event.type === "declare")[1];
    expect(declareN.state.heap[0]).toBe(at("heap-allocate").state.heap[0]);
  });
  it("lets go of a box once nothing points to it", () => {
    const steps = run("let xs = [1];\nxs = null;\nconsole.log(1);").steps;
    expect(
      steps.find((s) => s.event.type === "assign")!.state.heap,
    ).toHaveLength(1);
    expect(
      steps.find((s) => s.event.type === "console")!.state.heap,
    ).toHaveLength(0);
  });
  it("keeps a box alive through a closure, and through another box", () => {
    expect(
      last(
        "function make() {\n  const data = [1];\n  return () => data;\n}\nconst get = make();",
      ).heap,
    ).toHaveLength(1);
    expect(last("const o = { inner: { n: 1 } };").heap).toHaveLength(2);
  });
  it("explains the mistakes beginners make", () => {
    expect(interpret("let o;\no.name;").error?.message).toMatch(
      /Cannot read properties of undefined \(reading 'name'\)/,
    );
    expect(interpret("const n = 5;\nn.x = 1;").error?.message).toMatch(
      /only arrays and objects/i,
    );
    expect(interpret("const xs = [];\nxs[3] = 1;").error?.message).toMatch(
      /holes/,
    );
  });
  it("still keeps the host out, and says what is not here yet", () => {
    for (const source of [
      "window.alert(1)",
      "const xs = [1];\nxs.flatMap(1);",
      "class A {\n  static m() {}\n}",
      "const o = { get x() { return 1; } };",
      "const d = new Date();",
      "const xs = [1, , 2];",
    ])
      expect(interpret(source).error?.message).toBeTruthy();
  });
  it("has no host to reach: a name resolves in the program's own scopes or not at all", () => {
    for (const name of ["window", "document", "globalThis", "process"]) {
      expect(interpret(`${name}.secret;`).error?.message).toMatch(
        /is not defined|is not available in the visualizer/,
      );
      // As in JavaScript, mentioning it in code that never runs is no error.
      expect(interpret(`if (false) { ${name}.secret; }`).error).toBeUndefined();
    }
    expect(
      interpret("const o = {};\no.constructor;").steps.at(-2)?.event,
    ).toMatchObject({ type: "property-read", value: undefined });
    expect(
      interpret('const o = {};\no["__proto__"] = 1;\nconsole.log(o.toString);')
        .error,
    ).toBeUndefined();
  });
  it("cannot be grown past the heap budget, nor can the program catch that", () => {
    const trace = interpret(
      'let i = 0;\nlet keep = { next: null };\ntry {\n  while (true) {\n    keep = { next: keep };\n    i++;\n  }\n} catch (e) {\n  console.log("swallowed");\n}',
    );
    expect(trace.error?.message).toMatch(/more than 200 objects/);
  });
});
