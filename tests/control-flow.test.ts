import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { describeEvent } from "../src/trace/describeEvent";

const output = (code: string) => {
  const trace = interpret(code);
  expect(trace.error).toBeUndefined();
  return trace.steps.at(-1)!.state.console.map((e) => e.values.join(" "));
};
const types = (code: string) => interpret(code).steps.map((s) => s.event.type);

describe("break", () => {
  it("leaves a while loop immediately", () => {
    expect(
      output(
        'let i = 0;\nwhile (true) {\n  i++;\n  if (i > 2) break;\n  console.log(i);\n}\nconsole.log("done", i);',
      ),
    ).toEqual(["1", "2", "done 3"]);
  });
  it("records the break, then an exit that names it as the reason", () => {
    const trace = interpret("while (true) {\n  break;\n}");
    const events = trace.steps.map((s) => s.event);
    expect(events.map((e) => e.type)).toEqual([
      "condition",
      "loop-body-enter",
      "loop-break",
      "loop-exit",
      "complete",
    ]);
    const exit = events[3];
    expect(exit).toMatchObject({ reason: "break", iteration: 1 });
    expect(describeEvent(exit).detail).not.toMatch(/condition is false/i);
    expect(events[2]).toMatchObject({ line: 2, loopKind: "while" });
  });
  it("skips the for update and only leaves the innermost loop", () => {
    expect(
      output(
        "for (let a = 0; a < 2; a++) {\n  for (let b = 0; b < 5; b++) {\n    if (b === 1) break;\n    console.log(a, b);\n  }\n}",
      ),
    ).toEqual(["0 0", "1 0"]);
  });
  it("closes the block scope it leaves", () => {
    const events = types(
      "while (true) {\n  let seen = 1;\n  break;\n}\nconsole.log(1);",
    );
    expect(events.indexOf("scope-exit")).toBeGreaterThan(
      events.indexOf("loop-break"),
    );
    expect(events.indexOf("scope-exit")).toBeLessThan(
      events.indexOf("loop-exit"),
    );
  });
  it("names break as the reason even when the body had variables to discard", () => {
    for (const code of [
      "while (true) {\n  let seen = 1;\n  break;\n}",
      "for (let i = 0; i < 9; i++) {\n  const k = i;\n  if (k === 1) break;\n}",
      "do {\n  let seen = 1;\n  break;\n} while (true);",
    ]) {
      const exit = interpret(code).steps.find(
        (s) => s.event.type === "loop-exit",
      )!.event;
      expect(exit).toMatchObject({ reason: "break" });
    }
  });
  it("names the condition when an inner break is not this loop's", () => {
    const exits = interpret(
      "for (let a = 0; a < 1; a++) {\n  while (true) {\n    break;\n  }\n}",
    )
      .steps.map((s) => s.event)
      .filter((e) => e.type === "loop-exit");
    expect(exits).toMatchObject([{ reason: "break" }, { reason: "condition" }]);
  });
  it("rejects labels with a clear message", () => {
    expect(
      interpret("outer: while (true) {\n  break outer;\n}").error?.message,
    ).toMatch(/not supported/);
  });
});

describe("continue", () => {
  it("skips the rest of a while body and re-checks the condition", () => {
    expect(
      output(
        "let i = 0;\nwhile (i < 4) {\n  i++;\n  if (i % 2 === 0) continue;\n  console.log(i);\n}",
      ),
    ).toEqual(["1", "3"]);
  });
  it("still runs the for update", () => {
    const code =
      "for (let i = 0; i < 3; i++) {\n  if (i === 1) continue;\n  console.log(i);\n}";
    expect(output(code)).toEqual(["0", "2"]);
    const loopEvents = types(code).filter((t) => t.startsWith("loop-"));
    const at = loopEvents.indexOf("loop-continue");
    expect(loopEvents.slice(at, at + 3)).toEqual([
      "loop-continue",
      "loop-update",
      "loop-back",
    ]);
  });
});

describe("do…while", () => {
  it("runs the body once even when the condition starts false", () => {
    const code =
      "let n = 10;\ndo {\n  console.log(n);\n  n++;\n} while (n < 5);";
    expect(output(code)).toEqual(["10"]);
    const events = interpret(code).steps.map((s) => s.event);
    const loop = events.filter((e) => "loopId" in e && e.loopId);
    expect(loop.map((e) => e.type)).toEqual([
      "loop-body-enter",
      "condition",
      "loop-exit",
    ]);
    expect(loop[0]).toMatchObject({ loopKind: "do-while", iteration: 1 });
    expect(describeEvent(loop[0]).detail).toMatch(/before/i);
  });
  it("loops back to the first body line while the condition holds", () => {
    const code = "let n = 0;\ndo {\n  n++;\n} while (n < 3);\nconsole.log(n);";
    expect(output(code)).toEqual(["3"]);
    const back = interpret(code).steps.find(
      (s) => s.event.type === "loop-back",
    )!.event;
    expect(back).toMatchObject({ line: 4, conditionLine: 3 });
  });
  it("supports break and continue", () => {
    expect(
      output(
        "let n = 0;\ndo {\n  n++;\n  if (n === 2) continue;\n  if (n === 4) break;\n  console.log(n);\n} while (n < 10);",
      ),
    ).toEqual(["1", "3"]);
  });
  it("is still bounded", () => {
    expect(interpret("do {} while (true);").error?.message).toMatch(
      /stopping condition/i,
    );
  });
});

describe("conditional (ternary) expression", () => {
  it("evaluates only the chosen side", () => {
    const code =
      'let calls = 0;\nfunction hit() {\n  calls++;\n  return "hit";\n}\nconst r = 1 > 0 ? "skip" : hit();\nconsole.log(r, calls);';
    expect(output(code)).toEqual(["skip 0"]);
  });
  it("shows the test as a condition and keeps where the value came from", () => {
    const trace = interpret(
      'const age = 20;\nconst label = age >= 18 ? "adult" : "minor";',
    );
    const events = trace.steps.map((s) => s.event);
    const test = events.find((e) => e.type === "condition")!;
    expect(test).toMatchObject({ result: true, ternary: true });
    expect(describeEvent(test).detail).toMatch(/before the colon/i);
    expect(events.at(-2)).toMatchObject({
      type: "declare",
      name: "label",
      value: "adult",
      source: { kind: "code", line: 2 },
    });
  });
  it("nests and works inside templates and conditions", () => {
    expect(
      output(
        'const n = 0;\nconsole.log(`${n > 0 ? "pos" : n < 0 ? "neg" : "zero"}`);\nif (n === 0 ? true : false) {\n  console.log("ok");\n}',
      ),
    ).toEqual(["zero", "ok"]);
  });
});

describe("the comma: several expressions, the last one's value", () => {
  it("moves two indexes in one for, as two pointers do", () => {
    expect(
      output(
        "for (let i = 0, j = 3; i < j; i++, j--) {\n  console.log(i, j);\n}",
      ),
    ).toEqual(["0 3", "1 2"]);
  });
  it("evaluates left to right and gives the last value", () => {
    expect(
      output("let a = 0;\nconst b = (a++, a++, a * 10);\nconsole.log(a, b);"),
    ).toEqual(["2 20"]);
  });
});
