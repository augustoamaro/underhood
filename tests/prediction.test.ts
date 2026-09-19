import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { checkPrediction, predictionFor } from "../src/trace/prediction";

const eventOf = (code: string, type: string, nth = 0) =>
  interpret(code).steps.filter((s) => s.event.type === type)[nth].event;

describe("what is worth predicting", () => {
  it("asks for the answer of a test, as a choice between true and false", () => {
    expect(
      predictionFor(eventOf("let i = 0;\nif (i < 3) {}", "condition")),
    ).toEqual({
      kind: "boolean",
      expression: "i < 3",
      answer: true,
    });
  });
  it("asks for the value of a computation and of a template string", () => {
    expect(
      predictionFor(eventOf("const a = 2 * 3 + 1;", "evaluate", 1)),
    ).toMatchObject({
      kind: "value",
      expression: "2 * 3 + 1",
      answer: 7,
    });
    expect(
      predictionFor(
        eventOf("const n = 2;\nconst s = `n is ${n}`;", "interpolate"),
      ),
    ).toMatchObject({ kind: "value", answer: "n is 2" });
  });
  it("asks what a variable holds after ++ or --", () => {
    expect(predictionFor(eventOf("let i = 4;\ni--;", "assign"))).toMatchObject({
      kind: "value",
      expression: "i after i--",
      answer: 3,
    });
  });
  it("does not interrupt steps that only move a value", () => {
    const code = "let i = 0;\ni = 5;\nconsole.log(i);";
    for (const type of ["declare", "read", "assign", "console", "complete"])
      expect(predictionFor(eventOf(code, type))).toBeUndefined();
    expect(predictionFor(undefined)).toBeUndefined();
  });
});

describe("marking a typed prediction", () => {
  it("accepts numbers however they are written", () => {
    expect(checkPrediction(7, "7")).toBe(true);
    expect(checkPrediction(7, " 7.0 ")).toBe(true);
    expect(checkPrediction(0.5, ".5")).toBe(true);
    expect(checkPrediction(7, "8")).toBe(false);
    expect(checkPrediction(7, "")).toBe(false);
  });
  it("accepts text with or without quotes, but not a different text", () => {
    expect(checkPrediction("n is 2", "n is 2")).toBe(true);
    expect(checkPrediction("n is 2", '"n is 2"')).toBe(true);
    expect(checkPrediction("n is 2", "`n is 2`")).toBe(true);
    expect(checkPrediction("n is 2", "n is 3")).toBe(false);
    // "5" the text is not 5 the number, and the difference is the lesson.
    expect(checkPrediction("5", "5")).toBe(true);
    expect(checkPrediction(5, '"5"')).toBe(false);
  });
  it("knows the special values by name", () => {
    expect(checkPrediction(NaN, "NaN")).toBe(true);
    expect(checkPrediction(undefined, "undefined")).toBe(true);
    expect(checkPrediction(null, "null")).toBe(true);
    expect(checkPrediction(true, "TRUE")).toBe(true);
    expect(checkPrediction(Infinity, "Infinity")).toBe(true);
    expect(checkPrediction(NaN, "0")).toBe(false);
  });
});
