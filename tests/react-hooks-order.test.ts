import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import type { DomNode, Interaction } from "../src/trace/events";

// React keeps a component's hooks in a list and matches them by call order
// alone. The answers below were taken from React 19.3 itself.
const react = (code: string, interactions: Interaction[] = []) =>
  interpret(code, { mode: "react", interactions });
const text = (nodes: DomNode[]): string =>
  nodes.map((n) => (n.tag === "#text" ? n.text : text(n.children))).join("");
const find = (nodes: DomNode[], tag: string): DomNode | undefined => {
  for (const n of nodes) {
    if (n.tag === tag) return n;
    const inner = find(n.children, tag);
    if (inner) return inner;
  }
};
const clickOnce = (code: string) => {
  const button = find(react(code).steps.at(-1)!.state.react!.dom, "button")!;
  return react(code, [{ kind: "click", target: button.id }]);
};

describe("hooks are a list, matched by the order of the calls", () => {
  it("stops a render that calls a hook the previous one did not", () => {
    const trace = clickOnce(`function App() {
  const [a, setA] = useState(0);
  if (a > 0) {
    const [b] = useState(1);
  }
  return <button onClick={() => setA(a + 1)}>{a}</button>;
}
render(<App />);`);
    expect(trace.error?.message).toMatch(
      /^Rendered more hooks than during the previous render\./,
    );
    expect(trace.error?.message).toMatch(/order/);
    expect(trace.error?.line).toBe(4);
  });
  it("stops a render that returns before reaching a hook it called last time", () => {
    const trace = clickOnce(`function App() {
  const [a, setA] = useState(0);
  if (a > 0) return <p>early</p>;
  const [b] = useState(1);
  return <button onClick={() => setA(a + 1)}>{a}</button>;
}
render(<App />);`);
    expect(trace.error?.message).toMatch(
      /^Rendered fewer hooks than expected\. This may be caused by an accidental early return statement\./,
    );
    expect(trace.error?.line).toBe(3);
  });
  it("warns, and carries on, when another kind of hook takes a slot", () => {
    const trace = clickOnce(`function App() {
  const [a, setA] = useState(0);
  let r;
  if (a === 0) r = useState(7)[0];
  else r = useRef(9);
  return <button onClick={() => setA(a + 1)}>{a + ":" + JSON.stringify(r)}</button>;
}
render(<App />);`);
    expect(trace.error).toBeUndefined();
    const state = trace.steps.at(-1)!.state;
    expect(text(state.react!.dom)).toBe("1:7");
    const errors = state.console.filter((entry) => entry.level === "error");
    expect(errors).toHaveLength(1);
    expect(String(errors[0].values[0])).toMatch(
      /^React has detected a change in the order of Hooks called by App\./,
    );
    expect(String(errors[0].values[0])).toMatch(/useState.*useRef/);
  });
  it("lets a component remounted under a new key start a new list", () => {
    const trace = clickOnce(`function Child({ n }) {
  const [a] = useState(n);
  if (n > 0) {
    const [b] = useState(2);
  }
  return <p>{a}</p>;
}
function App() {
  const [n, setN] = useState(0);
  return (
    <div>
      <Child key={n} n={n} />
      <button onClick={() => setN(n + 1)}>+</button>
    </div>
  );
}
render(<App />);`);
    expect(trace.error).toBeUndefined();
    expect(text(trace.steps.at(-1)!.state.react!.dom)).toBe("1+");
  });
});
