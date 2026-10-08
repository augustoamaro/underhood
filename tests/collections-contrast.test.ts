import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import type { DomNode } from "../src/trace/events";

const line = (code: string, n: number) => {
  const trace = interpret(code);
  expect(trace.error).toBeUndefined();
  return trace.steps.map((s) => s.event).filter((e) => e.line === n);
};

describe("a search through an array shows what it compares", () => {
  const values = "[3, 8, 1, 9, 4, 7, 2]";
  it("reads every entry includes compares, then answers", () => {
    const events = line(`const xs = ${values};\nxs.includes(2);`, 2);
    const compared = events.filter(
      (e) => e.type === "property-read" && e.compared,
    );
    expect(compared).toHaveLength(7);
    expect(compared.at(-1)).toMatchObject({
      key: "6",
      compared: { equal: true },
    });
  });
  it("stops at the first match, and indexOf never finds NaN", () => {
    expect(
      line("[1, 2, 2].indexOf(2);", 1).filter(
        (e) => e.type === "property-read",
      ),
    ).toHaveLength(2);
    expect(
      line("[NaN].indexOf(NaN);", 1).find((e) => e.type === "property-read"),
    ).toMatchObject({ compared: { equal: false } });
    expect(
      line("[NaN].includes(NaN);", 1).find((e) => e.type === "property-read"),
    ).toMatchObject({ compared: { equal: true } });
  });
  it("against one Look up for has", () => {
    const events = line(`const s = new Set(${values});\ns.has(2);`, 2);
    expect(events.filter((e) => e.type === "lookup")).toHaveLength(1);
    expect(events.some((e) => e.type === "property-read")).toBe(false);
  });
  it("points a run that ran out of steps comparing at a Set", () => {
    const code =
      "const xs = [];\nfor (let i = 0; i < 100; i++) xs.push(i);\nlet n = 0;\nfor (let k = 0; k < 100; k++) if (xs.includes(-1)) n++;";
    expect(interpret(code).error?.message).toMatch(/Set/);
  });
});

describe("the examples", () => {
  it("compares a Set with includes within budget", () => {
    const example = examples.find((e) => e.id === "set-vs-includes")!;
    expect(interpret(example.code).error).toBeUndefined();
  });
  it("a map changed in place is the same state", () => {
    const example = examples.find((e) => e.id === "react-map-state")!;
    const first = interpret(example.code, { mode: "react" });
    expect(first.error).toBeUndefined();
    const find = (nodes: DomNode[]): DomNode | undefined => {
      for (const n of nodes) {
        if (n.tag === "button") return n;
        const inner = find(n.children);
        if (inner) return inner;
      }
    };
    const button = find(first.steps.at(-1)!.state.react!.dom)!;
    const after = interpret(example.code, {
      mode: "react",
      interactions: [{ kind: "click", target: button.id }],
    });
    expect(after.error).toBeUndefined();
    expect(
      after.steps.some((s) => s.event.type === "state-queue" && s.event.same),
    ).toBe(true);
  });
});
