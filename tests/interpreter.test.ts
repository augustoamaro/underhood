import { describe, expect, it } from "vitest";
import { interpret, MAX_EVENTS } from "../src/interpreter/interpreter";

describe("phase 1: observable values and replayable state", () => {
  it("declares, reads, updates and outputs a value in execution order", () => {
    const trace = interpret("let i = 0;\ni++;\nconsole.log(i);");
    expect(trace.error).toBeUndefined();
    expect(trace.steps.map((s) => s.event.type)).toEqual([
      "declare",
      "read",
      "assign",
      "read",
      "console",
      "complete",
    ]);
    expect(trace.steps[0].state.contexts[0].variables).toMatchObject([
      { name: "i", value: 0 },
    ]);
    expect(trace.steps[2].state.contexts[0].variables).toMatchObject([
      { name: "i", value: 1 },
    ]);
    expect(
      trace.steps
        .at(-1)
        ?.state.console.map((entry: { values: unknown[] }) => entry.values),
    ).toEqual([[1]]);
    // Later mutation must never alter a previous snapshot.
    expect(trace.steps[0].state.contexts[0].variables[0].value).toBe(0);
    expect(trace.steps[0].event.line).toBe(1);
  });

  it("uses JS primitive semantics and respects constant bindings", () => {
    expect(
      interpret('console.log("a" + 2, 2 * 3);')
        .steps.map((s) => s.event)
        .find((e) => e.type === "console")?.values,
    ).toEqual(["a2", 6]);
    expect(interpret("const score = 10; score = 20;").error?.message).toMatch(
      /constant/i,
    );
  });

  it("rejects unsupported host access and syntax even in unvisited branches", () => {
    for (const source of [
      "window.alert(1)",
      'eval("1")',
      'new Function("1")',
      'if (false) { fetch("/api"); }',
      "class Box {\n  get x() {\n    return 1;\n  }\n}",
      "const d = new Date();",
    ]) {
      expect(interpret(source).error?.message).toBeTruthy();
    }
    expect(interpret("let = ;").error?.line).toBe(1);
  });

  it("reports a syntax error's column in words, not as the parser's (line:col)", () => {
    const error = interpret("let x = 1;\nx = = 2;").error!;
    expect(error.line).toBe(2);
    expect(error.message).toBe("Unexpected token, at column 5.");
    // Some parser messages already end in a full stop.
    expect(interpret("let a = 1\nlet b = 2 3").error!.message).toBe(
      "Missing semicolon, at column 10.",
    );
  });
});

describe("phase 2: decisions and block lifetime", () => {
  it.each([
    [20, "adult"],
    [12, "minor"],
  ])("chooses the correct branch for age %s", (age, output) => {
    const trace = interpret(
      `const age = ${age}; if (age >= 18) { console.log("adult"); } else { console.log("minor"); }`,
    );
    expect(trace.error).toBeUndefined();
    expect(
      trace.steps
        .at(-1)
        ?.state.console.map((entry: { values: unknown[] }) => entry.values),
    ).toEqual([[output]]);
    expect(
      trace.steps.map((s) => s.event).find((e) => e.type === "condition")
        ?.result,
    ).toBe(age >= 18);
  });
  it("respects shadowing, temporal dead zones and short-circuiting", () => {
    const trace = interpret(
      "let x = 1; if (true) { let x = 2; console.log(x); } console.log(x); false && x++;",
    );
    expect(trace.error).toBeUndefined();
    expect(
      trace.steps
        .at(-1)
        ?.state.console.map((entry: { values: unknown[] }) => entry.values),
    ).toEqual([[2], [1]]);
    expect(
      interpret("let x = 1; { console.log(x); let x = 2; }").error?.message,
    ).toMatch(/before initialization/);
  });
});

