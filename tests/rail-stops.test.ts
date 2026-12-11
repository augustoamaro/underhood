import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { tracePhases } from "../src/trace/phases";
import { railStops } from "../src/trace/railStops";
import type { DomNode, TraceStep } from "../src/trace/events";

// The rail of the React stage (UH-57): the six stops of the cycle the step is
// in, and what each one counted so far.
const code = examples.find((e) => e.name === "State & a click")!.code;
const buttons = (nodes: DomNode[]): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === "button" ? [n] : []),
    ...buttons(n.children),
  ]);
const page = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!.dom;
const steps = interpret(code, {
  mode: "react",
  interactions: [{ kind: "click", target: buttons(page)[0].id }],
}).steps;
const phases = tracePhases(steps);
const at = (type: string, after = -1) =>
  steps.findIndex((s, i) => i > after && s.event.type === type);
const rail = (index: number) => railStops(steps, phases, index);
const view = (index: number) =>
  Object.fromEntries(
    rail(index).stops.map((s) => [
      s.phase,
      s.meta ? `${s.state}: ${s.meta}` : s.state,
    ]),
  );

describe("the rail", () => {
  it("waits for the first render", () => {
    expect(rail(-1).active).toBe(false);
    expect(rail(0).active).toBe(false);
  });
  it("follows the first render, with no click before it", () => {
    expect(view(at("render"))).toEqual({
      trigger: "skipped",
      queue: "skipped",
      render: "current: 1 of 1 rendered",
      compare: "ahead",
      commit: "ahead",
      effects: "ahead",
    });
    expect(view(at("compare"))).toMatchObject({
      render: "done: 1 of 1 rendered",
      compare: "current: All new",
    });
  });
  it("keeps the finished cycle while the page waits", () => {
    const loaded = interpret(code, { mode: "react" }).steps;
    const wait = loaded.length - 1;
    expect(loaded[wait].event.type).toBe("wait-interaction");
    const finished = railStops(loaded, tracePhases(loaded), wait);
    expect(finished).toMatchObject({ active: true, live: false });
    expect(
      Object.fromEntries(
        finished.stops.map((s) => [
          s.phase,
          s.meta ? `${s.state}: ${s.meta}` : s.state,
        ]),
      ),
    ).toEqual({
      trigger: "skipped",
      queue: "skipped",
      render: "done: 1 of 1 rendered",
      compare: "done: All new",
      commit: "done: 3 changes",
      effects: "ahead",
    });
  });
  it("starts again at the click, and counts what it asked for", () => {
    const click = at("interaction");
    expect(view(click)).toMatchObject({
      trigger: "current: Click on <button>",
      render: "ahead",
    });
    expect(view(at("batch"))).toMatchObject({
      trigger: "done: Click on <button>",
      queue: "current: 1 update",
    });
    const last = steps.length - 1;
    expect(view(last)).toEqual({
      trigger: "done: Click on <button>",
      queue: "done: 1 update",
      render: "done: 1 of 1 rendered",
      compare: "done: 1 difference",
      commit: "done: 1 change",
      effects: "ahead",
    });
  });
  it("counts renders as they happen", () => {
    const code = `function Row({ n }) {
  return <li>{n}</li>;
}
function App() {
  return <ul><Row n={1} /><Row n={2} /></ul>;
}
render(<App />);`;
    const steps: TraceStep[] = interpret(code, { mode: "react" }).steps;
    const phases = tracePhases(steps);
    const renders = steps.flatMap((s, i) =>
      s.event.type === "render" ? [i] : [],
    );
    expect(
      renders.map(
        (i) =>
          railStops(steps, phases, i).stops.find((s) => s.phase === "render")!
            .meta,
      ),
    ).toEqual(["1 of 1 rendered", "2 of 2 rendered", "3 of 3 rendered"]);
  });
});
