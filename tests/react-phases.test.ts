import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { describeEvent } from "../src/trace/describeEvent";
import { PHASES, tracePhases } from "../src/trace/phases";
import type {
  DomNode,
  ExecutionEvent,
  TraceStep,
  TreeNode,
} from "../src/trace/events";

// The macro view's rail (UH-56): every React step has its stop, a commit goes
// through the stops in order, and the trace says when updates wait together
// and what the comparison found, before the page changes.
const buttons = (nodes: DomNode[]): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === "button" ? [n] : []),
    ...buttons(n.children),
  ]);
const all = (nodes: DomNode[]): DomNode[] =>
  nodes.flatMap((n) => [n, ...all(n.children)]);
const reactExamples = examples.filter((e) => "mode" in e && e.mode === "react");
/** Each React example as it loads, and after a click on every button. */
const runs = reactExamples.flatMap((e) => {
  const loaded = interpret(e.code, { mode: "react" });
  const page = loaded.steps.at(-1)!.state.react?.dom ?? [];
  const clicked = interpret(e.code, {
    mode: "react",
    interactions: buttons(page).map((b) => ({
      kind: "click" as const,
      target: b.id,
    })),
  });
  return [
    [`${e.name}, loaded`, loaded.steps],
    [`${e.name}, clicked`, clicked.steps],
  ] as [string, TraceStep[]][];
});
const of = <T extends ExecutionEvent["type"]>(steps: TraceStep[], type: T) =>
  steps
    .map((s, i) => ({ event: s.event, i }))
    .filter(
      (s): s is { event: Extract<ExecutionEvent, { type: T }>; i: number } =>
        s.event.type === type,
    );
const click = (code: string, ...targets: string[]) => {
  const page = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!
    .dom;
  const byId = (id: string) =>
    all(page).find((n) =>
      n.attributes.some((a) => a.name === "id" && a.value === id),
    )!.id;
  return interpret(code, {
    mode: "react",
    interactions: targets.map((t) => ({
      kind: "click" as const,
      target: byId(t),
    })),
  });
};

describe("the stop on the rail for each step", () => {
  const placed = new Set<ExecutionEvent["type"]>([
    "interaction",
    "state-queue",
    "batch",
    "render",
    "render-skip",
    "render-bailout",
    "hook-state",
    "compare",
    "dom-create",
    "dom-text",
    "dom-attribute",
    "dom-move",
    "dom-remove",
    "effect-run",
    "effect-cleanup",
  ]);
  it.each(runs)("%s: every React step has one", (_, steps) => {
    const phases = tracePhases(steps);
    steps.forEach((s, i) => {
      if (placed.has(s.event.type))
        expect(phases[i], `${s.event.type} at step ${i}`).toBeDefined();
    });
  });
  it.each(runs)("%s: a commit goes through them in order", (_, steps) => {
    const phases = tracePhases(steps);
    const rank = (i: number) =>
      phases[i] === undefined ? -1 : PHASES.indexOf(phases[i]);
    for (let i = 1; i < steps.length; i++) {
      if (rank(i) >= rank(i - 1) || rank(i) < 0 || rank(i - 1) < 0) continue;
      // Back to the start only where new work begins.
      expect(["interaction", "dequeued", "batch"]).toContain(
        steps[i].event.type,
      );
    }
  });
  it("puts a handler's JavaScript in Trigger and a component's in Render", () => {
    const code = examples.find((e) => e.name === "State & a click")!.code;
    const page = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!
      .dom;
    const steps = interpret(code, {
      mode: "react",
      interactions: [{ kind: "click", target: buttons(page)[0].id }],
    }).steps;
    const phases = tracePhases(steps);
    const at = steps.findIndex((s) => s.event.type === "interaction");
    const asked = steps.findIndex((s) => s.event.type === "state-queue");
    for (let i = at; i <= asked; i++) expect(phases[i]).toBe("trigger");
    const render = steps.findIndex(
      (s, i) => i > asked && s.event.type === "render",
    );
    expect(phases[render + 1]).toBe("render");
    expect(phases.at(-1)).toBeUndefined();
  });
});

describe("updates that wait together", () => {
  const two = `function App() {
  const [a, setA] = useState(0);
  const [b, setB] = useState(0);
  return <button id="go" onClick={() => { setA(a + 1); setB(b + 1); }}>{a + b}</button>;
}
render(<App />);`;
  it("become one batch, one render and one commit", () => {
    const { steps } = click(two, "go");
    const [batch] = of(steps, "batch");
    expect(of(steps, "batch")).toHaveLength(1);
    expect(batch.event.updates).toBe(2);
    expect(batch.event.components.map((c) => c.name)).toEqual(["App"]);
    expect(of(steps, "render").filter((r) => r.i > batch.i)).toHaveLength(1);
    expect(of(steps, "compare").filter((c) => c.i > batch.i)).toHaveLength(1);
    expect(describeEvent(batch.event).title).toBe(
      "2 updates waited together. `App` renders once, not 2 times.",
    );
  });
  it("one update says the render waited for the code to end", () => {
    const code = examples.find((e) => e.name === "State & a click")!.code;
    const page = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!
      .dom;
    const { steps } = interpret(code, {
      mode: "react",
      interactions: [{ kind: "click", target: buttons(page)[0].id }],
    });
    const [batch] = of(steps, "batch");
    expect(batch.event.updates).toBe(1);
    expect(describeEvent(batch.event).label).toBe("Take the update");
  });
  it("from two siblings commit once, after both render", () => {
    const code = `let poke;
function A() {
  const [n, setN] = useState(0);
  useEffect(() => { console.log("effect A", n); }, [n]);
  return <button id="a" onClick={() => { setN(n + 1); poke(); }}>{n}</button>;
}
function B() {
  const [n, setN] = useState(0);
  poke = () => setN((m) => m + 1);
  useEffect(() => { console.log("effect B", n); }, [n]);
  return <p>{n}</p>;
}
function App() {
  return <div><A /><B /></div>;
}
render(<App />);`;
    const { steps } = click(code, "a");
    const [batch] = of(steps, "batch");
    expect(batch.event.components.map((c) => c.name)).toEqual(["A", "B"]);
    const after = (type: ExecutionEvent["type"]) =>
      steps.flatMap((s, i) =>
        i > batch.i && s.event.type === type ? [i] : [],
      );
    const [compare] = after("compare");
    expect(after("compare")).toHaveLength(1);
    expect(after("render").every((i) => i < compare)).toBe(true);
    expect(after("render")).toHaveLength(2);
    expect(
      after("effect-run").every((i) => i > after("dom-text").at(-1)!),
    ).toBe(true);
    const { event } = of(steps, "compare").at(-1)!;
    expect(event.nodes).toHaveLength(2);
  });
});

