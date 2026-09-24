import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import {
  entersBreakpoint,
  nextBreakpoint,
  nextLine,
} from "../src/trace/breakpoints";

const loop = interpret(
  "let i = 0;\nwhile (i < 2) {\n  console.log(i);\n  i++;\n}\nconsole.log(9);",
).steps;
const lineAt = (index: number) => loop[index].event.line;

describe("breakpoints", () => {
  it("finds the next time execution arrives at a marked line", () => {
    const first = nextBreakpoint(loop, -1, new Set([3]))!;
    expect(lineAt(first)).toBe(3);
    const second = nextBreakpoint(loop, first, new Set([3]))!;
    expect(second).toBeGreaterThan(first);
    expect(lineAt(second)).toBe(3);
    expect(nextBreakpoint(loop, second, new Set([3]))).toBeUndefined();
  });
  it("stops once per visit, not once per event on that line", () => {
    const first = nextBreakpoint(loop, -1, new Set([3]))!;
    // Line 3 reads i and then logs it: two more events, same visit.
    expect(lineAt(first + 1)).toBe(3);
    expect(entersBreakpoint(loop, first + 1, new Set([3]))).toBe(false);
  });
  it("counts every return to a loop condition as a new visit", () => {
    const visits = [];
    for (
      let at = nextBreakpoint(loop, -1, new Set([2]));
      at !== undefined;
      at = nextBreakpoint(loop, at, new Set([2]))
    )
      visits.push(at);
    expect(visits).toHaveLength(3);
  });
  it("takes the nearest of several marked lines, and none when nothing is marked", () => {
    const at = nextBreakpoint(loop, -1, new Set([6, 4]))!;
    expect(lineAt(at)).toBe(4);
    expect(nextBreakpoint(loop, -1, new Set())).toBeUndefined();
  });
  it("treats the same line in another call as a new visit", () => {
    const steps = interpret(
      "function f(n) {\n  return n <= 0 ? 0 : f(n - 1);\n}\nf(2);",
    ).steps;
    const visits = [];
    for (
      let at = nextBreakpoint(steps, -1, new Set([2]));
      at !== undefined;
      at = nextBreakpoint(steps, at, new Set([2]))
    )
      visits.push(at);
    expect(visits.length).toBeGreaterThanOrEqual(3);
  });
});

describe("next line", () => {
  const program = interpret(
    "function sum(a, b) {\n  const total = a + b;\n  return total;\n}\n\nconst r = sum(2, 3);\nconsole.log(r);",
  ).steps;
  const at = (steps: typeof program, i: number) => steps[i].event.line;

  it("finishes the line it is on: the next step is on another line", () => {
    const stop = nextLine(loop, -1)!;
    expect(at(loop, stop)).toBe(1);
    expect(at(loop, stop + 1)).not.toBe(1);
  });
  it("walks a loop one line at a time, condition included", () => {
    const lines = [];
    for (let i = nextLine(loop, -1); i !== undefined; i = nextLine(loop, i))
      lines.push(at(loop, i));
    expect(lines).toEqual([1, 2, 3, 4, 2, 3, 4, 2, 6]);
  });
  it("runs a function called on the line inside that one step", () => {
    const stop = nextLine(program, -1)!; // the declaration of sum
    const call = nextLine(program, stop)!;
    expect(at(program, call)).toBe(6);
    expect(at(program, call + 1)).toBe(7);
    expect(
      program[call].state.contexts[0].variables.map((v) => v.name),
    ).toContain("r");
  });
  it("stops at a breakpoint inside the call it would step over", () => {
    const stop = nextLine(program, -1)!;
    const inside = nextLine(program, stop, new Set([3]))!;
    expect(at(program, inside)).toBe(3);
  });
  it("has nothing ahead at the end of the run", () => {
    expect(nextLine(loop, loop.length - 1)).toBeUndefined();
  });
});
