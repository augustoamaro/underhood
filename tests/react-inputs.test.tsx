// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { BrowserPanel } from "../src/visualization/BrowserPanel";
import type { DomNode, Interaction } from "../src/trace/events";

const react = (code: string, interactions: Interaction[] = []) =>
  interpret(code, { mode: "react", interactions });
const page = (code: string) => react(code).steps.at(-1)!.state.react!.dom;
const markup = (dom: DomNode[]) =>
  renderToStaticMarkup(
    createElement(BrowserPanel, {
      dom,
      waiting: true,
      onInteract: () => {},
    }),
  );
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const mount = async (dom: DomNode[], actions: Interaction[]) => {
  await act(async () =>
    root.render(
      createElement(BrowserPanel, {
        dom,
        waiting: true,
        onInteract: (action) => actions.push(action),
      }),
    ),
  );
  return host.querySelector("input")!;
};

describe("the rendered React input", () => {
  it("preserves checked and disabled on the actual input", () => {
    const html = markup(
      page('render(<input type="checkbox" checked={true} disabled={true} />);'),
    );
    expect(html).toMatch(/<input[^>]*\bchecked=""/);
    expect(html).toMatch(/<input[^>]*\bdisabled=""/);
    const off = markup(
      page(
        'render(<input type="checkbox" checked={false} disabled={false} />);',
      ),
    );
    expect(off).not.toMatch(/\b(?:checked|disabled)=""/);
  });

  it("records checkbox checked state and delivers it through e.target.checked", async () => {
    const code = `function App() {
  const [checked, setChecked] = useState(false);
  return <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />;
}
render(<App />);`;
    const dom = page(code);
    const actions: Interaction[] = [];
    const input = await mount(dom, actions);
    expect(input.checked).toBe(false);
    await act(async () => input.click());
    expect(actions).toEqual([
      { kind: "input", target: dom[0].id, value: "on", checked: true },
    ]);
    const checked = react(code, actions);
    expect(checked.error).toBeUndefined();
    expect(
      checked.steps.find((step) => step.event.type === "interaction")?.event,
    ).toMatchObject({ checked: true });
    expect(checked.steps.at(-1)!.state.react!.dom[0].attributes).toContainEqual(
      { name: "checked", value: "true" },
    );

    await mount(checked.steps.at(-1)!.state.react!.dom, actions);
    expect(input.checked).toBe(true);
    await act(async () => input.click());
    const unchecked = react(code, actions);
    expect(unchecked.error).toBeUndefined();
    expect(
      unchecked.steps.at(-1)!.state.react!.dom[0].attributes,
    ).toContainEqual({ name: "checked", value: "false" });
    expect(unchecked.steps.slice(0, checked.steps.length - 1)).toEqual(
      checked.steps.slice(0, -1),
    );
    await mount(unchecked.steps.at(-1)!.state.react!.dom, actions);
    expect(input.checked).toBe(false);
  });

  it("continues to deliver text through e.target.value", async () => {
    const code = `function App() {
  const [value, setValue] = useState("");
  return <input value={value} onChange={(e) => setValue(e.target.value)} />;
}
render(<App />);`;
    const dom = page(code);
    const actions: Interaction[] = [];
    const input = await mount(dom, actions);
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, "typed");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(actions).toEqual([
      { kind: "input", target: dom[0].id, value: "typed" },
    ]);
    const trace = react(code, actions);
    expect(trace.error).toBeUndefined();
    expect(trace.steps.at(-1)!.state.react!.dom[0].attributes).toContainEqual({
      name: "value",
      value: "typed",
    });
    await mount(trace.steps.at(-1)!.state.react!.dom, actions);
    expect(input.value).toBe("typed");
  });

  it("keeps a disabled checkbox checked without dispatching an interaction", async () => {
    const dom = page(
      'render(<input type="checkbox" checked={true} disabled={true} onChange={(e) => console.log(e.target.checked)} />);',
    );
    const actions: Interaction[] = [];
    const input = await mount(dom, actions);
    await act(async () => input.click());
    expect(input.disabled).toBe(true);
    expect(input.checked).toBe(true);
    expect(actions).toEqual([]);
  });

  it("explains the interaction limit and does not invite or dispatch more clicks", async () => {
    const dom = page(
      'render(<button onClick={() => console.log("click")}>Click</button>);',
    );
    const actions: Interaction[] = [];
    await act(async () =>
      root.render(
        createElement(BrowserPanel, {
          dom,
          waiting: true,
          interactionLimitReached: true,
          onInteract: (action) => actions.push(action),
        }),
      ),
    );
    expect(host.textContent).toContain("interaction limit reached");
    expect(host.textContent).not.toContain("your turn");
    expect(host.querySelector("[data-clickable]")).toBeNull();
    await act(async () => host.querySelector("button")!.click());
    expect(actions).toEqual([]);
  });
});

