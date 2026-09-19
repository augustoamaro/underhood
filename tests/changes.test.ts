import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { describeChanges } from "../src/trace/changes";
import { initialState } from "../src/trace/events";

const changesAt = (code: string, type: string, nth = 0) => {
  const steps = interpret(code).steps;
  const index = steps.findIndex(
    (s, i) =>
      s.event.type === type &&
      steps.slice(0, i + 1).filter((x) => x.event.type === type).length ===
        nth + 1,
  );
  return describeChanges(
    steps[index - 1]?.state ?? initialState,
    steps[index].state,
  );
};

describe("what changed in this step", () => {
  it("names a new variable and a changed one", () => {
    expect(changesAt("let i = 0;\ni++;", "declare")).toEqual([
      { kind: "created", text: "i = 0" },
    ]);
    expect(changesAt("let i = 0;\ni++;", "assign")).toEqual([
      { kind: "changed", text: "i: 0 → 1" },
    ]);
  });
  it("reports output, and frames entering and leaving the stack", () => {
    const code = "function f() {\n  return 1;\n}\nconsole.log(f());";
    expect(changesAt(code, "function-call")).toEqual([
      { kind: "created", text: "stack + f()" },
    ]);
    expect(changesAt(code, "function-exit")).toEqual([
      { kind: "removed", text: "stack − f()" },
    ]);
    expect(changesAt(code, "console")).toEqual([
      { kind: "created", text: "console + 1" },
    ]);
  });
  it("says when variables go away with their scope", () => {
    expect(changesAt("{\n  let a = 1;\n  let b = 2;\n}", "scope-exit")).toEqual(
      [{ kind: "removed", text: "a, b released" }],
    );
  });
  it("stays quiet when a step only moves or compares values", () => {
    expect(changesAt("let i = 0;\nif (i < 1) {}", "condition")).toEqual([]);
  });
  it("tells a closure's kept variable from a released one", () => {
    const code =
      "function make() {\n  let n = 0;\n  return () => n;\n}\nconst f = make();";
    // The frame leaves the stack, but n is kept: it must not be reported lost.
    expect(changesAt(code, "function-exit")).toEqual([
      { kind: "removed", text: "stack − make()" },
    ]);
  });
});
