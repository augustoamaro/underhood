import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { tracePhases } from "../src/trace/phases";
import { hookSlots, type HookSlot } from "../src/trace/hookSlots";
import type { DomNode, TraceStep } from "../src/trace/events";

// The slot under each hook call (UH-59): its number, what it holds, and
// what happened to it in the step, from the trace alone.
const buttons = (nodes: DomNode[]): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === "button" ? [n] : []),
    ...buttons(n.children),
  ]);
function clicked(code: string, times = 1): TraceStep[] {
  const page = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!
    .dom;
  const target = buttons(page)[0].id;
  return interpret(code, {
    mode: "react",
    interactions: Array.from({ length: times }, () => ({
      kind: "click" as const,
      target,
    })),
  }).steps;
}
const example = (name: string) => examples.find((e) => e.name === name)!.code;
/** The slots at a step, as `name: note` by line. */
function at(steps: TraceStep[], index: number, focus?: string) {
  const slots = hookSlots(steps, tracePhases(steps), index, focus);
  return Object.fromEntries(
    [...slots].map(([line, s]: [number, HookSlot]) => [
      line,
      `${s.number} ${s.name ?? s.kind} ${s.value} · ${s.status}${s.note ? `: ${s.note}` : ""}${s.now ? " *" : ""}`,
    ]),
  );
}
const first = (steps: TraceStep[], test: (s: TraceStep) => boolean, from = 0) =>
  steps.findIndex((s, i) => i >= from && test(s));

describe("the slots of Why it rendered", () => {
  const steps = clicked(example("Why it rendered"));
  const click = first(steps, (s) => s.event.type === "interaction");
  it("are new on the first render", () => {
    expect(at(steps, click - 1)).toEqual({
      12: "1 count 0 · new: new slot",
      13: '2 picked "none" · new: new slot',
      14: "3 pick ƒ #9 · new: made, kept",
      15: "4 double 0 · new: worked out, kept",
    });
  });
  it("show the setter's request queued, as the code wrote it", () => {
    const queued = first(steps, (s) => s.event.type === "state-queue");
    expect(at(steps, queued)[12]).toBe(
      "1 count 0 · queued: queued: count + 1 *",
    );
  });
  it("show what the render read: updated, the same, kept, recomputed", () => {
    const memo = first(
      steps,
      (s) => s.event.type === "hook-state" && s.event.hook === "memo",
      click,
    );
    expect(at(steps, memo)).toEqual({
      12: "1 count 0 → 1 · updated: slot updated, value read",
      13: '2 picked "none" · same: value read, the same',
      14: "3 pick ƒ #9 · kept: deps same → same function",
      15: "4 double 2 · recomputed: deps changed → recomputed *",
    });
  });
  it("say nothing of a hook nothing happened to", () => {
    expect(at(steps, click)[13]).toBe('2 picked "none" · idle');
  });
});

describe("the slot of an effect", () => {
  const steps = clicked(example("Effects"));
  const run = (from = 0) =>
    first(steps, (s) => s.event.type === "effect-run", from);
  const compare = (from = 0) =>
    first(steps, (s) => s.event.type === "compare", from);
  it("is scheduled once the render is over, and runs after the commit", () => {
    expect(at(steps, compare())[4]).toBe(
      "2 effect deps [0] · scheduled: first render → runs after commit",
    );
    expect(at(steps, run())[4]).toBe(
      "2 effect deps [0] · running: running now *",
    );
    // Still running while its body runs.
    expect(at(steps, run() + 1)[4]).toBe(
      "2 effect deps [0] · running: running now *",
    );
  });
  it("cleans up, runs again when a dependency changed, and counts", () => {
    const second = compare(run() + 1);
    expect(at(steps, second)[4]).toBe(
      "2 effect deps [1] · scheduled: deps changed → runs after commit",
    );
    const cleanup = first(
      steps,
      (s) => s.event.type === "effect-cleanup",
      second,
    );
    expect(at(steps, cleanup)[4]).toBe(
      "2 effect deps [1] · running: cleaning up the last run *",
    );
    expect(at(steps, steps.length - 1)[4]).toBe(
      "2 effect deps [1] · ran: ran · 2×",
    );
  });
  it("is kept when its dependencies are the same", () => {
    const steps = clicked(`function App() {
  const [n, setN] = useState(0);
  useEffect(() => {
    console.log("once");
  }, []);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}
render(<App />);`);
    const second = first(
      steps,
      (s) => s.event.type === "compare",
      first(steps, (s) => s.event.type === "interaction"),
    );
    expect(at(steps, second)[3]).toBe(
      "2 effect deps [] · kept: deps same → won't run",
    );
  });
});

describe("a component on the page more than once", () => {
  const code = `function Row({ label }) {
  const [on, setOn] = useState(false);
  return <li onClick={() => setOn(!on)}>{label}</li>;
}
function App() {
  return (
    <ul>
      <Row label="Tea" />
      <Row label="Mug" />
    </ul>
  );
}
render(<App />);`;
  const steps = interpret(code, { mode: "react" }).steps;
  const end = steps.length - 1;
  it("shows the last one React went through, by its key", () => {
    expect(at(steps, end)[2]).toBe("1 on false · new: new slot");
    expect(hookSlots(steps, tracePhases(steps), end).get(2)!.who).toBe("Mug");
  });
  it("shows the one opened on the map", () => {
    const tea = steps[end].state.react!.tree[0].children[0];
    expect(hookSlots(steps, tracePhases(steps), end, tea.id).get(2)!.who).toBe(
      "Tea",
    );
  });
});
