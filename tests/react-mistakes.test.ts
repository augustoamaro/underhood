import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { describeEvent, plain } from "../src/trace/describeEvent";
import type { DomNode, ExecutionEvent, Interaction } from "../src/trace/events";

// The classic React mistakes are named at the step where they happen (UH-39).
// The programs are the eval's (docs/evals/2026-10-17-react-learning).
const text = (n: DomNode): string => n.text ?? n.children.map(text).join("");
const find = (nodes: DomNode[], label: string): DomNode | undefined => {
  for (const n of nodes) {
    if (n.tag === "button" && text(n).startsWith(label)) return n;
    const inner = find(n.children, label);
    if (inner) return inner;
  }
};
/** Clicks the buttons whose text starts with each label, one after another. */
const run = (code: string, labels: string[] = []) => {
  const done: Interaction[] = [];
  for (const label of labels) {
    const page = interpret(code, {
      mode: "react",
      interactions: done,
    }).steps.at(-1)!.state.react!.dom;
    done.push({ kind: "click", target: find(page, label)!.id });
  }
  return interpret(code, { mode: "react", interactions: done }).steps.map(
    (s) => s.event,
  );
};
const words = (event: ExecutionEvent) => {
  const d = describeEvent(event);
  return { title: plain(d.title), detail: plain(d.detail) };
};
const example = (id: string) => examples.find((e) => e.id === id)!.code;

describe("the classic React mistakes, named", () => {
  it("two setState calls read the same value of this render", () => {
    const code = `function Counter() {
  const [n, setN] = useState(0);
  function addTwice() {
    setN(n + 1);
    setN(n + 1);
  }
  return <button onClick={addTwice}>Count: {n}</button>;
}
render(<Counter />);`;
    const asks = run(code, ["Count"]).filter((e) => e.type === "state-queue");
    expect(asks.map((e) => "repeat" in e && e.repeat !== undefined)).toEqual([
      false,
      true,
    ]);
    const said = words(asks[1]);
    expect(said.title).toBe(
      "Ask React for a new render of Counter, with 1 again.",
    );
    expect(said.detail).toContain(
      "Both calls read n from this render, where it stays 0",
    );
    expect(said.detail).toContain("setN(n => n + 1)");
  });
  it("an updater asked twice is not a repeat", () => {
    const code = `function Counter() {
  const [n, setN] = useState(0);
  function addTwice() {
    setN((p) => p + 1);
    setN((p) => p + 1);
  }
  return <button onClick={addTwice}>Count: {n}</button>;
}
render(<Counter />);`;
    const asks = run(code, ["Count"]).filter((e) => e.type === "state-queue");
    expect(asks.some((e) => "repeat" in e && e.repeat)).toBe(false);
  });
  it("a timer from an earlier render reads that render's value", () => {
    const code = `function App() {
  const [n, setN] = useState(0);
  function addLater() {
    setTimeout(() => setN(n + 1), 100);
    setTimeout(() => setN(n + 1), 200);
  }
  return <button onClick={addLater}>Add 2, later: {n}</button>;
}
render(<App />);`;
    const asks = run(code, ["Add 2"]).filter((e) => e.type === "state-queue");
    expect(asks).toHaveLength(2);
    expect("stale" in asks[0] && asks[0].stale).toBeFalsy();
    const said = words(asks[1]);
    expect(said.title).toBe(
      "n here is 0, from an earlier render: no new render.",
    );
    expect(said.detail).toContain(
      "made by a render where n was 0; the latest has 1",
    );
    expect(said.detail).toContain("setN(n => n + 1)");
  });
  it("an effect's cleanup sees the render it belongs to", () => {
    const cleanups = run(example("react-effect"), ["Clicks"]).filter(
      (e) => e.type === "effect-cleanup",
    );
    expect(cleanups).toHaveLength(1);
    const said = words(cleanups[0]);
    expect(said.title).toBe("Clean up App's effect, made when n was 0.");
    expect(said.detail).toContain("though the latest render has 1");
  });
  it("an index key keeps the state at the place, not with the item", () => {
    const code = `function Item({ name }) {
  const [times, setTimes] = useState(0);
  return (
    <li>
      <button onClick={() => setTimes(times + 1)}>
        {name}: {times}
      </button>
    </li>
  );
}
function App() {
  const [queue, setQueue] = useState(["Ana", "Bia", "Caio"]);
  return (
    <div>
      <button onClick={() => setQueue([queue[2], queue[0], queue[1]])}>Rotate</button>
      <ul>
        {queue.map((name, i) => (
          <Item key={i} name={name} />
        ))}
      </ul>
    </div>
  );
}
render(<App />);`;
    const renders = run(code, ["Ana", "Rotate"]).filter(
      (e) => e.type === "render" && e.placeKey !== undefined,
    );
    expect(renders.map((e) => e.type === "render" && e.placeKey)).toEqual([
      "0",
      "1",
      "2",
    ]);
    expect(words(renders[0]).detail).toMatch(
      /^Its key, 0, is its place in the list\./,
    );
    // The example keys by name: each count follows its item, nothing to name.
    const keyed = run(example("react-keys"), ["Ana", "Rotate"]);
    expect(
      keyed.some((e) => e.type === "render" && e.placeKey !== undefined),
    ).toBe(false);
  });
  it("a copy takes along a change made in place", () => {
    const asks = run(example("react-map-state"), [
      "Change in place",
      "Copy",
    ]).filter((e) => e.type === "state-queue");
    expect(asks).toHaveLength(2);
    const said = words(asks[1]);
    expect(said.detail).toBe(
      'The page shows Map(1) {"tea" => 0}, but the old box already holds Map(1) {"tea" => 1}: the change in place happened, it just never rendered. The copy starts from it, so the page jumps.',
    );
  });
});
