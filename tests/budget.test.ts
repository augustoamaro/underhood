import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";

const example = (id: string) => examples.find((e) => e.id === id)!.code;

describe("execution budget", () => {
  it("leaves room to experiment with the template example", () => {
    const trace = interpret(example("template").replace("<= 12", "<= 400"));
    expect(trace.error).toBeUndefined();
    expect(trace.steps.at(-1)?.event.type).toBe("complete");
  });
  it("lets the input example count from 1 to 100", () => {
    const trace = interpret(example("input"), { inputs: ["1", "100", "1"] });
    expect(trace.error).toBeUndefined();
    expect(trace.steps.at(-1)?.state.console).toHaveLength(100);
  });
  it("does not accuse a long, finite program of looping forever", () => {
    const trace = interpret(
      "let i = 0;\nwhile (i < 100000) {\n  console.log(i);\n  i++;\n}",
    );
    expect(trace.error?.message).toMatch(/more than 5,000 steps/);
    expect(trace.error?.message).toMatch(/smaller numbers/i);
    expect(trace.error?.message).toMatch(/stopping condition/i);
    expect(trace.error?.message).not.toMatch(/^Execution limit reached/);
  });
  it("still stops a loop that never ends, on the loop's line", () => {
    const trace = interpret("let n = 0;\nwhile (true) {\n  n++;\n}");
    expect(trace.error?.message).toMatch(/more than 5,000 steps/);
    expect(trace.steps.length).toBeLessThanOrEqual(5000);
  });
  it("keeps a long trace cheap by sharing console output between snapshots", () => {
    const trace = interpret(
      "let i = 0;\nwhile (i < 200) {\n  console.log(i);\n  i++;\n}",
    );
    expect(trace.error).toBeUndefined();
    const steps = trace.steps;
    const log = steps.findIndex((s) => s.event.type === "console");
    // Unchanged output is the same array; a new line never edits an old one.
    expect(steps[log + 1].state.console).toBe(steps[log].state.console);
    const before = steps[log].state.console;
    const next = steps.findIndex(
      (s, i) => i > log && s.event.type === "console",
    );
    expect(steps[next].state.console).not.toBe(before);
    expect(before).toHaveLength(1);
    expect(steps[next].state.console).toHaveLength(2);
  });
  it("copies a box only when it changes, even in the longest array loop", () => {
    const trace = interpret(
      "const xs = [];\nconst other = [1, 2, 3];\nfor (let i = 0; i < 100; i++) {\n  xs.push(i);\n}",
    );
    expect(trace.error).toBeUndefined();
    const copies = (id: string) =>
      new Set(
        trace.steps.flatMap((s) => s.state.heap.filter((o) => o.id === id)),
      ).size;
    // A box nobody writes to is one object for the whole trace.
    expect(copies("#2")).toBe(1);
    // The one that grows is copied per write, not per step.
    const writes = trace.steps.filter(
      (s) => s.event.type === "property-write",
    ).length;
    expect(writes).toBeGreaterThanOrEqual(100);
    expect(copies("#1")).toBeLessThanOrEqual(writes + 1);
    expect(trace.steps.length).toBeGreaterThan(copies("#1") * 3);
  });
  it("records an answered prompt without rewriting earlier snapshots", () => {
    const trace = interpret('const a = prompt("A");\nconsole.log(a);', {
      inputs: ["x"],
    });
    const request = trace.steps.find((s) => s.event.type === "input-request")!;
    const response = trace.steps.find(
      (s) => s.event.type === "input-response",
    )!;
    expect(request.state.inputs[0].value).toBeUndefined();
    expect(response.state.inputs[0].value).toBe("x");
  });
});

describe("failed programs", () => {
  it("emits nothing after the step that failed but the error itself", () => {
    const trace = interpret("let a = 1;\n{\n  let b = 2;\n  b = c;\n}");
    expect(trace.error?.message).toMatch(/'c' is not defined/);
    expect(trace.steps.map((s) => s.event.type)).toEqual([
      "declare",
      "declare",
      "error",
    ]);
    // The error step keeps the state of the moment it happened.
    expect(trace.steps[2].state).toBe(trace.steps[1].state);
  });
  it("still closes a block scope when a function returns from inside it", () => {
    const trace = interpret(
      "function f(n) {\n  {\n    let k = n;\n    return k;\n  }\n}\nf(1);",
    );
    expect(trace.error).toBeUndefined();
    const types = trace.steps.map((s) => s.event.type);
    expect(types.indexOf("scope-exit")).toBeGreaterThan(
      types.indexOf("return"),
    );
  });
});
