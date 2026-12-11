import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { tracePhases } from "../src/trace/phases";
import { componentMap } from "../src/trace/componentMap";
import { ideaSteps } from "../src/trace/reactIdeas";
import type { DomNode, TraceStep } from "../src/trace/events";

// The shop (UH-61): an app the size of a real one, where one Add click
// shows batching, the cascade, a memo skip and an effect, in that order.
const code = examples.find((e) => e.id === "react-shop")!.code;
const buttons = (nodes: DomNode[]): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === "button" ? [n] : []),
    ...buttons(n.children),
  ]);
const first = interpret(code, { mode: "react" });
const adds = buttons(first.steps.at(-1)!.state.react!.dom);
const clicked: TraceStep[] = interpret(code, {
  mode: "react",
  interactions: [{ kind: "click", target: adds[0].id }],
}).steps;

describe("the shop example", () => {
  it("runs, with twenty or more components on the map", () => {
    expect(first.error).toBeUndefined();
    expect(adds.map((b) => b.children[0]?.text)).toEqual(Array(5).fill("Add"));
    const phases = tracePhases(first.steps);
    const map = componentMap(first.steps, phases, first.steps.length - 1);
    expect(map.entries.size).toBeGreaterThanOrEqual(20);
  });

  it("shows batching, the cascade, a memo skip and an effect after one Add, in that order", () => {
    const click = clicked.findIndex((s) => s.event.type === "interaction");
    const after = (test: (step: TraceStep) => boolean) =>
      clicked.findIndex((s, i) => i > click && test(s));
    const batching = after(
      ({ event: e }) => e.type === "batch" && e.updates > 1,
    );
    const cascade = after(
      ({ event: e }) =>
        e.type === "render" &&
        e.cause.kind === "parent" &&
        e.cause.changed.length === 0,
    );
    const skip = after(({ event: e }) => e.type === "render-skip");
    const effect = after(({ event: e }) => e.type === "effect-run");
    expect(click).toBeGreaterThan(0);
    expect([batching, cascade, skip, effect].every((i) => i > click)).toBe(
      true,
    );
    expect(batching).toBeLessThan(cascade);
    expect(cascade).toBeLessThan(skip);
    expect(skip).toBeLessThan(effect);
    // None of the four happens before the click: the first render mounts.
    const ideas = ideaSteps(clicked);
    for (const id of ["batching", "cascade", "memo", "useEffect"])
      expect(ideas.get(id), id).toBeGreaterThan(click);
  });

  it("renders Nav again with nothing new, and logs the toast once", () => {
    const nav = clicked.filter(
      ({ event: e }) => e.type === "render" && e.name === "Nav",
    );
    expect(
      nav.map(({ event: e }) => e.type === "render" && e.cause.kind),
    ).toEqual(["mount", "parent"]);
    const page = clicked.at(-1)!.state;
    expect(page.console.map((c) => c.values)).toEqual([
      ["toast shown:", "Added Mug"],
    ]);
  });
});
