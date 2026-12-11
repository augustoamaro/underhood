// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MotionGlobalConfig } from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { tracePhases } from "../src/trace/phases";
import { commitHistory, historyAt } from "../src/trace/commitHistory";
import { REACT_IDEAS, ideaSteps, ideasAt } from "../src/trace/reactIdeas";
import { ReactRecap } from "../src/visualization/ReactRecap";
import type { DomNode, TraceStep } from "../src/trace/events";

// Under the stage (UH-60): a bar per commit, and React's ideas lit from
// the step each first happens.
const buttons = (nodes: DomNode[]): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === "button" ? [n] : []),
    ...buttons(n.children),
  ]);
function clicked(code: string, times = 1): TraceStep[] {
  const page = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!
    .dom;
  const target = buttons(page)[0]?.id;
  return interpret(code, {
    mode: "react",
    interactions: target
      ? Array.from({ length: times }, () => ({
          kind: "click" as const,
          target,
        }))
      : [],
  }).steps;
}
const reactExamples = examples.filter((e) => "mode" in e && e.mode === "react");
const example = (name: string) => examples.find((e) => e.name === name)!.code;

MotionGlobalConfig.skipAnimations = true;
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLElement.prototype.scrollTo = () => {};
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const show = (steps: TraceStep[], index: number, onSeek = () => {}) =>
  act(async () =>
    root.render(createElement(ReactRecap, { steps, index, onSeek })),
  );
const bars = () => [...host.querySelectorAll<HTMLElement>(".history-bar")];
const lit = () => host.querySelectorAll(".idea[data-lit]").length;
const definition = () => host.querySelector(".idea-definition")?.textContent;

describe("the history", () => {
  it("has a bar per commit, as tall as the components rendered in it", () => {
    for (const { name, code } of reactExamples) {
      const steps = clicked(code, 2);
      const phases = tracePhases(steps);
      const bars = commitHistory(steps, phases);
      const compares = steps.flatMap(({ event }, i) =>
        event.type === "compare" ? [i] : [],
      );
      expect(bars.length, name).toBe(compares.length);
      bars.forEach((bar, n) => {
        // From where the bar starts to its Compare, each component React
        // called once, whatever it brought.
        const rendered = new Set(
          steps
            .slice(bar.start, compares[n] + 1)
            .flatMap(({ event }) =>
              event.type === "render" ? [event.instanceId] : [],
            ),
        );
        expect(bar.fresh + bar.same, `${name}, commit ${n + 1}`).toBe(
          rendered.size,
        );
        expect(steps[bar.start].event.type, name).toBe("render");
      });
    }
  });

  it("tells the new from the same in Why it rendered", () => {
    const steps = clicked(example("Why it rendered"));
    const phases = tracePhases(steps);
    const bars = commitHistory(steps, phases);
    // App, Plain and Kept mount; then App has new state and Plain renders
    // with nothing new, while memo skips Kept.
    expect(bars.map(({ fresh, same }) => [fresh, same])).toEqual([
      [3, 0],
      [1, 1],
    ]);
    expect(historyAt(bars, steps.length - 1).summary).toBe(
      "2 commits. React called 5 components, 1 with nothing new.",
    );
    expect(historyAt(bars, bars[0].start - 1).summary).toBe("No commit yet.");
  });

  it("grows the bar React is still rendering", () => {
    const steps = clicked(example("Why it rendered"));
    const phases = tracePhases(steps);
    const bars = commitHistory(steps, phases);
    const second = bars[1].start;
    const live = historyAt(bars, second, steps, phases).reached[1];
    expect(live.fresh + live.same).toBe(1);
    const done = historyAt(bars, steps.length - 1, steps, phases).reached[1];
    expect(done).toEqual(bars[1]);
  });
});

