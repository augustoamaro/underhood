import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import {
  applySubstitutions,
  lineSubstitutions,
  substitution,
} from "../src/trace/substitution";

const code = "let i = 0;\nwhile (i < 3) {\n  console.log(i + 1);\n  i++;\n}";
const slice = (
  source: string,
  line: number,
  span: { start: number; end: number },
) => source.split("\n")[line - 1].slice(span.start, span.end);

describe("where in the line an event happens", () => {
  const steps = interpret(code).steps;
  const spanText = (type: string, nth = 0) => {
    const event = steps.filter((s) => s.event.type === type)[nth].event;
    return event.span ? slice(code, event.line, event.span) : undefined;
  };
  it("marks exactly the code being read, tested, computed and stored", () => {
    expect(spanText("declare")).toBe("i = 0");
    expect(spanText("read")).toBe("i");
    expect(spanText("condition")).toBe("i < 3");
    expect(spanText("evaluate")).toBe("i + 1");
    expect(spanText("console")).toBe("console.log(i + 1)");
    expect(spanText("assign")).toBe("i++");
  });
  it("marks the call that a returned value replaces", () => {
    const source =
      "function sum(a, b) {\n  return a + b;\n}\nconst r = sum(2, 3);";
    const trace = interpret(source);
    const exit = trace.steps.find(
      (s) => s.event.type === "function-exit",
    )!.event;
    expect(slice(source, exit.line, exit.span!)).toBe("sum(2, 3)");
    expect(exit).toMatchObject({ value: 5 });
  });
  it("leaves out code that spans several lines", () => {
    const trace = interpret("const f = (a) => {\n  return a;\n};\nf(\n  1\n);");
    const call = trace.steps.find(
      (s) => s.event.type === "function-call",
    )!.event;
    expect(call.span).toBeUndefined();
  });
});

describe("substitution: what the marked code becomes", () => {
  const find = (source: string, type: string) =>
    interpret(source).steps.find((s) => s.event.type === type)!.event;
  it("turns a read into the value, a test into its answer, a call into its result", () => {
    expect(substitution(find(code, "read"))).toBe("0");
    expect(substitution(find(code, "condition"))).toBe("true");
    expect(substitution(find(code, "evaluate"))).toBe("1");
    expect(
      substitution(
        find(
          "function two() {\n  return 2;\n}\nconst n = two();",
          "function-exit",
        ),
      ),
    ).toBe("2");
  });
  it("has nothing to say for steps that do not produce a value", () => {
    expect(substitution(find(code, "declare"))).toBeUndefined();
    expect(substitution(find(code, "loop-body-enter"))).toBeUndefined();
    expect(substitution(undefined)).toBeUndefined();
  });
});

describe("a line rewrites itself as its statement runs", () => {
  const rewritten = (
    source: string,
    type: string,
    nth: number,
    settled: boolean,
  ) => {
    const steps = interpret(source).steps;
    const index = steps.findIndex(
      (s, i) =>
        s.event.type === type &&
        steps.slice(0, i + 1).filter((x) => x.event.type === type).length ===
          nth + 1,
    );
    const line = source.split("\n")[steps[index].event.line - 1];
    return applySubstitutions(line, lineSubstitutions(steps, index, settled));
  };
  const sum = "let a = 2;\nlet b = 3;\nconst c = a + b * 2;";
  it("keeps what earlier steps of the statement already worked out", () => {
    expect(rewritten(sum, "read", 0, true)).toBe("const c = 2 + b * 2;");
    expect(rewritten(sum, "read", 1, true)).toBe("const c = 2 + 3 * 2;");
    expect(rewritten(sum, "evaluate", 0, false)).toBe("const c = 2 + 3 * 2;");
    expect(rewritten(sum, "evaluate", 0, true)).toBe("const c = 2 + 6;");
    expect(rewritten(sum, "evaluate", 1, true)).toBe("const c = 8;");
    expect(rewritten(sum, "declare", 2, true)).toBe("const c = 8;");
  });
  it("starts over on every visit to a loop condition", () => {
    const loop = "let i = 0;\nwhile (i < 2) {\n  i++;\n}";
    expect(rewritten(loop, "condition", 0, true)).toBe("while (true) {");
    expect(rewritten(loop, "read", 2, false)).toBe("while (i < 2) {");
    expect(rewritten(loop, "condition", 2, true)).toBe("while (false) {");
  });
  it("never turns the target of an assignment into its old value", () => {
    const code = "let i = 4;\ni++;\ni += 2;\ni = i * 2;";
    expect(rewritten(code, "assign", 0, true)).toBe("i++;");
    expect(rewritten(code, "assign", 1, true)).toBe("i += 2;");
    expect(rewritten(code, "assign", 2, true)).toBe("i = 14;");
  });
  it("puts the returned value where the call was, once the call is over", () => {
    const code = "function two() {\n  return 2;\n}\nconst n = two() + 1;";
    expect(rewritten(code, "function-exit", 0, true)).toBe("const n = 2 + 1;");
    expect(rewritten(code, "evaluate", 0, true)).toBe("const n = 3;");
  });
});
