import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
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
const last = (trace: ReturnType<typeof react>) =>
  trace.steps.at(-1)!.state.react!;

const counter = `function Counter() {
  const [n, setN] = useState(0);
  return (
    <div>
      <p>Value: {n}</p>
      <button className={n ? "on" : "off"} disabled={n > 3} onClick={() => setN(n + 2)}>Add 2</button>
    </div>
  );
}
render(<Counter />);`;

describe("what a commit touched", () => {
  it("marks every node of the first commit new", () => {
    const state = last(react(counter));
    const elements = ["div", "p", "button"].map(
      (tag) => all(state.dom, tag)[0].id,
    );
    for (const id of elements)
      expect(state.touched.nodes).toContainEqual({ nodeId: id, kind: "new" });
  });
  it("marks a text a click changed, with before and after", () => {
    const state = last(clicking(counter, [0]));
    const two = all(state.dom, "#text").find((t) => t.text === "2")!;
    expect(state.touched.nodes).toContainEqual({
      nodeId: two.id,
      kind: "text",
      detail: '"0" → "2"',
    });
  });
  it("joins two attribute changes of one node", () => {
    const code = counter.replace("n > 3", "n > 1");
    const state = last(clicking(code, [0]));
    const button = all(state.dom, "button")[0];
    expect(state.touched.nodes.filter((m) => m.nodeId === button.id)).toEqual([
      {
        nodeId: button.id,
        kind: "attribute",
        detail: 'class="on", disabled="true"',
      },
    ]);
  });
  it("marks keyed rows that moved, and lists removed tags", () => {
    const code = `function List() {
  const [names, setNames] = useState(["a", "b", "c"]);
  return <div>
    <button onClick={() => setNames([names[2], names[0], names[1]])}>Rotate</button>
    <button onClick={() => setNames(names.slice(1))}>Drop</button>
    <ul>{names.map((n) => <li key={n}>{n}</li>)}</ul>
  </div>;
}
render(<List />);`;
    const rotated = last(clicking(code, [0]));
    expect(rotated.touched.nodes.map((m) => m.kind)).toContain("moved");
    expect(rotated.touched.removed).toEqual([]);
    expect(last(clicking(code, [1])).touched.removed).toEqual(["li"]);
  });
  it("keeps the marks through the next render phase", () => {
    const trace = clicking(counter, [0, 0]);
    const render = trace.steps.findLastIndex((s) => s.event.type === "render");
    const during = trace.steps[render].state.react!.touched;
    expect(during.nodes.find((m) => m.kind === "text")?.detail).toBe(
      '"0" → "2"',
    );
    expect(
      last(trace).touched.nodes.find((m) => m.kind === "text")?.detail,
    ).toBe('"2" → "4"');
  });
  it("names the box a ref holds, and forgets a ref whose node left", () => {
    const code = `function App() {
  const field = useRef(null);
  const [shown, setShown] = useState(true);
  return <div>
    <button onClick={() => setShown(false)}>Hide</button>
    {shown && <input ref={field} />}
  </div>;
}
render(<App />);`;
    const trace = react(code);
    const state = last(trace);
    const input = all(state.dom, "input")[0];
    const holder = state.refs[0];
    expect(holder.nodeId).toBe(input.id);
    const current = trace.steps
      .at(-1)!
      .state.heap.find((h) =>
        h.entries.some((e) => e.key === "current" && e.value != null),
      )!;
    const held = current.entries.find((e) => e.key === "current")!.value;
    expect(held).toEqual({ kind: "ref", id: holder.box });
    expect(last(clicking(code, [0])).refs).toEqual([]);
  });
});