describe("phase 3: while", () => {
  it("visits the condition four times, enters three times and returns physically to the condition", () => {
    const trace = interpret(
      "let i = 0;\nwhile (i < 3) {\n console.log(i);\n i++;\n}",
    );
    expect(trace.error).toBeUndefined();
    expect(
      trace.steps
        .at(-1)
        ?.state.console.map((entry: { values: unknown[] }) => entry.values),
    ).toEqual([[0], [1], [2]]);
    expect(
      trace.steps
        .map((s) => s.event)
        .filter((e) => e.type === "condition")
        .map((e) => e.result),
    ).toEqual([true, true, true, false]);
    expect(
      trace.steps.filter((s) => s.event.type === "loop-back"),
    ).toHaveLength(3);
    expect(
      trace.steps.filter((s) => s.event.type === "loop-exit"),
    ).toHaveLength(1);
    expect(trace.steps.at(-1)?.state.contexts[0].variables[0].value).toBe(3);
  });
  it("stops an infinite loop within a bounded trace", () => {
    const trace = interpret("while (true) {}");
    expect(trace.error?.message).toMatch(/stopping condition/i);
    expect(trace.steps.length).toBeLessThanOrEqual(MAX_EVENTS);
  });
});

describe("phase 4: for", () => {
  it("initializes once and exposes body, update, return and exit stages", () => {
    const trace = interpret("for (let i = 0; i < 3; i++) { console.log(i); }");
    expect(trace.error).toBeUndefined();
    expect(
      trace.steps
        .at(-1)
        ?.state.console.map((entry: { values: unknown[] }) => entry.values),
    ).toEqual([[0], [1], [2]]);
    expect(
      trace.steps.filter((s) => s.event.type === "loop-initialize"),
    ).toHaveLength(1);
    expect(
      trace.steps.filter((s) => s.event.type === "loop-update"),
    ).toHaveLength(3);
    expect(trace.steps.at(-1)?.state.contexts).toHaveLength(1);
    expect(
      interpret("for (let i = 0; i < 1; i++) {} console.log(i);").error
        ?.message,
    ).toMatch(/not defined/);
  });
  it("bounds for loops even without a condition or update", () => {
    expect(interpret("for (;;) {}").error?.message).toMatch(
      /stopping condition/i,
    );
  });
});

describe("phase 5: functions, parameters, stack and returns", () => {
  it("transfers arguments, computes, returns, pops the frame, then assigns to the caller", () => {
    const trace = interpret(
      "function sum(a, b) {\n const total = a + b;\n return total;\n}\nconst result = sum(2, 3);\nconsole.log(result);",
    );
    expect(trace.error).toBeUndefined();
    const entered = trace.steps.find((s) => s.event.type === "function-enter");
    expect(entered?.state.stack.map((f: { name: string }) => f.name)).toEqual([
      "global",
      "sum",
    ]);
    expect(entered?.state.contexts[1].variables).toMatchObject([
      { name: "a", value: 2 },
      { name: "b", value: 3 },
    ]);
    expect(
      trace.steps.find((s) => s.event.type === "evaluate")?.event,
    ).toMatchObject({ resolved: "2 + 3", value: 5 });
    expect(
      trace.steps.map((s) => s.event).find((e) => e.type === "return")?.value,
    ).toBe(5);
    const types = trace.steps.map((s) => s.event.type);
    const exit = types.indexOf("function-exit");
    expect(trace.steps[exit].state.stack).toHaveLength(1);
    expect(trace.steps[exit + 1].event).toMatchObject({
      type: "declare",
      name: "result",
      value: 5,
    });
    expect(
      trace.steps
        .at(-1)
        ?.state.console.map((entry: { values: unknown[] }) => entry.values),
    ).toEqual([[5]]);
    expect(entered?.state.contexts[1].variables).toHaveLength(2);
  });
  it("supports TypeScript annotations and implicit undefined returns", () => {
    const trace = interpret(
      "function sum(a: number, b: number): number { return a + b; } const result: number = sum(2, 3); function noop() {} console.log(result, noop());",
    );
    expect(trace.error).toBeUndefined();
    expect(trace.steps.at(-1)?.state.console[0].values).toEqual([5, undefined]);
  });
  it("returns from nested blocks and loops without executing following statements", () => {
    const trace = interpret(
      "function first() { for (let i = 0; i < 5; i++) { if (i === 2) { return i; } } return 9; } console.log(first());",
    );
    expect(trace.error).toBeUndefined();
    expect(trace.steps.at(-1)?.state.console[0].values).toEqual([2]);
    expect(trace.steps.at(-1)?.state.contexts).toHaveLength(1);
  });
  it("uses lexical lookup and hoists function declarations", () => {
    const trace = interpret(
      "let x = 1; console.log(read()); function read() { return x; } function call() { let x = 9; return read(); } console.log(call());",
    );
    expect(trace.error).toBeUndefined();
    expect(
      trace.steps
        .at(-1)
        ?.state.console.map((entry: { values: unknown[] }) => entry.values),
    ).toEqual([[1], [1]]);
  });
  it("bounds recursion and preserves a helpful error", () => {
    expect(
      interpret("function again() { return again(); } again();").error?.message,
    ).toMatch(/call.*limit/i);
  });
});

