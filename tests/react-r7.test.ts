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
