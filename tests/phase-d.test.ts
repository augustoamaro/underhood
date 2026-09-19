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
    .state.console.map((e) =>
      e.values.map((v, i) => e.previews?.[i] ?? formatValue(v)).join(" "),
    );
const failure = (code: string) => interpret(code).error?.message;

describe("assignment that decides whether to assign", () => {
  it("stores only when the name asks for it", () => {
    expect(
      output(
        "let a = null;\na ??= 5;\nlet b = 0;\nb ||= 2;\nlet c = 1;\nc &&= 3;\nlet n = 2;\nn **= 3;\nconsole.log(a, b, c, n);",
      ),
    ).toEqual(["5 2 3 8"]);
  });
  it("does not even work out the right side when it is not needed", () => {
    expect(
      output(
        "let count = 0;\nconst bump = () => {\n  count += 1;\n  return count;\n};\nlet x = 1;\nx ||= bump();\nlet y = null;\ny ??= bump();\nconsole.log(x, y, count);",
      ),
    ).toEqual(["1 1 1"]);
  });
  it("works on an entry of a box too", () => {
    expect(
      output(
        'const o = { v: 0 };\no.v ||= 9;\no.v &&= 4;\nconsole.log(JSON.stringify(o));',
      ),
    ).toEqual([formatValue('{"v":4}')]);
  });
  it("still names an assignment it does not model", () => {
    const message = failure("let n = 1;\nn >>= 1;");
    expect(message).toMatch(/>>=/);
    expect(message).not.toMatch(/AssignmentExpression/);
  });
});

describe("spreading text", () => {
  it("gives one entry per character", () => {
    expect(
      output(
        'console.log([..."abc"], Math.max(..."12"), { ..."ab" });',
      ),
    ).toEqual(['["a", "b", "c"] 2 {0: "a", 1: "b"}']);
  });
  it("says what cannot be spread", () => {
    expect(failure("const xs = [...5];")).toMatch(/5/);
  });
});
