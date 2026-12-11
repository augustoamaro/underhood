import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { describeEvent, plain } from "../src/trace/describeEvent";
import type { DomNode, Interaction } from "../src/trace/events";

const react = (code: string, interactions: Interaction[] = []) =>
  interpret(code, { mode: "react", interactions });
const all = (nodes: DomNode[], tag: string): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === tag ? [n] : []),
    ...all(n.children, tag),
  ]);
/** Click the nth button of the page as it stands, one click after another. */
const clicking = (code: string, buttons: number[]) => {
  const done: Interaction[] = [];
  for (const n of buttons) {
    const page = react(code, done).steps.at(-1)!.state.react!.dom;
    done.push({ kind: "click", target: all(page, "button")[n].id });
  }
  const trace = react(code, done);
  expect(trace.error).toBeUndefined();
  return trace;
};
/** The render steps after the last click, as the learner reads them. */
const lastRenders = (trace: ReturnType<typeof react>) => {
  const from = trace.steps.findLastIndex((s) => s.event.type === "interaction");
  return trace.steps
    .slice(from)
    .filter((s) => s.event.type === "render" || s.event.type === "render-skip")
    .map((s) => plain(describeEvent(s.event).title));
};

const list = `function Row({ label }) {
  return <li>{label}</li>;
}
function List() {
  const [n, setN] = useState(0);
  return (
    <div>
      <button onClick={() => setN(n + 1)}>More</button>
      <ul>
        <Row label="a" />
        <Row label={"n" + n} />
      </ul>
    </div>
  );
}
render(<List />);`;

describe("why a component rendered", () => {
  it("names the setter call, and the line it is on", () => {
    expect(lastRenders(clicking(list, [0]))[0]).toBe(
      "Render List again: setN(n + 1) asked for it (line 8).",
    );
  });
  it("names every setter when a handler asks more than once", () => {
    const code = `function Form() {
  const [a, setA] = useState(0);
  const [b, setB] = useState(0);
  return <button onClick={() => { setA(1); setB(1); }}>{a + b}</button>;
}
render(<Form />);`;
    expect(lastRenders(clicking(code, [0]))[0]).toBe(
      "Render Form again: setA and setB asked for it.",
    );
  });
  it("names the dispatch call of a reducer", () => {
    const code = `function Todos() {
  const [n, dispatch] = useReducer((s, a) => s + a.by, 0);
  return <button onClick={() => dispatch({ by: 2 })}>{n}</button>;
}
render(<Todos />);`;
    expect(lastRenders(clicking(code, [0]))[0]).toBe(
      "Render Todos again: dispatch({ by: 2 }) asked for it (line 3).",
    );
  });
  it("says which prop changed, and which children got the same ones", () => {
    const [, same, changed] = lastRenders(clicking(list, [0]));
    expect(same).toBe(
      "Render Row again: its parent List rendered. Its props are the same as before.",
    );
    expect(changed).toBe(
      'Render Row again: its parent List rendered, and label changed ("n0" → "n1").',
    );
  });
  it("names memo in the detail of a render that changed nothing", () => {
    const trace = clicking(list, [0]);
    const step = trace.steps.findLast(
      (s) =>
        s.event.type === "render" &&
        s.event.cause.kind === "parent" &&
        !s.event.cause.changed.length,
    )!;
    expect(plain(describeEvent(step.event).detail)).toContain(
      "React.memo(Row) would skip this render.",
    );
  });
  it("renders a child once when both it and its parent asked, and says both", () => {
    const code = `function Child({ onBump }) {
  const [m, setM] = useState(0);
  return <button onClick={() => { setM(m + 1); onBump(); }}>{m}</button>;
}
function Parent() {
  const [n, setN] = useState(0);
  return <div>{n}<Child onBump={() => setN(n + 1)} /></div>;
}
render(<Parent />);`;
    expect(lastRenders(clicking(code, [0]))).toEqual([
      "Render Parent again: setN(n + 1) asked for it (line 7).",
      "Render Child again: setM(m + 1) asked for it (line 3), and its parent Parent rendered.",
    ]);
  });
});

describe("setters stay the same function", () => {
  it("hands back the very same setter on every render", () => {
    const code = `let first;
function App() {
  const [n, setN] = useState(0);
  if (!first) first = setN;
  console.log(first === setN);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}
render(<App />);`;
    const trace = clicking(code, [0, 0]);
    expect(trace.steps.at(-1)!.state.console.map((e) => e.values[0])).toEqual([
      true,
      true,
      true,
    ]);
  });
});