describe("the ideas", () => {
  it("light at the first step each happens, and dim a step before", () => {
    for (const { name, code } of reactExamples) {
      const steps = clicked(code);
      const first = ideaSteps(steps);
      for (const [id, at] of first) {
        const idea = REACT_IDEAS.find((i) => i.id === id)!;
        expect(idea.happens(steps[at]), `${name}: ${id}`).toBe(true);
        expect(
          steps.slice(0, at).some((s) => idea.happens(s)),
          `${name}: ${id}`,
        ).toBe(false);
        const lit = (index: number) =>
          ideasAt(first, index).shown.find((s) => s.idea === idea)!.lit;
        expect(lit(at), `${name}: ${id}`).toBe(true);
        expect(lit(at - 1), `${name}: ${id}`).toBe(false);
      }
    }
  });

  it("show what one click in Why it rendered meets, in order", () => {
    const steps = clicked(example("Why it rendered"));
    const first = ideaSteps(steps);
    const order = [...first].sort((a, b) => a[1] - b[1]).map(([id]) => id);
    expect(order).toEqual([
      "rendering",
      "slots",
      "useState",
      "useCallback",
      "useMemo",
      "props",
      "commit",
      "trigger",
      "cascade",
      "memo",
      "reconciliation",
    ]);
    // The last one lit is the one whose definition shows.
    const atCascade = ideasAt(first, first.get("cascade")!);
    expect(atCascade.latest?.id).toBe("cascade");
    expect(atCascade.lit).toBe(9);
    expect(ideasAt(first, first.get("cascade")! - 1).latest?.id).toBe(
      "trigger",
    );
  });

  it("find batching, local state, keys and cleanup where they happen", () => {
    const keys = ideaSteps(clicked(example("Lists & keys"), 2));
    expect(keys.has("keys")).toBe(true);
    expect(keys.has("cascade")).toBe(true);
    const effects = ideaSteps(clicked(example("Effects")));
    expect(effects.has("useEffect")).toBe(true);
    expect(effects.has("cleanup")).toBe(true);
    const batched = ideaSteps(
      clicked(`function App() {
  const [a, setA] = useState(0);
  const [b, setB] = useState(0);
  return <button onClick={() => { setA(a + 1); setB(b + 1); }}>{a + b}</button>;
}
render(<App />);`),
    );
    expect(batched.has("batching")).toBe(true);
    const local = ideaSteps(
      clicked(`function Count() {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}
function App() {
  return <section><Count /></section>;
}
render(<App />);`),
    );
    expect(local.has("local")).toBe(true);
    expect(local.has("cascade")).toBe(false);
  });

  it("are the help's React words", () => {
    const names = REACT_IDEAS.map((i) => i.name);
    expect(new Set(names).size).toBe(names.length);
    for (const idea of REACT_IDEAS)
      expect(idea.definition, idea.name).toMatch(/^[A-Z].*\.$/);
  });
});

describe("the recap under the stage", () => {
  it("goes to the start of a commit's render when its bar is clicked", async () => {
    const steps = clicked(example("Why it rendered"));
    const history = commitHistory(steps, tracePhases(steps));
    const onSeek = vi.fn();
    await show(steps, steps.length - 1, onSeek);
    expect(bars()).toHaveLength(2);
    expect(bars()[1].getAttribute("aria-label")).toMatch(
      /^Commit 2: 1 with something new, 1 with nothing new/,
    );
    await act(async () => bars()[1].click());
    expect(onSeek).toHaveBeenCalledWith(history[1].start);
    expect(host.querySelector(".history-summary")?.textContent).toBe(
      "2 commits. React called 5 components, 1 with nothing new.",
    );
    expect(host.querySelector(".idea-count")?.textContent).toBe("11 of 11");
  });

  it("dims the ideas not reached yet when going back", async () => {
    const steps = clicked(example("Why it rendered"));
    const first = ideaSteps(steps);
    await show(steps, first.get("cascade")!);
    expect(lit()).toBe(9);
    expect(definition()).toMatch(/^Re-render cascade\./);
    await show(steps, first.get("trigger")!);
    expect(lit()).toBe(8);
    expect(definition()).toMatch(/^Triggering a render\./);
    await show(steps, 0);
    expect(lit()).toBe(0);
    expect(bars()).toHaveLength(0);
    expect(definition()).toMatch(/lights up the moment/);
  });
});
