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
/** Act on the page as it stands after what was done so far. */
const acting = (code: string, acts: ((dom: DomNode[]) => Interaction)[]) => {
  const done: Interaction[] = [];
  for (const act of acts)
    done.push(act(react(code, done).steps.at(-1)!.state.react!.dom));
  return react(code, done);
};
const logs = (trace: ReturnType<typeof react>) =>
  trace.steps.at(-1)!.state.console.map((e) => e.values.join(" "));
const page = (trace: ReturnType<typeof react>) => {
  expect(trace.error).toBeUndefined();
  return text(trace.steps.at(-1)!.state.react!.dom);
};

describe("{...props}: an object's entries as attributes", () => {
  it("passes them to a component, and a rest parameter passes them on", () => {
    const code = `function Button({ label, ...rest }) {
  return <button {...rest}>{label}</button>;
}
function App() {
  const props = { label: "Save", disabled: true };
  return <Button {...props} />;
}
render(<App />);`;
    const trace = react(code);
    expect(page(trace)).toBe("Save");
    const button = all(trace.steps.at(-1)!.state.react!.dom, "button")[0];
    expect(button.attributes).toContainEqual({
      name: "disabled",
      value: "true",
    });
  });
  it("lets whatever comes later win, as JSX does", () => {
    const code = `function Show({ a }) {
  return <p>{a}</p>;
}
render(
  <div>
    <Show {...{ a: 1 }} a={2} />
    <Show a={2} {...{ a: 1 }} />
  </div>,
);`;
    expect(page(react(code))).toBe("21");
  });
});

describe("style={{…}}: an object, turned into CSS as React does", () => {
  it("writes the CSS, adding px to plain numbers where CSS needs a unit", () => {
    const trace = react(`render(
  <p style={{ color: "red", fontSize: 20, opacity: 0.5, marginTop: "1em" }}>hi</p>,
);`);
    const p = all(trace.steps.at(-1)!.state.react!.dom, "p")[0];
    expect(p.attributes).toContainEqual({
      name: "style",
      value: "color: red; font-size: 20px; opacity: 0.5; margin-top: 1em",
    });
  });
  it("refuses a style that is not an object, as React does", () => {
    const error = react(`render(<p style="color: red">hi</p>);`).error!;
    expect(error.message).toContain("style");
    expect(error.message).toContain("object");
  });
});

describe("<form onSubmit>: sending a form", () => {
  const form = (body: string) => `function App() {
  const [sent, setSent] = useState(false);
  return (
    <form onSubmit={(e) => { ${body} setSent(true); }}>
      <button>Send</button>
      {sent && <p>sent</p>}
    </form>
  );
}
render(<App />);`;
  const submit = (dom: DomNode[]): Interaction => ({
    kind: "submit",
    target: all(dom, "form")[0].id,
  });
  it("runs onSubmit, and preventDefault keeps the page", () => {
    const trace = acting(form("e.preventDefault();"), [submit]);
    expect(page(trace)).toBe("Sendsent");
    expect(trace.steps.some((s) => s.event.type === "submit-reload")).toBe(
      false,
    );
  });
  it("says the page would reload when onSubmit does not prevent it", () => {
    const trace = acting(form(""), [submit]);
    expect(trace.steps.some((s) => s.event.type === "submit-reload")).toBe(
      true,
    );
  });
});

describe("<select> and <textarea>, controlled like an input", () => {
  it("changes the chosen option through onChange", () => {
    const code = `function App() {
  const [color, setColor] = useState("red");
  return (
    <div>
      <select value={color} onChange={(e) => setColor(e.target.value)}>
        <option value="red">Red</option>
        <option value="blue">Blue</option>
      </select>
      <p>{color}</p>
    </div>
  );
}
render(<App />);`;
    const trace = acting(code, [
      (dom) => ({
        kind: "input",
        target: all(dom, "select")[0].id,
        value: "blue",
      }),
    ]);
    expect(page(trace)).toBe("RedBlueblue");
    const select = all(trace.steps.at(-1)!.state.react!.dom, "select")[0];
    expect(select.attributes).toContainEqual({ name: "value", value: "blue" });
  });
  it("types into a textarea", () => {
    const code = `function App() {
  const [note, setNote] = useState("");
  return (
    <div>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} />
      <p>{note.length}</p>
    </div>
  );
}
render(<App />);`;
    const trace = acting(code, [
      (dom) => ({
        kind: "input",
        target: all(dom, "textarea")[0].id,
        value: "hello",
      }),
    ]);
    expect(page(trace)).toBe("5");
  });
});