describe("the count and the chip", () => {
  const tree = (trace: ReturnType<typeof react>, at = -1) =>
    trace.steps.at(at)!.state.react!.tree;
  it("counts every render and names the latest cause", () => {
    const [app] = tree(clicking(list, [0, 0]));
    expect(app).toMatchObject({ name: "List", renders: 3, cause: "state" });
    expect(app.children.map((c) => [c.renders, c.cause])).toEqual([
      [3, "parent"],
      [3, "props"],
    ]);
  });
  it("marks what rendered in the latest commit with its round", () => {
    const trace = clicking(list, [0]);
    const {
      round,
      tree: [app],
    } = trace.steps.at(-1)!.state.react!;
    expect(app.round).toBe(round);
    expect(react(list).steps.at(-1)!.state.react!.round).toBeLessThan(round);
  });
  it("shows the count as of each step", () => {
    const trace = clicking(list, [0]);
    const click = trace.steps.findIndex((s) => s.event.type === "interaction");
    expect(tree(trace, click)[0].renders).toBe(1);
    expect(tree(trace)[0].renders).toBe(2);
  });
});

const memoList = (
  row: string,
  pass: string,
) => `const Row = memo(function Row({ label, onPick }) {
  const [hits, setHits] = useState(0);
  console.log("Row", label);
  return <li><button onClick={() => setHits(hits + 1)}>{label}{hits}</button></li>;
});
function List() {
  const [n, setN] = useState(0);
  const [names, setNames] = useState(["a", "b"]);
  return (
    <div>
      <button onClick={() => setN(n + 1)}>More</button>
      <button onClick={() => setNames([...names].reverse())}>Flip</button>
      <ul>
        {names.map((name) => <${row} key={name} label={name} ${pass} />)}
      </ul>
    </div>
  );
}
render(<List />);`;

describe("React.memo", () => {
  const skipped = "Row does not render: memo found the same props.";
  it("skips a memo child with the same props, in a step of its own", () => {
    const trace = clicking(memoList("Row", ""), [0]);
    expect(lastRenders(trace)).toEqual([
      "Render List again: setN(n + 1) asked for it (line 11).",
      skipped,
      skipped,
    ]);
    const [list] = trace.steps.at(-1)!.state.react!.tree;
    expect(list.children.map((c) => [c.renders, c.cause])).toEqual([
      [1, "skipped"],
      [1, "skipped"],
    ]);
  });
  it("skips a memo child given a setter", () => {
    const trace = clicking(memoList("Row", "onPick={setN}"), [0]);
    expect(lastRenders(trace).slice(1)).toEqual([skipped, skipped]);
  });
  it("renders a memo child whose inline function is new", () => {
    const trace = clicking(memoList("Row", "onPick={() => setN(0)}"), [0]);
    expect(lastRenders(trace)[1]).toMatch(
      /its parent List rendered, and onPick changed/,
    );
  });
  it("renders a memo child whose own state changed", () => {
    const trace = clicking(memoList("Row", ""), [2]);
    expect(lastRenders(trace)).toEqual([
      "Render Row again: setHits(hits + 1) asked for it (line 4).",
    ]);
  });
  it("moves skipped keyed rows on the page, keeping their nodes", () => {
    const code = memoList("Row", "");
    const ids = (dom: DomNode[]) => all(dom, "li").map((li) => li.id);
    const before = ids(react(code).steps.at(-1)!.state.react!.dom);
    const trace = clicking(code, [1]);
    expect(ids(trace.steps.at(-1)!.state.react!.dom)).toEqual(
      [...before].reverse(),
    );
    expect(lastRenders(trace).slice(1)).toEqual([skipped, skipped]);
  });
  it("accepts React.memo, and refuses calling a memo component as a function", () => {
    expect(
      react(memoList("Row", "").replace("memo(", "React.memo(")).error,
    ).toBeUndefined();
    expect(
      react("const Row = memo(function Row() {\n  return <p />;\n});\nRow({});")
        .error?.message,
    ).toMatch(/render it as <Row \/>/);
    expect(react("const Row = memo(3);").error?.message).toMatch(
      /memo needs a component/,
    );
  });
});