describe("the comparison before the commit", () => {
  it.each(runs)("%s: names what the commit then changes", (_, steps) => {
    const compares = of(steps, "compare");
    for (const [k, { event, i }] of compares.entries()) {
      const end = compares[k + 1]?.i ?? steps.length;
      const commit = steps.slice(i + 1, end).map((s) => s.event);
      const page = steps[end - 1].state.react!.dom;
      const inside = (id: string) =>
        event.nodes.some((n) =>
          all(all(page).filter((d) => d.id === n)).some((d) => d.id === id),
        );
      for (const e of commit) {
        if (
          e.type === "dom-text" ||
          e.type === "dom-attribute" ||
          e.type === "dom-move"
        )
          expect(event.nodes).toContain(e.nodeId);
        if (e.type === "dom-create") expect(inside(e.nodeId)).toBe(true);
      }
      expect(event.removed).toHaveLength(
        commit.filter((e) => e.type === "dom-remove").length,
      );
    }
  });
  it("finds everything new on the first render", () => {
    const code = examples.find((e) => e.name === "State & a click")!.code;
    const { steps } = interpret(code, { mode: "react" });
    const [{ event, i }] = of(steps, "compare");
    expect(event.first).toBe(true);
    expect(steps[i].state.react!.dom).toEqual([]);
    expect(event.nodes).toEqual(
      steps.at(-1)!.state.react!.dom.map((n) => n.id),
    );
    expect(describeEvent(event).title).toBe(
      "Compare: nothing is on the page yet, so all of it is new.",
    );
  });
  it("says so when nothing differs", () => {
    const code = `function App() {
  const [n, setN] = useState(0);
  return <button id="go" onClick={() => setN(n + 1)}>Go</button>;
}
render(<App />);`;
    const { steps } = click(code, "go");
    const { event } = of(steps, "compare").at(-1)!;
    expect(event.nodes).toEqual([]);
    expect(describeEvent(event).title).toBe(
      "Compare: nothing differs from the last render, so the page stays as it is.",
    );
  });
});

describe("what the map and the page need", () => {
  it.each(runs)(
    "%s: every node on the page knows its component",
    (_, steps) => {
      const react = steps.at(-1)!.state.react!;
      const ids = new Set<string>();
      const walk = (nodes: TreeNode[]) =>
        nodes.forEach((n) => {
          ids.add(n.id);
          walk(n.children);
        });
      walk(react.tree);
      for (const node of all(react.dom)) expect(ids).toContain(node.owner);
    },
  );
  it("the node a child returns belongs to the child", () => {
    const code = `function Row({ label }) {
  return <li>{label}</li>;
}
function App() {
  return <ul><Row label="a" /></ul>;
}
render(<App />);`;
    const react = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!;
    const [app] = react.tree;
    const [row] = app.children;
    const [ul] = react.dom;
    expect(ul.owner).toBe(app.id);
    expect(ul.children[0].owner).toBe(row.id);
  });
  it("each hook knows its line", () => {
    const code = `function App() {
  const [n, setN] = useState(0);
  const ref = useRef(null);
  useEffect(() => {}, [n]);
  return <p>{n}</p>;
}
render(<App />);`;
    const [app] = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!
      .tree;
    expect(app.hooks.map((h) => h.line)).toEqual([2, 3, 4]);
  });
  it("a component memo skipped is marked in this commit", () => {
    const code = `const Label = memo(function Label({ text }) {
  return <p>{text}</p>;
});
function App() {
  const [n, setN] = useState(0);
  return <div><button id="go" onClick={() => setN(n + 1)}>{n}</button><Label text="hi" /></div>;
}
render(<App />);`;
    const react = click(code, "go").steps.at(-1)!.state.react!;
    const [label] = react.tree[0].children;
    expect(label.cause).toBe("skipped");
    expect(label.round).toBe(react.round);
  });
  it("an effect of a component that leaves is cleaned up after the commit", () => {
    const code = `function Child() {
  useEffect(() => {
    console.log("on");
    return () => console.log("off");
  }, []);
  return <p>child</p>;
}
function App() {
  const [show, setShow] = useState(true);
  return <div><button id="go" onClick={() => setShow(!show)}>Toggle</button>{show && <Child />}</div>;
}
render(<App />);`;
    const { steps } = click(code, "go");
    const [cleanup] = of(steps, "effect-cleanup");
    const [removed] = of(steps, "dom-remove");
    expect(cleanup.i).toBeGreaterThan(removed.i);
    expect(steps.at(-1)!.state.console.map((e) => e.values)).toEqual([
      ["on"],
      ["off"],
    ]);
  });
});
