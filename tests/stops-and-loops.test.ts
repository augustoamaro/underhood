import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { predictionFor } from "../src/trace/prediction";
import { activeLoop } from "../src/trace/loops";

type Looping = { loopId?: string; loopKind?: string } | undefined;
const eventOf = (code: string, type: string, nth = 0) =>
  interpret(code).steps.filter((s) => s.event.type === type)[nth].event;

describe("a program that stops with its own error", () => {
  it("keeps every step up to the error, and ends on the error itself", () => {
    const trace = interpret("const o = null;\nconst n = 1;\nconsole.log(o.x);");
    expect(trace.error).toMatchObject({
      kind: "runtime",
      line: 3,
      message: "Cannot read properties of null (reading 'x').",
    });
    const types = trace.steps.map((s) => s.event.type);
    expect(types[0]).toBe("declare");
    expect(types.at(-1)).toBe("error");
    expect(trace.steps.at(-1)!.event).toMatchObject({
      type: "error",
      line: 3,
      message: "Cannot read properties of null (reading 'x').",
    });
  });
  it("ends an uncaught throw on the error too, with the state of that moment", () => {
    const trace = interpret(
      "function check(n) {\n  throw 'bad';\n}\ncheck(1);",
    );
    expect(trace.error).toMatchObject({ kind: "runtime", line: 2 });
    const last = trace.steps.at(-1)!;
    expect(last.event.type).toBe("error");
    // Still inside check(): that is where the program stopped.
    expect(last.state.stack).toHaveLength(2);
  });
  it("tells a syntax error and a gap in the visualizer apart from it", () => {
    expect(interpret("const x = ;").error?.kind).toBe("syntax");
    expect(interpret("class A {\n  static m() {}\n}").error?.kind).toBe(
      "limit",
    );
    expect(interpret("let i = 0;\nwhile (true) {\n  i++;\n}").error?.kind).toBe(
      "limit",
    );
    // Neither records a step of its own.
    expect(interpret("class A {\n  static m() {}\n}").steps).toHaveLength(0);
  });
});

describe("the loop card", () => {
  const steps = (code: string) => interpret(code).steps;
  const index = (s: ReturnType<typeof steps>, type: string, nth = 0) =>
    s.map((x, i) => [x.event.type, i] as const).filter(([t]) => t === type)[
      nth
    ][1];
  it("shows a loop while it runs and at its exit, and not after", () => {
    const s = steps(
      "for (let i = 0; i < 2; i++) {}\nconst after = 1;\nconsole.log(after);",
    );
    const exit = index(s, "loop-exit");
    expect((activeLoop(s, exit - 1) as Looping)?.loopKind).toBe("for");
    expect(activeLoop(s, exit)?.type).toBe("loop-exit");
    expect(activeLoop(s, exit + 1)).toBeUndefined();
    expect(activeLoop(s, s.length - 1)).toBeUndefined();
  });
  it("goes back to the outer loop when an inner one ends", () => {
    const s = steps(
      "for (let i = 0; i < 2; i++) {\n  for (let j = 0; j < 1; j++) {}\n  const k = i;\n}",
    );
    const innerExit = index(s, "loop-exit");
    const shown = activeLoop(s, innerExit + 1) as Looping;
    expect(shown?.loopKind).toBe("for");
    expect(shown?.loopId).not.toBe(
      (activeLoop(s, innerExit) as Looping)?.loopId,
    );
  });
  it("forgets a loop left by return once its call is over", () => {
    const s = steps(
      "function first(xs) {\n  for (const x of xs) {\n    return x;\n  }\n}\nconst f = first([1, 2]);\nconsole.log(f);",
    );
    expect(activeLoop(s, s.length - 1)).toBeUndefined();
  });
});

describe("predict asks the way the code reads", () => {
  it("names a property read by its code", () => {
    expect(
      predictionFor(
        eventOf(
          "const aluno = { notas: [7, 9] };\nconst n = aluno.notas[1];",
          "property-read",
          1,
        ),
      ),
    ).toMatchObject({ expression: "aluno.notas[1]", answer: 9 });
  });
  it("offers true and false for any answer that is a boolean", () => {
    expect(
      predictionFor(eventOf("const m = 8;\nconst ok = m >= 7;", "evaluate")),
    ).toMatchObject({ kind: "boolean", expression: "m >= 7", answer: true });
    expect(
      predictionFor(
        eventOf('const o = { a: 1 };\nconst has = "a" in o;', "evaluate"),
      ),
    ).toMatchObject({ kind: "boolean", answer: true });
  });
});
