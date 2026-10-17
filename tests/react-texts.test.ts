import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { describeEvent, plain } from "../src/trace/describeEvent";
import { getTransfers } from "../src/animation/animationController";
import type { DomNode, Interaction, TraceStep } from "../src/trace/events";

// The texts the learning eval of 2026-10-17 found wrong or confusing
// (docs/evals/2026-10-17-react-learning, L3 to L17).

const react = (code: string, interactions: Interaction[] = []) =>
  interpret(code, { mode: "react", interactions });
const example = (id: string) => examples.find((e) => e.id === id)!.code;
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
const words = (step: TraceStep) => {
  const d = describeEvent(step.event);
  return { title: plain(d.title), detail: plain(d.detail) };
};
const of = (steps: TraceStep[], type: TraceStep["event"]["type"]) =>
  steps.filter((s) => s.event.type === type).map(words);

const noDeps = `function App() {
  const [n, setN] = useState(0);
  const [other, setOther] = useState(0);

  useEffect(() => {
    console.log("effect ran, n is", n);
  });

  return (
    <div>
      <button onClick={() => setN(n + 1)}>n: {n}</button>
      <button onClick={() => setOther(other + 1)}>other: {other}</button>
    </div>
  );
}

render(<App />);`;

const twoEffects = `function App() {
  const [n, setN] = useState(0);
  useEffect(() => {
    console.log("first", n);
  }, [n]);
  useEffect(() => {
    console.log("second");
  }, []);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}

render(<App />);`;

describe("effects say why they run", () => {
  it("the first run comes after the first commit", () => {
    const [first] = of(react(example("react-effect")).steps, "effect-run");
    expect(first.detail).toContain("first commit");
  });
  it("an effect with no dependency list runs after every render", () => {
    const runs = of(clicking(noDeps, [1]).steps, "effect-run");
    const last = runs.at(-1)!;
    expect(last.detail).toContain("no dependency list");
    expect(last.detail).toContain("every render");
    expect(last.detail).not.toContain("dependencies changed");
  });
  it("an effect with dependencies names the one that changed", () => {
    const runs = of(clicking(example("react-effect"), [0]).steps, "effect-run");
    expect(runs.at(-1)!.detail).toContain("n went from 0 to 1");
  });
});

describe("effects are counted among effects, not hooks", () => {
  it("a lone effect has no number", () => {
    const trace = clicking(example("react-effect"), [0]);
    const [run] = of(trace.steps, "effect-run");
    const [cleanup] = of(trace.steps, "effect-cleanup");
    expect(run.title).toContain("App's effect");
    expect(run.title).not.toContain("#");
    expect(cleanup.title).toContain("App's effect");
  });
  it("two effects are the first and the second", () => {
    const titles = of(react(twoEffects).steps, "effect-run").map(
      (w) => w.title,
    );
    expect(titles[0]).toContain("effect 1 of 2");
    expect(titles[1]).toContain("effect 2 of 2");
  });
});

describe("the commit", () => {
  it("does not call one text the only change", () => {
    const texts = of(clicking(example("react-renders"), [0]).steps, "dom-text");
    expect(texts.length).toBeGreaterThan(1);
    for (const t of texts) expect(t.detail).not.toContain("only thing");
  });
  it("writes checked and disabled as booleans, not text", () => {
    const code = example("react-checkbox");
    const page = react(code).steps.at(-1)!.state.react!.dom;
    const box = all(page, "input")[0];
    const trace = react(code, [
      { kind: "click", target: box.id, value: "on", checked: false },
    ]);
    const steps = trace.steps.filter((s) => s.event.type === "dom-attribute");
    const titles = steps.map((s) => words(s).title);
    expect(titles).toContain("Commit: set checked to false.");
    expect(titles).toContain("Commit: set disabled to true.");
    const values = steps.flatMap((s) =>
      getTransfers(s.event).map((t) => t.value),
    );
    expect(values).toContain(false);
    expect(values).toContain(true);
  });
});

describe("state updates", () => {
  it("an updater function is named as one", () => {
    const code = `function Counter() {
  const [n, setN] = useState(0);
  return <button onClick={() => setN((prev) => prev + 1)}>{n}</button>;
}

render(<Counter />);`;
    const [queued] = of(clicking(code, [0]).steps, "state-queue");
    expect(queued.title).toContain("an updater function");
    expect(queued.title).not.toContain("anonymous");
  });
  it("a Map changed in place is told to copy the Map", () => {
    const steps = clicking(example("react-map-state"), [0]).steps;
    const same = of(steps, "state-queue").find((w) =>
      w.title.includes("same value"),
    )!;
    expect(same.detail).toContain("new Map(");
    expect(same.detail).not.toContain("[...items");
  });
  it("an array changed in place is still told to spread it", () => {
    const code = `function App() {
  const [items, setItems] = useState(["milk"]);
  function add() {
    items.push("bread");
    setItems(items);
  }
  return <button onClick={add}>{items.length}</button>;
}

render(<App />);`;
    const same = of(clicking(code, [0]).steps, "state-queue")[0];
    expect(same.detail).toContain("[...items, next]");
  });
  it("an effect that sets state on every render stops with React's message", () => {
    const trace = react(`function App() {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(n + 1);
  });
  return <p>{n}</p>;
}

render(<App />);`);
    expect(trace.error?.message).toContain("Maximum update depth exceeded");
  });
});

describe("boxes React and the page make", () => {
  it("props are not described as an instance of a class", () => {
    const allocations = of(
      react(example("react-first")).steps,
      "heap-allocate",
    );
    const props = allocations.find((a) => a.title.includes("props"))!;
    expect(props.detail).not.toContain("class");
    expect(props.detail).toContain("one object");
  });
  it("a node of the page is described as the node, not as a class", () => {
    const allocations = of(
      clicking(example("react-counter"), [0]).steps,
      "heap-allocate",
    );
    const node = allocations.find((a) =>
      a.title.includes("HTMLButtonElement"),
    )!;
    expect(node.detail).not.toContain("live with the class");
    expect(node.detail).toContain("on the page");
  });
});

describe("names in English", () => {
  it("setState and the promise box speak English", () => {
    const counter = JSON.stringify(
      clicking(example("react-counter"), [0]).steps,
    );
    expect(counter).not.toContain("valor");
    const promise = JSON.stringify(
      interpret(
        "const p = new Promise((resolve) => resolve(1));\nasync function f() {\n  await p;\n}\nf();",
      ).steps,
    );
    for (const word of [
      "valor",
      "estado",
      "motivo",
      "continua",
      "falha",
      "recebe",
    ])
      expect(promise).not.toContain(word);
  });
});
