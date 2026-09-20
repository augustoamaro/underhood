import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import {
  formatValue,
  type DomNode,
  type Interaction,
} from "../src/trace/events";

const text = (nodes: DomNode[]): string =>
  nodes
    .map((node) => (node.tag === "#text" ? node.text : text(node.children)))
    .join("");
const buttons = (nodes: DomNode[]): DomNode[] =>
  nodes.flatMap((node) => [
    ...(node.tag === "button" ? [node] : []),
    ...buttons(node.children),
  ]);
const react = (code: string, interactions: Interaction[] = []) =>
  interpret(code, { mode: "react", interactions });
const counter = `function App() {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}
render(<App />);`;
const clicks = (code: string, count: number): Interaction[] => {
  const target = buttons(react(code).steps.at(-1)!.state.react!.dom)[0].id;
  return Array.from({ length: count }, () => ({ kind: "click", target }));
};

describe("React interaction garbage collection", () => {
  it("keeps a counter usable for sixty clicks without retaining discarded event and render objects", () => {
    const trace = react(counter, clicks(counter, 60));
    expect(trace.error).toBeUndefined();
    expect(trace.pendingInteraction).toBe(true);
    expect(text(trace.steps.at(-1)!.state.react!.dom)).toBe("60");
    expect(trace.steps.at(-1)!.state.heap).toHaveLength(0);
  });

  it("preserves the replay prefix and the earlier heap snapshots used by Previous", () => {
    const interactions = clicks(counter, 4);
    const before = react(counter, interactions.slice(0, 3));
    const after = react(counter, interactions);
    expect(after.steps.slice(0, before.steps.length - 1)).toEqual(
      before.steps.slice(0, -1),
    );
    const allocated = after.steps.find(
      (step) => step.event.type === "heap-allocate",
    )!;
    expect(allocated.state.heap).toHaveLength(1);
    expect(after.steps.at(-1)!.state.heap).toHaveLength(0);
  });

  it("keeps state objects, listener captures, and the original effect cleanup reachable", () => {
    const code = `function makeClick(setN, n) {
  const captured = { next: n + 1 };
  return () => setN(captured.next);
}
function StateChild({ n }) {
  const [values] = useState([{ label: "state" }]);
  return <p>{values[0].label} {n}</p>;
}
function CleanupChild() {
  useEffect(() => {
    const captured = { label: "cleanup" };
    return () => console.log(captured.label);
  }, []);
  return null;
}
function App() {
  const [n, setN] = useState(0);
  return <div>
    <button onClick={makeClick(setN, n)}>+</button>
    {n < 3 && <StateChild n={n} />}
    {n < 3 && <CleanupChild />}
  </div>;
}
render(<App />);`;
    const firstTwo = react(code, clicks(code, 2));
    expect(firstTwo.error).toBeUndefined();
    expect(text(firstTwo.steps.at(-1)!.state.react!.dom)).toBe("+state 2");
    const unmounted = react(code, clicks(code, 3));
    expect(unmounted.error).toBeUndefined();
    expect(text(unmounted.steps.at(-1)!.state.react!.dom)).toBe("+");
    expect(
      unmounted.steps
        .at(-1)!
        .state.console.map((entry) =>
          entry.values.map((value) => formatValue(value)),
        ),
    ).toEqual([['"cleanup"']]);
  });
});