describe("styles drawn on the simulated page", () => {
  it("draws safe properties and leaves out any that could escape the page", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(BrowserPanel, {
          dom: [
            {
              id: "d1",
              tag: "p",
              attributes: [
                {
                  name: "style",
                  value:
                    "color: red; position: fixed; background: url(https://example.com/x.png); font-size: 20px",
                },
              ],
              listeners: [],
              children: [],
            },
          ],
          waiting: false,
          onInteract: () => {},
        }),
      ),
    );
    const p = host.querySelector("p")!;
    expect(p.style.color).toBe("red");
    expect(p.style.fontSize).toBe("20px");
    expect(p.style.position).toBe("");
    expect(p.style.background).toBe("");
    await act(async () => root.unmount());
    host.remove();
  });
});

describe("a form on the simulated page", () => {
  it("records a submit for a button inside a form, after its own click", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const actions: Interaction[] = [];
    const node = (
      id: string,
      tag: string,
      listeners: string[],
      children: DomNode[] = [],
      attributes: DomNode["attributes"] = [],
    ): DomNode => ({ id, tag, attributes, listeners, children });
    await act(async () =>
      root.render(
        createElement(BrowserPanel, {
          dom: [
            node(
              "f",
              "form",
              ["submit"],
              [
                node("b", "button", ["click"]),
                node(
                  "c",
                  "button",
                  [],
                  [],
                  [{ name: "type", value: "button" }],
                ),
              ],
            ),
          ],
          waiting: true,
          onInteract: (a) => actions.push(a),
        }),
      ),
    );
    const [send, plain] = host.querySelectorAll("button");
    await act(async () => send.click());
    await act(async () => plain.click());
    expect(actions).toEqual([
      { kind: "click", target: "b" },
      { kind: "submit", target: "f" },
    ]);
    await act(async () => root.unmount());
    host.remove();
  });
});

describe("select and textarea on the simulated page", () => {
  it("draws the options, and records a choice and typing as changes", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const actions: Interaction[] = [];
    const option = (id: string, value: string): DomNode => ({
      id,
      tag: "option",
      attributes: [{ name: "value", value }],
      listeners: [],
      children: [
        {
          id: `${id}t`,
          tag: "#text",
          text: value,
          attributes: [],
          listeners: [],
          children: [],
        },
      ],
    });
    await act(async () =>
      root.render(
        createElement(BrowserPanel, {
          dom: [
            {
              id: "s",
              tag: "select",
              attributes: [{ name: "value", value: "red" }],
              listeners: ["change"],
              children: [option("o1", "red"), option("o2", "blue")],
            },
            {
              id: "t",
              tag: "textarea",
              attributes: [{ name: "value", value: "" }],
              listeners: ["change"],
              children: [],
            },
          ],
          waiting: true,
          onInteract: (a) => actions.push(a),
        }),
      ),
    );
    const select = host.querySelector("select")!;
    expect(select.value).toBe("red");
    expect(select.options).toHaveLength(2);
    const setValue = (el: HTMLElement, value: string, proto: object) => {
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
      el.dispatchEvent(
        new Event(el.tagName === "SELECT" ? "change" : "input", {
          bubbles: true,
        }),
      );
    };
    await act(async () =>
      setValue(select, "blue", HTMLSelectElement.prototype),
    );
    await act(async () =>
      setValue(
        host.querySelector("textarea")!,
        "hi",
        HTMLTextAreaElement.prototype,
      ),
    );
    expect(actions).toEqual([
      { kind: "input", target: "s", value: "blue" },
      { kind: "input", target: "t", value: "hi" },
    ]);
    await act(async () => root.unmount());
    host.remove();
  });
});