describe("bounded and accurate evaluation", () => {
  it("stops exponential string growth before it can exhaust memory", () => {
    const trace = interpret(
      'let s = "x"; for (let i = 0; i < 20; i++) { s += s; }',
    );
    expect(trace.error?.message).toMatch(/value.*limit/i);
  });
  it("reports the outer function result when a call is used as a condition", () => {
    const trace = interpret(
      "function check() { const n = 1 + 2; return false; } if (check()) { console.log(1); }",
    );
    const condition = trace.steps
      .map((s) => s.event)
      .find((e) => e.type === "condition");
    expect(condition).toMatchObject({
      expression: "check()",
      resolved: "false",
      result: false,
    });
  });
  it("rejects non-name calls even in an unvisited branch", () => {
    expect(interpret("if (false) { (1)(); }").error?.message).toMatch(
      /not supported/,
    );
  });
});

describe("execution indicator locations", () => {
  it("enters the loop body and leaves via the closing brace", () => {
    const trace = interpret(
      "let i = 0;\nwhile (i < 1) {\n i++;\n}\nconsole.log(i);",
    );
    expect(
      trace.steps.find((s) => s.event.type === "loop-body-enter")?.event.line,
    ).toBe(3);
    expect(
      trace.steps.find((s) => s.event.type === "loop-exit")?.event.line,
    ).toBe(4);
  });
  it("enters the chosen branch at its first statement", () => {
    const trace = interpret(
      "if (false) {\n console.log(1);\n} else {\n console.log(2);\n}",
    );
    expect(trace.steps.find((s) => s.event.type === "branch")?.event.line).toBe(
      4,
    );
  });
});

describe("review regressions", () => {
  it("knows the types of primitive built-ins without bypassing shadowed bindings", () => {
    const trace = interpret(
      'console.log(typeof NaN, typeof Infinity, typeof undefined, typeof missing); { const NaN = "local"; console.log(typeof NaN); }',
    );
    expect(trace.error).toBeUndefined();
    expect(
      trace.steps.at(-1)?.state.console.map((entry) => entry.values),
    ).toEqual([["number", "number", "undefined", "undefined"], ["string"]]);
    expect(
      interpret("{ console.log(typeof NaN); let NaN = 2; }").error?.message,
    ).toMatch(/before initialization/);
  });
  it("uses the last hoisted declaration and allows functions to replace parameters", () => {
    const trace = interpret(
      "console.log(f()); function f() { return 1; } function f() { return 2; } function g(x) { function x() { return 3; } return x(); } console.log(g(0));",
    );
    expect(trace.error).toBeUndefined();
    expect(
      trace.steps.at(-1)?.state.console.map((entry) => entry.values),
    ).toEqual([[2], [3]]);
  });
  it("rejects ambient declarations because they do not create runtime bindings", () => {
    expect(
      interpret("declare let x: number; console.log(x);").error?.message,
    ).toMatch(/not supported/);
  });
});
