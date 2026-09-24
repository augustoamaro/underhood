import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import type { DomNode, Interaction } from "../src/trace/events";

const react = (code: string, interactions: Interaction[] = []) =>
  interpret(code, { mode: "react", interactions });
const text = (nodes: DomNode[]): string =>
  nodes.map((n) => (n.tag === "#text" ? n.text : text(n.children))).join("");
const all = (nodes: DomNode[], tag: string): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === tag ? [n] : []),
    ...all(n.children, tag),
  ]);
/** Click the nth button of the page as it stands after the clicks so far. */
const clicking = (code: string, buttons: number[]) => {
  const done: Interaction[] = [];
  for (const n of buttons) {
    const page = react(code, done).steps.at(-1)!.state.react!.dom;
    done.push({ kind: "click", target: all(page, "button")[n].id });
  }
  return react(code, done);
};
const logs = (trace: ReturnType<typeof react>) =>
  trace.steps.at(-1)!.state.console.map((e) => e.values.join(" "));
const page = (trace: ReturnType<typeof react>) => {
  expect(trace.error).toBeUndefined();
  return text(trace.steps.at(-1)!.state.react!.dom);
};

describe("useState with a function: the initial value, worked out once", () => {
  const lazy = `function start() {
  console.log("start");
  return 40 + 2;
}
function App() {
  const [n, setN] = useState(() => start());
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}
render(<App />);`;
  it("calls the function on the first render only", () => {
    const trace = clicking(lazy, [0]);
    expect(page(trace)).toBe("43");
    expect(logs(trace)).toEqual(["start"]);
  });
  it("still works out a plain argument on every render, as JavaScript does", () => {
    const eager = lazy.replace("useState(() => start())", "useState(start())");
    const trace = clicking(eager, [0]);
    expect(page(trace)).toBe("43");
    expect(logs(trace)).toEqual(["start", "start"]);
  });
});

describe("useRef: a box that lasts across renders", () => {
  const counter = `function App() {
  const clicks = useRef(0);
  const [n, setN] = useState(0);
  return (
    <div>
      <button onClick={() => { clicks.current++; }}>ref</button>
      <button onClick={() => setN(n + 1)}>render</button>
      <p>{clicks.current}</p>
    </div>
  );
}
render(<App />);`;
  it("keeps what is stored in current, without rendering again", () => {
    // Two clicks on "ref": current is 2, but nothing asked for a render.
    expect(page(clicking(counter, [0, 0]))).toBe("refrender0");
    // A render, for any reason, then shows what current holds.
    expect(page(clicking(counter, [0, 0, 1]))).toBe("refrender2");
  });
  it("is one box in the heap, the same on every render", () => {
    const trace = clicking(counter, [0, 1, 1]);
    const tree = trace.steps.at(-1)!.state.react!.tree;
    const ref = tree[0].hooks[0];
    expect(ref.kind).toBe("ref");
    const refs = trace.steps
      .filter((s) => s.state.react?.tree[0]?.hooks[0])
      .map((s) => JSON.stringify(s.state.react!.tree[0].hooks[0].value));
    expect(new Set(refs).size).toBe(1);
    const box = trace.steps
      .at(-1)!
      .state.heap.find((h) => h.entries.some((e) => e.key === "current"))!;
    expect(box.entries).toEqual([{ key: "current", value: 1 }]);
  });
});
