import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { tracePhases } from "../src/trace/phases";
import {
  boxReason,
  componentMap,
  lensFor,
  type ComponentMap,
} from "../src/trace/componentMap";
import type { DomNode, TraceStep, TreeNode } from "../src/trace/events";

// The component map of the React stage (UH-58): which components React
// called in a commit, in what order and why, and which it did not.
const buttons = (nodes: DomNode[]): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === "button" ? [n] : []),
    ...buttons(n.children),
  ]);
/** The program, with its first button clicked once. */
function clicked(code: string) {
  const page = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!
    .dom;
  const steps = interpret(code, {
    mode: "react",
    interactions: [{ kind: "click", target: buttons(page)[0].id }],
  }).steps;
  return { steps, phases: tracePhases(steps) };
}
const nodes = (tree: TreeNode[]): TreeNode[] =>
  tree.flatMap((n) => [n, ...nodes(n.children)]);
/** Each component's status, order and reason, by name. */
function view(steps: TraceStep[], map: ComponentMap, at: number) {
  return Object.fromEntries(
    nodes(steps[at].state.react!.tree).map((n) => {
      const entry = map.entries.get(n.id);
      return [
        n.name,
        [
          entry?.status ?? "idle",
          entry?.order,
          boxReason(n, entry, map),
        ].filter((x) => x !== undefined),
      ];
    }),
  );
}
const why = examples.find((e) => e.name === "Why it rendered")!.code;
const { steps, phases } = clicked(why);
const at = (type: string, from = 0) =>
  steps.findIndex((s, i) => i >= from && s.event.type === type);
const click = at("interaction");
const last = steps.length - 1;
const map = (index: number) => componentMap(steps, phases, index);

describe("the map of a commit", () => {
  it("is empty before React renders anything", () => {
    expect(map(0).active).toBe(false);
  });
  it("shows every component of the first render as new, in render order", () => {
    // The last step of the first commit: with a click recorded, the page
    // does not wait before it.
    const mounted = click - 1;
    expect(view(steps, map(mounted), mounted)).toEqual({
      App: ["mount", 1, "first render"],
      Plain: ["mount", 2, "first render"],
      Kept: ["mount", 3, "first render"],
    });
  });
  it("tells own state, nothing new and skipped by memo apart after a click", () => {
    expect(view(steps, map(last), last)).toEqual({
      App: ["state", 1, "count 0 → 1"],
      Plain: ["same", 2, "nothing new"],
      Kept: ["skipped", 3, "skipped by memo"],
    });
  });
  it("shows the component that asked waiting until React gets to it", () => {
    const batch = at("batch", click);
    const m = map(batch);
    expect(m.rendering).toBe(true);
    expect(view(steps, m, batch)).toEqual({
      App: ["waiting", "1 update waiting"],
      Plain: ["idle"],
      Kept: ["idle"],
    });
  });
  it("lights each component at the step React calls it, in order", () => {
    const lit = steps
      .map((_, i) => i)
      .filter((i) => i > click)
      .flatMap((i) =>
        [...map(i).entries]
          .filter(([, e]) => e.now)
          .map(
            ([id]) =>
              nodes(steps[i].state.react!.tree).find((n) => n.id === id)!.name,
          ),
      );
    expect(lit).toEqual(["App", "Plain", "Kept"]);
  });
  it("names each hook by the variable it goes into", () => {
    const app = steps[last].state.react!.tree[0];
    expect(app.hooks.map((h) => h.name)).toEqual([
      "count",
      "picked",
      "pick",
      "double",
    ]);
  });
});

describe("the lens", () => {
  const tree = steps[last].state.react!.tree;
  const id = (name: string) => nodes(tree).find((n) => n.name === name)!.id;
  it("answers why a component rendered with nothing new", () => {
    const lens = lensFor(tree, id("Plain"), map(last))!;
    expect(lens.question).toBe("Why did Plain render?");
    expect(lens.answer).toBe("Nothing new");
    expect(lens.sentence).toContain("same props as last time");
    expect(lens.rows).toEqual([
      {
        kind: "prop",
        name: "onPick",
        before: expect.stringMatching(/^ƒ #\d+$/),
        after: expect.stringMatching(/^ƒ #\d+$/),
        changed: false,
      },
    ]);
  });
  it("answers why memo skipped a component", () => {
    const lens = lensFor(tree, id("Kept"), map(last))!;
    expect(lens.question).toBe("Why was Kept skipped?");
    expect(lens.answer).toBe("Skipped by memo");
  });
  it("shows the state that changed, before and after", () => {
    const lens = lensFor(tree, id("App"), map(last))!;
    expect(lens.answer).toBe("Own state");
    expect(lens.sentence).toContain("`setCount(count + 1)`");
    expect(lens.rows.filter((r) => r.changed)).toEqual([
      { kind: "state", name: "count", before: "0", after: "1", changed: true },
    ]);
  });
  it("says React hasn't got here yet, before it does", () => {
    const batch = at("batch", click);
    const lens = lensFor(
      steps[batch].state.react!.tree,
      id("Plain"),
      map(batch),
    )!;
    expect(lens.answer).toBe("Not yet");
    expect(lens.sentence).toBe("React hasn't got here yet.");
  });
  it("calls a new function a new prop, even when it does the same thing", () => {
    const code = `const Kid = memo(function Kid({ onReset }) {
  return <button onClick={onReset}>Reset</button>;
});
function App() {
  const [n, setN] = useState(0);
  return (
    <div>
      <button onClick={() => setN(n + 1)}>{n}</button>
      <Kid onReset={() => setN(0)} />
    </div>
  );
}
render(<App />);`;
    const run = clicked(code);
    const end = run.steps.length - 1;
    const m = componentMap(run.steps, run.phases, end);
    const kid = nodes(run.steps[end].state.react!.tree).find(
      (n) => n.name === "Kid",
    )!;
    expect(m.entries.get(kid.id)!.status).toBe("props");
    expect(boxReason(kid, m.entries.get(kid.id), m)).toMatch(
      /^onReset ƒ #\d+ → ƒ #\d+$/,
    );
    const lens = lensFor(run.steps[end].state.react!.tree, kid.id, m)!;
    expect(lens.answer).toBe("New props");
    expect(lens.sentence).toContain(
      "A new function is a new prop, even when it does the same thing.",
    );
  });
  it("shows a state set back to its value as rendered for nothing", () => {
    const code = `function App() {
  const [n, setN] = useState(0);
  return <button onClick={() => { setN(1); setN(0); }}>{n}</button>;
}
render(<App />);`;
    const run = clicked(code);
    const end = run.steps.length - 1;
    const m = componentMap(run.steps, run.phases, end);
    const app = run.steps[end].state.react!.tree[0];
    const lens = lensFor(run.steps[end].state.react!.tree, app.id, m)!;
    // React renders it to work the queue out, finds the value it had, and
    // keeps what is below it.
    expect(lens.answer).toBe("Nothing new");
    expect(lens.sentence).toContain("kept what is below it");
    expect(boxReason(app, m.entries.get(app.id), m)).toBe("same state");
  });
});
