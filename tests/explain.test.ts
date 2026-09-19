import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { explainValue } from "../src/trace/explain";

const chain = (code: string, name: string, inputs: string[] = []) => {
  const steps = interpret(code, { inputs }).steps;
  const last = steps.length - 1;
  const variable = steps[last].state.contexts
    .flatMap((c) => c.variables)
    .find((v) => v.name === name)!;
  return explainValue(steps, last, variable.id).map((i) => {
    const e = steps[i].event;
    return `${e.type}@${e.line}`;
  });
};

describe("why does this variable hold this value?", () => {
  it("ends at the literal in the code", () => {
    expect(chain("let a = 7;", "a")).toEqual(["declare@1"]);
  });
  it("walks back through a computation to the variables it read", () => {
    expect(chain("let a = 2;\nlet b = 3;\nconst c = a * b;", "c")).toEqual([
      "declare@3",
      "evaluate@3",
      "read@3",
      "declare@1",
      "read@3",
      "declare@2",
    ]);
  });
  it("explains the latest write, not the first", () => {
    expect(chain("let i = 0;\ni = 5;\ni++;", "i")).toEqual([
      "assign@3",
      "read@3",
      "assign@2",
    ]);
  });
  it("follows a value back out of the function that returned it", () => {
    const steps = chain(
      "function double(n) {\n  return n * 2;\n}\nconst r = double(4);",
      "r",
    );
    expect(steps[0]).toBe("declare@4");
    expect(steps).toContain("return@2");
    expect(steps).toContain("evaluate@2");
    // …and the parameter came from the call.
    expect(steps).toContain("function-enter@1");
  });
  it("reaches the prompt answer and the conversion applied to it", () => {
    expect(chain('const n = Number(prompt("n?"));', "n", ["4"])).toEqual([
      "declare@1",
      "evaluate@1",
      "input-response@1",
    ]);
  });
  it("walks through the heap: the entry that was read, and who wrote it", () => {
    expect(
      chain("const xs = [1, 2];\nxs[1] = 7;\nconst n = xs[1];", "n"),
    ).toEqual(["declare@3", "property-read@3", "property-write@2"]);
    expect(chain("const xs = [1, 2];\nconst n = xs[0];", "n")).toEqual([
      "declare@2",
      "property-read@2",
      "heap-allocate@1",
    ]);
    // A reference leads back to the moment its box was created.
    expect(chain("const a = [1];\nconst b = a;", "b")).toEqual([
      "declare@2",
      "read@2",
      "declare@1",
      "heap-allocate@1",
    ]);
  });
  it("tells equal operands apart: each came from its own computation", () => {
    const steps = chain(
      "const a = 5;\nconst b = 3;\nconst ok = a > 0 && b > 0;",
      "ok",
    );
    // &&, then a > 0 and b > 0: two answers of true, from two comparisons.
    expect(steps.filter((s) => s === "evaluate@3")).toHaveLength(3);
    expect(steps).toContain("declare@1");
    expect(steps).toContain("declare@2");
  });
  it("stays finite in a long loop", () => {
    const steps = chain(
      "let t = 0;\nfor (let i = 0; i < 50; i++) {\n  t = t + i;\n}",
      "t",
    );
    expect(steps.length).toBeLessThanOrEqual(24);
    expect(steps[0]).toBe("assign@3");
  });
});