describe("useMemo and useCallback", () => {
  const counter = (deps: string) => `function App() {
  const [n, setN] = useState(0);
  const [other, setOther] = useState(0);
  const double = useMemo(() => {
    console.log("work");
    return n * 2;
  }, ${deps});
  return (
    <div>
      <button onClick={() => setN(n + 1)}>{double}</button>
      <button onClick={() => setOther(other + 1)}>{other}</button>
    </div>
  );
}
render(<App />);`;
  const logs = (trace: ReturnType<typeof react>) =>
    trace.steps.at(-1)!.state.console.map((e) => e.values.join(" "));
  const memoSteps = (trace: ReturnType<typeof react>) =>
    trace.steps
      .filter((s) => s.event.type === "hook-state" && s.event.hook === "memo")
      .map((s) => plain(describeEvent(s.event).title));
  it("works the value out again only when a dependency changed", () => {
    const trace = clicking(counter("[n]"), [1, 0]);
    expect(logs(trace)).toEqual(["work", "work"]);
    expect(memoSteps(trace)).toEqual([
      "useMemo, hook 3: first render, so it works the value out: 0.",
      "useMemo, hook 3: the dependencies are the same, so it keeps 0.",
      "useMemo, hook 3: a dependency changed, so it works it out again: 2.",
    ]);
  });
  it("works it out on every render without deps, and once with []", () => {
    expect(logs(clicking(counter("undefined"), [1]))).toEqual(["work", "work"]);
    expect(logs(clicking(counter("[]"), [1, 0]))).toEqual(["work"]);
  });
  it("hands back the same function while the deps are the same, so memo can skip", () => {
    const code = (
      pick: string,
    ) => `const Child = memo(function Child({ onPick }) {
  return <button onClick={onPick}>pick</button>;
});
function App() {
  const [n, setN] = useState(0);
  const pick = ${pick};
  return <div><button onClick={() => setN(n + 1)}>{n}</button><Child onPick={pick} /></div>;
}
render(<App />);`;
    expect(
      lastRenders(clicking(code("useCallback(() => setN(0), [])"), [0]))[1],
    ).toBe("Child does not render: memo found the same props.");
    expect(lastRenders(clicking(code("() => setN(0)"), [0]))[1]).toMatch(
      /onPick changed/,
    );
  });
  it("refuses a useMemo without a function", () => {
    const code =
      "function App() {\n  const v = useMemo(3, []);\n  return <p>{v}</p>;\n}\nrender(<App />);";
    expect(react(code).error?.message).toMatch(/useMemo needs a function/);
  });
});

describe("the example", () => {
  it("shows a child rendering for nothing and a memo child skipped", () => {
    const code = examples.find((e) => e.id === "react-renders")!.code;
    expect(lastRenders(clicking(code, [0]))).toEqual([
      "Render App again: setCount(count + 1) asked for it (line 19).",
      "Render Plain again: its parent App rendered. Its props are the same as before.",
      "Kept does not render: memo found the same props.",
    ]);
    expect(lastRenders(clicking(code, [2]))).toEqual([
      "Render App again: setPicked(name) asked for it (line 14).",
      "Render Plain again: its parent App rendered. Its props are the same as before.",
      "Kept does not render: memo found the same props.",
    ]);
  });
});

describe("what the review found", () => {
  it("flashes everything one batch rendered, as one commit", () => {
    const code = `function A() {
  const [a, setA] = useState(0);
  useEffect(() => setA(1), []);
  return <p>{a}</p>;
}
function B() {
  const [b, setB] = useState(0);
  useEffect(() => setB(1), []);
  return <p>{b}</p>;
}
render(<div><A /><B /></div>);`;
    const state = react(code).steps.at(-1)!.state.react!;
    expect(state.tree.map((n) => n.round)).toEqual([state.round, state.round]);
  });
  it("refuses memo's comparison function instead of ignoring it", () => {
    expect(
      react(
        "const Row = memo(function Row() {\n  return <p />;\n}, () => true);",
      ).error?.message,
    ).toMatch(/memo's second argument/);
  });
  it("says why a component did not render, or rendered no child", () => {
    const code = `function Child() {
  return <p>c</p>;
}
function P() {
  const [n, setN] = useState(0);
  return <div>
    <button onClick={() => setN((v) => v)}>same</button>
    <button onClick={() => { setN(1); setN(0); }}>back</button>
    <Child />
  </div>;
}
render(<P />);`;
    const steps = (trace: ReturnType<typeof react>) => {
      const from = trace.steps.findLastIndex(
        (s) => s.event.type === "interaction",
      );
      return trace.steps
        .slice(from)
        .filter((s) => /render/.test(s.event.type))
        .map((s) => plain(describeEvent(s.event).title));
    };
    expect(steps(clicking(code, [0]))).toEqual([
      "P does not render: the update gives back the same state.",
    ]);
    expect(steps(clicking(code, [1]))).toEqual([
      "Render P again: 2 calls to setN asked for it.",
      "P keeps its last output: its state is the same as before.",
    ]);
  });
});
