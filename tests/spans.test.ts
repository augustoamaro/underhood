import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { substitution } from "../src/trace/substitution";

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
