import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { formatValue, valueType } from "../src/trace/events";

const run = (code: string) => {
  const trace = interpret(code);
  expect(trace.error).toBeUndefined();
  return trace;
};
const output = (code: string) =>
  run(code)
    .steps.at(-1)!
    .state.console.map((e) => e.values.map((v) => formatValue(v)).join(" "));

describe("functions as values", () => {
  it("calls arrow functions, with expression and block bodies", () => {
    expect(
      output(
        "const double = (n) => n * 2;\nconst add = (a, b) => {\n  return a + b;\n};\nconsole.log(double(4), add(1, 2));",
      ),
    ).toEqual(["8 3"]);
  });
  it("calls function expressions, named or anonymous, and IIFEs", () => {
    expect(
      output(
        "const sq = function (x) {\n  return x * x;\n};\nconst r = (function () {\n  return 7;\n})();\nconsole.log(sq(3), r);",
      ),
    ).toEqual(["9 7"]);
  });
  it("passes a function as an argument", () => {
    expect(
      output(
        "function twice(f, x) {\n  return f(f(x));\n}\nfunction inc(n) {\n  return n + 1;\n}\nconsole.log(twice(inc, 1), twice((n) => n * 3, 2));",
      ),
    ).toEqual(["3 18"]);
  });
  it("recurses through a const that holds an arrow function", () => {
    expect(
      output(
        "const fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));\nconsole.log(fact(5));",
      ),
    ).toEqual(["120"]);
  });
  it("fills in default parameters only when the argument is undefined", () => {
    expect(
      output(
        'function greet(name = "you", mark = "!") {\n  return "hi " + name + mark;\n}\nconsole.log(greet(), greet("Ana"), greet(undefined, "?"));',
      ),
    ).toEqual(['"hi you!" "hi Ana!" "hi you?"']);
  });
  it("describes a function value: typeof, truthiness, identity", () => {
    expect(
      output(
        "function f() {}\nconst g = f;\nconst h = () => 1;\nconsole.log(typeof f, f === g, f === h, !f);",
      ),
    ).toEqual(['"function" true false false']);
    const stored = run("const h = (a, b) => a;").steps.at(-2)!.state.contexts[0]
      .variables[0].value;
    expect(valueType(stored)).toBe("function");
    expect(formatValue(stored)).toBe("ƒ h(a, b)");
  });
  it("reports calling something that is not a function", () => {
    expect(interpret("const n = 3;\nn();").error?.message).toMatch(
      /'n' is not a function/,
    );
    expect(interpret("eval(1);").error?.message).toMatch(
      /nothing with that name is defined/,
    );
  });
});

describe("closures", () => {
  const counter =
    "function make() {\n  let n = 0;\n  function inc() {\n    n++;\n    return n;\n  }\n  return inc;\n}\nconst a = make();\nconst b = make();\nconsole.log(a(), a(), b());";
  it("keeps the variables of a function that has already returned", () => {
    expect(output(counter)).toEqual(["1 2 1"]);
  });
  it("shows the kept scope in memory, and who keeps it alive", () => {
    const trace = run(counter);
    const afterFirst = trace.steps.find(
      (s) => s.event.type === "declare" && s.event.name === "a",
    )!;
    const kept = afterFirst.state.contexts.filter((c) => c.kind === "closure");
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ keptAliveBy: ["a"] });
    expect(kept[0].variables).toMatchObject([
      { name: "n", value: 0 },
      { name: "inc", kind: "function" },
    ]);
    // The call stack is back to global: the frame left, its variables did not.
    expect(afterFirst.state.stack).toHaveLength(1);
    const end = trace.steps
      .at(-1)!
      .state.contexts.filter((c) => c.kind === "closure");
    expect(
      end.map((c) => c.variables.find((v) => v.name === "n")!.value),
    ).toEqual([2, 1]);
  });
  it("says which scope each stored function was born in", () => {
    const state = run(counter).steps.at(-1)!.state;
    const globals = state.contexts[0].variables;
    const kept = state.contexts.filter((c) => c.kind === "closure");
    expect(globals.find((v) => v.name === "make")!.scopeId).toBe("global");
    expect(globals.find((v) => v.name === "a")!.scopeId).toBe(kept[0].id);
    expect(globals.find((v) => v.name === "b")!.scopeId).toBe(kept[1].id);
  });
  it("lets go of a scope once nothing can reach it any more", () => {
    const trace = run(
      "function make() {\n  let n = 0;\n  return () => n;\n}\nlet f = make();\nf = null;\nconsole.log(1);",
    );
    const closuresAt = (type: string) =>
      trace.steps
        .findLast((s) => s.event.type === type)!
        .state.contexts.filter((c) => c.kind === "closure").length;
    expect(closuresAt("declare")).toBe(1);
    expect(closuresAt("console")).toBe(0);
  });
  it("does not keep scopes that nothing captured", () => {
    const trace = run("function f(a) {\n  return a + 1;\n}\nconst r = f(1);");
    expect(
      trace.steps.some((s) =>
        s.state.contexts.some((c) => c.kind === "closure"),
      ),
    ).toBe(false);
  });
  it("gives every for iteration its own binding, as JavaScript does", () => {
    expect(
      output(
        "let first = null;\nlet last = null;\nfor (let i = 0; i < 3; i++) {\n  if (i === 0) first = () => i;\n  last = () => i;\n}\nconsole.log(first(), last());",
      ),
    ).toEqual(["0 2"]);
  });
  it("curries: a function that returns a function, called at once", () => {
    expect(
      output("const add = (a) => (b) => a + b;\nconsole.log(add(2)(5));"),
    ).toEqual(["7"]);
  });
});
