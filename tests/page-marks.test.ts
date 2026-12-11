import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { tracePhases } from "../src/trace/phases";
import { pageMarks } from "../src/trace/pageMarks";
import type { DomNode, TraceStep } from "../src/trace/events";

// Compare and Commit on the page (UH-59): from Compare, the places the
// commit changes, dashed; solid as each change lands.
const buttons = (nodes: DomNode[]): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === "button" ? [n] : []),
    ...buttons(n.children),
  ]);
function clicked(name: string): TraceStep[] {
  const code = examples.find((e) => e.name === name)!.code;
  const page = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!
    .dom;
  return interpret(code, {
    mode: "react",
    interactions: [{ kind: "click", target: buttons(page)[0].id }],
  }).steps;
}
const marksAt = (steps: TraceStep[], index: number) => {
  const m = pageMarks(steps, tracePhases(steps), index);
  return {
    hint: m.hint,
    marks: m.marks.map((x) => `${x.detail}${x.landed ? " (done)" : ""}`),
  };
};
const compareAfterClick = (steps: TraceStep[]) => {
  const click = steps.findIndex((s) => s.event.type === "interaction");
  return steps.findIndex((s, i) => i > click && s.event.type === "compare");
};

describe("the page through Compare and Commit", () => {
  const steps = clicked("Why it rendered");
  const compare = compareAfterClick(steps);
  it("marks nothing on the first render, or before Compare", () => {
    const first = steps.findIndex((s) => s.event.type === "compare");
    expect(marksAt(steps, first + 1).marks).toEqual([]);
    expect(marksAt(steps, compare - 1).marks).toEqual([]);
  });
  it("marks what will change at Compare, not changed yet", () => {
    expect(marksAt(steps, compare)).toEqual({
      hint: "not changed yet",
      marks: ['"0" → "1"', '"0" → "2"'],
    });
  });
  it("makes each mark solid as the commit makes the change", () => {
    expect(marksAt(steps, compare + 1)).toEqual({
      hint: undefined,
      marks: ['"0" → "1" (done)', '"0" → "2"'],
    });
    expect(marksAt(steps, compare + 2)).toEqual({
      hint: "page updated",
      marks: ['"0" → "1" (done)', '"0" → "2" (done)'],
    });
  });
  it("outlines the element a text sits in", () => {
    const m = pageMarks(steps, tracePhases(steps), compare);
    const dom = steps[compare].state.react!.dom;
    const tags = new Map<string, string>();
    const walk = (nodes: DomNode[]) =>
      nodes.forEach((n) => {
        tags.set(n.id, n.tag);
        walk(n.children);
      });
    walk(dom);
    expect(m.marks.map((x) => tags.get(x.nodeId))).toEqual(["button", "p"]);
  });
});

describe("a node the commit makes", () => {
  const steps = clicked("useReducer");
  const compare = compareAfterClick(steps);
  it("is marked on the place it goes into, then on itself", () => {
    const m = pageMarks(steps, tracePhases(steps), compare);
    const made = pageMarks(steps, tracePhases(steps), steps.length - 1);
    expect(m.marks.map((x) => x.detail)).toEqual(["new <li>"]);
    expect(made.marks.map((x) => x.detail)).toEqual(["new <li>"]);
    expect(m.marks[0].nodeId).not.toBe(made.marks[0].nodeId);
    const parent = steps.at(-1)!.state.react!.dom;
    const holds = (nodes: DomNode[]): boolean =>
      nodes.some(
        (n) =>
          (n.id === m.marks[0].nodeId &&
            n.children.some((c) => c.id === made.marks[0].nodeId)) ||
          holds(n.children),
      );
    expect(holds(parent)).toBe(true);
  });
});
