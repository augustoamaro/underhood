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
    .state.console.map((e) => e.values.map((v) => formatValue(v)).join(" "));
const types = (code: string) => interpret(code).steps.map((s) => s.event.type);

describe("throw, try, catch, finally", () => {
  it("jumps from the throw to the catch, skipping what was left", () => {
    const code =
      'try {\n  console.log("a");\n  throw "boom";\n  console.log("never");\n} catch (e) {\n  console.log("caught", e);\n}\nconsole.log("after");';
    expect(output(code)).toEqual(['"a"', '"caught" "boom"', '"after"']);
    const events = types(code);
    expect(events).toContain("throw");
    expect(events.indexOf("catch")).toBeGreaterThan(events.indexOf("throw"));
  });
  it("unwinds the call stack on the way to the catch", () => {
    const code =
      "function inner() {\n  throw 1;\n}\nfunction outer() {\n  inner();\n}\ntry {\n  outer();\n} catch (e) {\n  console.log(e);\n}";
    const trace = run(code);
    const caught = trace.steps.find((s) => s.event.type === "catch")!;
    expect(caught.state.stack).toHaveLength(1);
    expect(caught.event).toMatchObject({ value: 1, line: 9, unwound: 2 });
    expect(output(code)).toEqual(["1"]);
  });
  it("always runs finally: after try, after catch, and on the way out", () => {
    expect(
      output(
        'function f() {\n  try {\n    return "r";\n  } finally {\n    console.log("cleanup");\n  }\n}\nconsole.log(f());\ntry {\n  throw 0;\n} catch (e) {\n  console.log("c");\n} finally {\n  console.log("f");\n}',
      ),
    ).toEqual(['"cleanup"', '"r"', '"c"', '"f"']);
  });
  it("reports a throw nobody catches as the program's error", () => {
    const trace = interpret('let a = 1;\nthrow "unhandled";');
    expect(trace.error).toMatchObject({ line: 2 });
    expect(trace.error?.message).toMatch(/Uncaught "unhandled"/);
    // The throw is shown, then the program stops on the error.
    expect(trace.steps.map((s) => s.event.type).slice(-2)).toEqual([
      "throw",
      "error",
    ]);
  });
  it("catches the interpreter's own runtime errors too", () => {
    expect(
      output(
        'try {\n  missing + 1;\n} catch (e) {\n  console.log("caught");\n}',
      ),
    ).toEqual(['"caught"']);
  });
  it("never lets a catch swallow the execution budget", () => {
    expect(
      interpret("while (true) {\n  try {\n    throw 1;\n  } catch (e) {}\n}")
        .error?.message,
    ).toMatch(/more than 5,000 steps/);
  });
});

describe("switch", () => {
  const code = (n: number) =>
    `const n = ${n};\nswitch (n) {\n  case 1:\n    console.log("one");\n    break;\n  case 2:\n    console.log("two");\n  case 3:\n    console.log("three");\n    break;\n  default:\n    console.log("other");\n}`;
  it("enters the matching case and stops at break", () => {
    expect(output(code(1))).toEqual(['"one"']);
  });
  it("falls through to the next case without a break", () => {
    expect(output(code(2))).toEqual(['"two"', '"three"']);
  });
  it("uses default when nothing matches, and compares strictly", () => {
    expect(output(code(9))).toEqual(['"other"']);
    expect(
      output(
        'switch ("1") {\n  case 1:\n    console.log("number");\n    break;\n  default:\n    console.log("text");\n}',
      ),
    ).toEqual(['"text"']);
  });
  it("shows each comparison it makes", () => {
    const tests = interpret(code(2)).steps.filter(
      (s) => s.event.type === "condition",
    );
    expect(
      tests.map((s) => s.event.type === "condition" && s.event.result),
    ).toEqual([false, true]);
  });
});

describe("var", () => {
  it("is hoisted as undefined and belongs to the function, not the block", () => {
    expect(
      output("console.log(a);\nif (true) {\n  var a = 1;\n}\nconsole.log(a);"),
    ).toEqual(["undefined", "1"]);
  });
  it("may be declared twice", () => {
    expect(output("var x = 1;\nvar x = 2;\nconsole.log(x);")).toEqual(["2"]);
  });
  it("lives in its function's scope", () => {
    const trace = interpret(
      "function f() {\n  if (true) {\n    var inner = 5;\n  }\n  return inner;\n}\nconsole.log(f());\nconsole.log(inner);",
    );
    expect(trace.steps.some((s) => s.event.type === "console")).toBe(true);
    expect(trace.error?.message).toMatch(/'inner' is not defined/);
  });
});

describe("errors the engine throws are Error objects", () => {
  it("gives catch a TypeError with its name and message", () => {
    expect(
      output(
        "try {\n  const o = undefined;\n  o.x;\n} catch (e) {\n  console.log(e instanceof TypeError, e instanceof Error, e.name, e.message);\n}",
      ),
    ).toEqual([
      'true true "TypeError" "Cannot read properties of undefined (reading \'x\')."',
    ]);
  });
  it("gives catch a ReferenceError for a name used too early or never declared", () => {
    expect(
      output(
        "try {\n  y;\n  let y = 1;\n} catch (e) {\n  console.log(e.name, e instanceof ReferenceError);\n}\ntry {\n  missing;\n} catch (e) {\n  console.log(e.name);\n}",
      ),
    ).toEqual(['"ReferenceError" true', '"ReferenceError"']);
  });
  it("gives catch a SyntaxError when JSON.parse fails", () => {
    expect(
      output(
        'try {\n  JSON.parse("{bad");\n} catch (e) {\n  console.log(e.name, typeof e.message);\n}',
      ),
    ).toEqual(['"SyntaxError" "string"']);
  });
  it("gives catch a RangeError for an impossible array length", () => {
    expect(
      output(
        "const a = [1];\ntry {\n  a.length = -1;\n} catch (e) {\n  console.log(e.name);\n}",
      ),
    ).toEqual(['"RangeError"']);
  });
  it("names errors the program makes itself", () => {
    expect(
      output(
        'const e = new TypeError("x");\nconsole.log(e.name, e.message, String(e));',
      ),
    ).toEqual(['"TypeError" "x" "TypeError: x"']);
  });
});
