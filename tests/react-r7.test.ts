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

describe("ref={…} on an element: current is the node on the page", () => {
  const focus = `function App() {
  const input = useRef(null);
  return (
    <div>
      <input ref={input} />
      <button onClick={() => input.current.focus()}>focus</button>
    </div>
  );
}
render(<App />);`;
  it("points current at the page's node after the commit, not before", () => {
    const trace = react(focus);
    expect(trace.error).toBeUndefined();
    const last = trace.steps.at(-1)!.state;
    const box = last.heap.find((h) => h.className === "HTMLInputElement")!;
    expect(box.entries).toContainEqual({ key: "tagName", value: "INPUT" });
    const ref = last.heap.find((h) =>
      h.entries.some((e) => e.key === "current"),
    )!;
    expect(ref.entries[0].value).toEqual({ kind: "ref", id: box.id });
  });
  it("focuses that node when the program calls focus()", () => {
    const trace = clicking(focus, [0]);
    expect(trace.error).toBeUndefined();
    const last = trace.steps.at(-1)!.state;
    const input = all(last.react!.dom, "input")[0];
    expect(last.react!.focused).toBe(input.id);
    expect(trace.steps.some((s) => s.event.type === "dom-focus")).toBe(true);
  });
  it("sets current back to null when the node leaves the page", () => {
    const toggle = `function App() {
  const box = useRef(null);
  const [on, setOn] = useState(true);
  return (
    <div>
      {on && <p ref={box}>hi</p>}
      <button onClick={() => setOn(false)}>hide</button>
    </div>
  );
}
render(<App />);`;
    const last = clicking(toggle, [0]).steps.at(-1)!.state;
    const ref = last.heap.find((h) =>
      h.entries.some((e) => e.key === "current"),
    )!;
    expect(ref.entries[0].value).toBeNull();
  });
});

describe("useReducer: dispatch sends an action, the reducer works out the state", () => {
  const counter = `function reducer(state, action) {
  if (action.type === "add") return state + action.by;
  return state;
}
function App() {
  const [n, dispatch] = useReducer(reducer, 0);
  return <button onClick={() => dispatch({ type: "add", by: 2 })}>{n}</button>;
}
render(<App />);`;
  it("runs the reducer on the next render, as a call the learner watches", () => {
    const trace = clicking(counter, [0, 0]);
    expect(page(trace)).toBe("4");
    const calls = trace.steps.filter(
      (s) => s.event.type === "function-call" && s.event.name === "reducer",
    );
    expect(calls).toHaveLength(2);
  });
  it("starts from init(initialArg) when given a third argument", () => {
    const code = counter.replace(
      "useReducer(reducer, 0)",
      "useReducer(reducer, 5, (x) => x * 2)",
    );
    expect(page(react(code))).toBe("10");
  });
  it("hands back the same dispatch on every render", () => {
    const code = `function App() {
  const [n, dispatch] = useReducer((s) => s + 1, 0);
  const first = useRef(null);
  if (!first.current) first.current = dispatch;
  return <button onClick={() => dispatch()}>{String(first.current === dispatch)} {n}</button>;
}
render(<App />);`;
    expect(page(clicking(code, [0, 0]))).toBe("true 2");
  });
});

describe("hooks through the React namespace", () => {
  it("accepts React.useState, React.useEffect, React.useRef and React.useReducer", () => {
    const code = `import React from "react";
function App() {
  const [n, setN] = React.useState(5);
  const box = React.useRef(1);
  const [m] = React.useReducer((s) => s, 2);
  React.useEffect(() => {
    console.log("effect", n + box.current + m);
  }, [n]);
  return <p>{n}</p>;
}
render(<App />);`;
    const trace = react(code);
    expect(page(trace)).toBe("5");
    expect(logs(trace)).toEqual(["effect 8"]);
  });
});
