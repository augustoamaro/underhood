import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { describeEvent, plain } from "../src/trace/describeEvent";
import type { DomNode, Interaction } from "../src/trace/events";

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
const counter = `function Contador({ passo }) {
  const [n, setN] = useState(0);
  return (
    <div>
      <p>Valor: {n}</p>
      <button onClick={() => setN(n + passo)}>Somar</button>
    </div>
  );
}
render(<Contador passo={2} />);`;
const click = (code: string, times: number) => {
  const button = find(react(code).steps.at(-1)!.state.react!.dom, "button")!;
  return react(
    code,
    Array.from({ length: times }, () => ({ kind: "click", target: button.id })),
  );
};

describe("state, a click, and another render", () => {
  it("waits for the learner once the page is up", () => {
    const trace = react(counter);
    expect(trace.error).toBeUndefined();
    expect(trace.steps.at(-1)!.event.type).toBe("wait-interaction");
    expect(trace.pendingInteraction).toBe(true);
    expect(
      find(trace.steps.at(-1)!.state.react!.dom, "button")!.listeners,
    ).toEqual(["click"]);
  });
  it("renders again after a click, and changes only the text that differs", () => {
    const trace = click(counter, 1);
    expect(trace.error).toBeUndefined();
    expect(text(trace.steps.at(-1)!.state.react!.dom)).toBe("Valor: 2Somar");
    const after = trace.steps
      .slice(trace.steps.findIndex((s) => s.event.type === "interaction"))
      .map((s) => s.event);
    expect(after.filter((e) => e.type === "state-queue")).toHaveLength(1);
    expect(after.filter((e) => e.type === "render")).toMatchObject([
      { cause: { kind: "state" } },
    ]);
    // One text node changed. Nothing was created, nothing removed.
    expect(
      after.filter((e) => e.type.startsWith("dom-")).map((e) => e.type),
    ).toEqual(["dom-text"]);
  });
  it("keeps state between renders, click after click", () => {
    expect(text(click(counter, 3).steps.at(-1)!.state.react!.dom)).toBe(
      "Valor: 6Somar",
    );
  });
  it("replays: what happened before a click is the same story", () => {
    const before = react(counter).steps;
    const after = click(counter, 1).steps;
    expect(after.slice(0, before.length - 1).map((s) => s.event)).toEqual(
      before.slice(0, -1).map((s) => s.event),
    );
  });
  it("batches: two sets in one handler are one render, and see the same n", () => {
    const code = counter.replace(
      "setN(n + passo)",
      "{ setN(n + 1); setN(n + 1); }",
    );
    const trace = click(code, 1);
    expect(text(trace.steps.at(-1)!.state.react!.dom)).toBe("Valor: 1Somar");
    expect(
      trace.steps.filter(
        (s) => s.event.type === "render" && s.event.cause.kind === "state",
      ),
    ).toHaveLength(1);
  });
  it("applies the function form one after the other", () => {
    const code = counter.replace(
      "setN(n + passo)",
      "{ setN((v) => v + 1); setN((v) => v + 1); }",
    );
    expect(text(click(code, 1).steps.at(-1)!.state.react!.dom)).toBe(
      "Valor: 2Somar",
    );
  });
  it("re-renders children, keeps their state, and swaps what changes shape", () => {
    const code = `function Filho({ n }) {
  const [vezes] = useState(100);
  return <span>{n > 1 ? "muitos" : "poucos"} {vezes}</span>;
}
function App() {
  const [n, setN] = useState(0);
  return (
    <div>
      <button onClick={() => setN(n + 1)}>+</button>
      <Filho n={n} />
      {n > 1 && <em>passou</em>}
    </div>
  );
}
render(<App />);`;
    const trace = click(code, 2);
    expect(trace.error).toBeUndefined();
    expect(text(trace.steps.at(-1)!.state.react!.dom)).toBe(
      "+muitos 100passou",
    );
    expect(
      trace.steps.filter(
        (s) => s.event.type === "dom-create" && s.event.tag === "em",
      ),
    ).toHaveLength(1);
  });
  it("shows hooks on the component, by call order", () => {
    const tree = click(counter, 1).steps.at(-1)!.state.react!.tree;
    expect(tree[0].hooks).toEqual([
      { kind: "state", value: 2, line: 2, name: "n" },
    ]);
  });
  it("refuses a set during render, and hooks outside a component", () => {
    expect(
      react(
        "function A() {\n  const [n, setN] = useState(0);\n  setN(1);\n  return <p>{n}</p>;\n}\nrender(<A />);",
      ).error?.message,
    ).toMatch(/while it renders/);
    expect(react("const [a] = useState(1);").error?.message).toMatch(
      /inside a component/,
    );
  });
  it("still ends a page with nothing to click", () => {
    expect(react("render(<p>oi</p>);").steps.at(-1)!.event.type).toBe(
      "complete",
    );
  });
});

describe("the same value asks for nothing: React compares with Object.is", () => {
  const mutated = `function App() {
  const [xs, setXs] = useState([1]);
  return <button onClick={() => { xs.push(2); setXs(xs); }}>{xs.length}</button>;
}
render(<App />);`;
  it("does not render again when the array was changed in place", () => {
    const trace = click(mutated, 1);
    expect(trace.error).toBeUndefined();
    expect(text(trace.steps.at(-1)!.state.react!.dom)).toBe("1");
    const queued = trace.steps.find((s) => s.event.type === "state-queue")!;
    expect(queued.event).toMatchObject({ same: true });
  });
  it("does not render again for the number it already has", () => {
    const code = `function App() {
  const [n, setN] = useState(0);
  console.log("render", n);
  return <button onClick={() => setN(0)}>{n}</button>;
}
render(<App />);`;
    const trace = click(code, 1);
    expect(
      trace.steps.at(-1)!.state.console.map((e) => e.values.join(" ")),
    ).toEqual(["render 0"]);
  });
  it("says why nothing happens", () => {
    const queued = click(mutated, 1).steps.find(
      (s) => s.event.type === "state-queue",
    )!;
    expect(plain(describeEvent(queued.event).title)).toMatch(/same/i);
  });
});
