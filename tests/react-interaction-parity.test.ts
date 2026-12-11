// @vitest-environment jsdom
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import ts from "typescript";
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { BrowserPanel } from "../src/visualization/BrowserPanel";
import type { DomNode, Interaction } from "../src/trace/events";

beforeAll(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterAll(() => vi.unstubAllGlobals());
const roots: Root[] = [];
afterEach(async () => {
  await React.act(async () => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
});

type PageNode =
  | string
  | {
      tag: string;
      attributes: Record<string, string>;
      input?: { value: string; checked: boolean; disabled: boolean };
      children: PageNode[];
    };

// IDs are intentionally isolated by BrowserPanel, and data-* / readOnly are
// preview controls, as is the forced button type that keeps this app from
// submitting a form. Compare every other attribute, including classes, input types,
// placeholders and disabled; input value/checked use their live DOM properties.
function pageShape(parent: Node): PageNode[] {
  const result: PageNode[] = [];
  for (const node of parent.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      if (!text) continue;
      const last = result.at(-1);
      if (typeof last === "string") result[result.length - 1] = last + text;
      else result.push(text);
    } else if (node instanceof HTMLElement) {
      const input = node instanceof HTMLInputElement;
      result.push({
        tag: node.localName,
        attributes: Object.fromEntries(
          [...node.attributes]
            .filter(
              ({ name }) =>
                ![
                  "id",
                  "data-anchor",
                  "data-dom-node",
                  "data-clickable",
                  "data-owner",
                  "readonly",
                ].includes(name) &&
                !(node.localName === "button" && name === "type") &&
                !(input && (name === "value" || name === "checked")),
            )
            .map(({ name, value }) => [name, value]),
        ),
        ...(input
          ? {
              input: {
                value: node.value,
                checked: node.checked,
                disabled: node.disabled,
              },
            }
          : {}),
        children: pageShape(node),
      });
    }
  }
  return result;
}

function nodeWithId(nodes: DomNode[], id: string): DomNode | undefined {
  for (const node of nodes) {
    if (node.attributes.some((a) => a.name === "id" && a.value === id))
      return node;
    const child = nodeWithId(node.children, id);
    if (child) return child;
  }
}

/** Only hard-coded, trusted test fixtures run in the host React runtime. */
async function compareWithReact(code: string) {
  const reference = document.createElement("div");
  const preview = document.createElement("div");
  document.body.append(reference, preview);
  const referenceRoot = createRoot(reference);
  const previewRoot = createRoot(preview);
  roots.push(referenceRoot, previewRoot);
  const logs: unknown[][] = [];
  const interactions: Interaction[] = [];
  let trace = interpret(code, { mode: "react", interactions });
  const js = ts.transpileModule(code, {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  await React.act(async () => {
    new Function(
      "React",
      "useState",
      "useEffect",
      "useRef",
      "useReducer",
      "memo",
      "useMemo",
      "useCallback",
      "render",
      "console",
      js,
    )(
      React,
      React.useState,
      React.useEffect,
      React.useRef,
      React.useReducer,
      React.memo,
      React.useMemo,
      React.useCallback,
      (element: React.ReactElement) => referenceRoot.render(element),
      {
        log: (...values: unknown[]) => {
          logs.push(values);
        },
      },
    );
  });

  async function compare() {
    expect(trace.error).toBeUndefined();
    const state = trace.steps.at(-1)!.state;
    await React.act(async () => {
      previewRoot.render(
        React.createElement(BrowserPanel, {
          dom: state.react!.dom,
          waiting: true,
          onInteract: (action) => interactions.push(action),
        }),
      );
    });
    expect(pageShape(preview.querySelector(".browser-page")!)).toEqual(
      pageShape(reference),
    );
    expect(state.console.map((entry) => entry.values)).toEqual(logs);
  }

  /** The id's element on both pages, or the nth match of a selector. */
  function elements(id: string | { select: string; nth: number }) {
    if (typeof id !== "string") {
      const real = reference.querySelectorAll<HTMLElement>(id.select)[id.nth];
      const simulated = preview
        .querySelector(".browser-page")!
        .querySelectorAll<HTMLElement>(id.select)[id.nth];
      expect(real).toBeDefined();
      expect(simulated).toBeDefined();
      return { real, simulated };
    }
    const node = nodeWithId(trace.steps.at(-1)!.state.react!.dom, id);
    expect(node, `the simulated page contains #${id}`).toBeDefined();
    const real = reference.querySelector<HTMLElement>(`#${id}`)!;
    const simulated = preview.querySelector<HTMLElement>(
      `[data-dom-node="${node!.id}"]`,
    )!;
    expect(real).not.toBeNull();
    expect(simulated).not.toBeNull();
    return { real, simulated };
  }

  async function interact(
    id: string | { select: string; nth: number },
    value?: string,
  ) {
    const { real, simulated } = elements(id);
    const before = interactions.length;
    await React.act(async () => {
      for (const element of [real, simulated]) {
        if (value === undefined) element.click();
        else {
          // Bypass React's value tracker just as a browser edit would, then
          // deliver a native input event through the real event system.
          const prototype =
            element instanceof HTMLSelectElement
              ? HTMLSelectElement.prototype
              : element instanceof HTMLTextAreaElement
                ? HTMLTextAreaElement.prototype
                : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(
            element,
            value,
          );
          element.dispatchEvent(
            new Event(
              element instanceof HTMLSelectElement ? "change" : "input",
              {
                bubbles: true,
              },
            ),
          );
        }
      }
    });
    expect(interactions).toHaveLength(before + 1);
    trace = interpret(code, { mode: "react", interactions });
    await compare();
  }

  await compare();
  return { interact, elements, reference, logs };
}

describe("the page after interactions, side by side with live React", () => {
  it("records a checkbox activation once and batches click with change", async () => {
    const page = await compareWithReact(`function App() {
      const [n, setN] = useState(0);
      const [checked, setChecked] = useState(false);
      const ref = useRef(null);
      console.log("render", n, checked);
      return <div onClick={e => {
        console.log("click", e.target.checked, e.target === ref.current);
        setN(n + 1);
      }}>
        <input id="check" ref={ref} type="checkbox" checked={checked}
          onChange={e => {
            console.log("change", n, e.target.checked, ref.current.checked);
            setChecked(e.target.checked);
          }} />
      </div>;
    }
    render(<App />);`);
    await page.interact("check");
    await page.interact("check");
    expect(page.logs).toEqual([
      ["render", 0, false],
      ["click", true, true],
      ["change", 0, true, true],
      ["render", 1, true],
      ["click", false, true],
      ["change", 1, false, false],
      ["render", 2, false],
    ]);
  });

  it("renders two siblings that asked in one click before committing once", async () => {
    const page = await compareWithReact(`let poke;
    function A() {
      const [n, setN] = useState(0);
      console.log("render A", n);
      useEffect(() => { console.log("effect A", n); }, [n]);
      return <button id="a" onClick={() => { setN(n + 1); poke(); }}>{n}</button>;
    }
    function B() {
      const [n, setN] = useState(0);
      poke = () => setN((m) => m + 1);
      console.log("render B", n);
      useEffect(() => { console.log("effect B", n); }, [n]);
      return <p>{n}</p>;
    }
    function App() {
      return <div><A /><B /></div>;
    }
    render(<App />);`);
    await page.interact("a");
    expect(page.logs).toEqual([
      ["render A", 0],
      ["render B", 0],
      ["effect A", 0],
      ["effect B", 0],
      ["render A", 1],
      ["render B", 1],
      ["effect A", 1],
      ["effect B", 1],
    ]);
  });

  it("stopping checkbox click propagation preserves change propagation", async () => {
    const page = await compareWithReact(`function App() {
      const [checked, setChecked] = useState(false);
      return <div onClick={() => console.log("parent-click")}
        onChange={e => { console.log("parent-change", e.target.checked); setChecked(e.target.checked); }}>
        <input id="check" type="checkbox" checked={checked}
          onClick={e => { e.stopPropagation(); console.log("child-click", e.target.checked); }} />
      </div>;
    }
    render(<App />);`);
    await page.interact("check");
    expect(page.logs).toEqual([
      ["child-click", true],
      ["parent-change", true],
    ]);
  });

  it.each(["input", "textarea", "select"])(
    "delivers a controlled %s edit to an ancestor change handler",
    async (tag) => {
      const children =
        tag === "select"
          ? '<option value="old">Old</option><option value="new">New</option>'
          : "";
      const type = tag === "input" ? 'type="text"' : "";
      const page = await compareWithReact(`function App() {
        const [value, setValue] = useState("old");
        return <div id="parent" onChange={e => {
          console.log(e.target.value, e.currentTarget.id);
          setValue(e.target.value);
        }}>
          <${tag} ${type} id="edit" value={value}>${children}</${tag}><p>{value}</p>
        </div>;
      }
      render(<App />);`);
      await page.interact("edit", "new");
      expect(page.reference.querySelector("p")!.textContent).toBe("new");
    },
  );

  it.each([
    ['<option value="a">A</option><option value="b">B</option>', "a"],
    ["<option>A</option><option>B</option>", "A"],
    ["<option> \u00a0A\u00a0 </option>", "\u00a0A\u00a0"],
    [
      '<option disabled value="skip">Skip</option><option value="b">B</option>',
      "b",
    ],
  ])("reads the effective select value for %s", async (options, expected) => {
    const page = await compareWithReact(`function App() {
      const ref = useRef(null);
      useEffect(() => console.log("effect", ref.current.value), []);
      return <select id="select" ref={ref} onClick={e => console.log("click", e.target.value)}>
        ${options}
      </select>;
    }
    render(<App />);`);
    await page.interact("select");
    expect(page.logs).toEqual([
      ["effect", expected],
      ["click", expected],
    ]);
  });

  it("batches a bubbling click and gives each handler its own currentTarget", async () => {
    const page = await compareWithReact(`function App() {
      const [n, setN] = useState(0);
      console.log("render", n);
      return <div id="parent" onClick={e => { console.log(e.target.id, e.currentTarget.id); setN(v => v + 1); }}>
        <button id="child" type="button" onClick={e => { console.log(e.target.id, e.currentTarget.id); setN(v => v + 2); }}>Go</button>
        <p>{n}</p>
      </div>;
    }
    render(<App />);`);
    await page.interact("child");
    await page.interact("child");
    expect(page.reference.querySelector("p")!.textContent).toBe("6");
  });

  it("records the actual descendant once when only an ancestor listens", async () => {
    const page = await compareWithReact(`function App() {
      const [n, setN] = useState(0);
      return <div id="parent" onClick={e => { console.log(e.target.id, e.currentTarget.id); setN(v => v + 1); }}>
        <button type="button"><span id="leaf">Go</span></button><p>{n}</p>
      </div>;
    }
    render(<App />);`);
    await page.interact("leaf");
    expect(page.reference.querySelector("p")!.textContent).toBe("1");
  });

  it.each(["stopPropagation", "preventDefault"])(
    "keeps %s distinct across click handlers",
    async (method) => {
      const page = await compareWithReact(`function App() {
      const [n, setN] = useState(0);
      return <div onClick={e => { console.log("parent", e.defaultPrevented); setN(v => v + 1); }}>
        <button id="child" type="button" onClick={e => {
          e.${method}(); console.log(e.isDefaultPrevented(), e.isPropagationStopped()); setN(v => v + 2);
        }}>Go</button><p>{n}</p>
      </div>;
    }
    render(<App />);`);
      await page.interact("child");
    },
  );

  it("keeps currentTarget, target and ref identity coherent during input", async () => {
    const page = await compareWithReact(`function App() {
      const input = useRef(null);
      const [s, setS] = useState("");
      return <div id="parent" onChange={e => console.log(e.target.id, e.currentTarget.id)}>
        <input id="edit" type="text" ref={input} value={s} onChange={e => {
          console.log(e.currentTarget === input.current, e.currentTarget.value, e.target.id);
          setS(e.target.value);
        }} /><p>{s}</p>
      </div>;
    }
    render(<App />);`);
    await page.interact("edit", "hello");
    await page.interact("edit", "again");
  });

  it.each(["stopPropagation", "preventDefault"])(
    "applies a submit button's default after %s",
    async (method) => {
      const page = await compareWithReact(`function App() {
      const [n, setN] = useState(0);
      return <form onSubmit={e => { e.preventDefault(); console.log("submit"); setN(v => v + 10); }}>
        <button id="send" onClick={e => { e.${method}(); console.log("click"); setN(v => v + 1); }}>Send</button>
        <p>{n}</p>
      </form>;
    }
    render(<App />);`);
      await page.interact("send");
      expect(page.reference.querySelector("p")!.textContent).toBe(
        method === "preventDefault" ? "1" : "11",
      );
    },
  );

  it("submits when only an ancestor outside the form listens", async () => {
    const page = await compareWithReact(`function App() {
      const [n, setN] = useState(0);
      return <section id="outer" onSubmit={e => { e.preventDefault(); console.log(e.target.id, e.currentTarget.id); setN(v => v + 1); }}>
        <form id="form"><button id="send">Send</button></form><p>{n}</p>
      </section>;
    }
    render(<App />);`);
    await page.interact("send");
    expect(page.reference.querySelector("p")!.textContent).toBe("1");
  });

  it("restores a controlled input's DOM value after its change handler", async () => {
    const page = await compareWithReact(`function App() {
      const input = useRef(null);
      return <div>
        <input id="edit" type="text" ref={input} value="fixed" onChange={e => console.log("during", e.currentTarget.value)} />
        <button id="read" type="button" onClick={() => console.log("after", input.current.value)}>Read</button>
      </div>;
    }
    render(<App />);`);
    await page.interact("edit", "typed");
    await page.interact("read");
    expect(page.logs).toEqual([
      ["during", "typed"],
      ["after", "fixed"],
    ]);
  });

  it("keeps counter state, changing attributes, and batched updates in sync", async () => {
    const page = await compareWithReact(`function Counter() {
  const [n, setN] = useState(0);
  return <section className={n > 1 ? "advanced" : "initial"}>
    <p>{n}</p>
    <button id="count" type="button" onClick={() => setN(n + 1)}>Count</button>
    <button id="replace" type="button" onClick={() => { setN(n + 1); setN(n + 1); }}>Replace twice</button>
    <button id="update" type="button" onClick={() => { setN((v) => v + 1); setN((v) => v + 1); }}>Update twice</button>
    <button type="button" disabled={n < 2}>Ready</button>
  </section>;
}
render(<Counter />);`);
    await page.interact("count");
    await page.interact("count");
    await page.interact("replace");
    await page.interact("update");
    expect(page.reference.querySelector("p")!.textContent).toBe("5");
  });

  it("keeps each keyed row's state and DOM identity when reordered", async () => {
    const page = await compareWithReact(`function Row({ name }) {
  const [n, setN] = useState(0);
  return <li><button id={name} type="button" onClick={() => setN(n + 1)}>{name}: {n}</button></li>;
}
function List() {
  const [names, setNames] = useState(["a", "b", "c"]);
  return <div>
    <button id="rotate" type="button" onClick={() => setNames([names[2], names[0], names[1]])}>Rotate</button>
    <ul>{names.map((name) => <Row key={name} name={name} />)}</ul>
  </div>;
}
render(<List />);`);
    const original = page.elements("a");
    await page.interact("a");
    await page.interact("rotate");
    expect(page.reference.querySelector("ul")!.textContent).toBe(
      "c: 0a: 1b: 0",
    );
    expect(page.elements("a").real).toBe(original.real);
    expect(page.elements("a").simulated).toBe(original.simulated);
    await page.interact("a");
    await page.interact("rotate");
    expect(page.reference.querySelector("ul")!.textContent).toBe(
      "b: 0c: 0a: 2",
    );
  });

  it("matches effect cleanup on dependency change, unmount, and remount", async () => {
    const page = await compareWithReact(`function Child() {
  const [n, setN] = useState(0);
  useEffect(() => {
    console.log("effect", n);
    return () => console.log("cleanup", n);
  }, [n]);
  return <button id="child" type="button" onClick={() => setN(n + 1)}>Child {n}</button>;
}
function App() {
  const [visible, setVisible] = useState(true);
  return <div>
    <button id="toggle" type="button" onClick={() => setVisible(!visible)}>Toggle</button>
    {visible && <Child />}
  </div>;
}
render(<App />);`);
    await page.interact("child");
    await page.interact("toggle");
    await page.interact("toggle");
    expect(page.logs).toEqual([
      ["effect", 0],
      ["cleanup", 0],
      ["effect", 1],
      ["cleanup", 1],
      ["effect", 0],
    ]);
    expect(page.elements("child").real.textContent).toBe("Child 0");
  });

  it("matches controlled text input values after typing and clearing", async () => {
    const page = await compareWithReact(`function Form() {
  const [name, setName] = useState("");
  return <div>
    <input id="name" type="text" className="name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
    <p>Hello, {name || "?"}</p>
  </div>;
}
render(<Form />);`);
    await page.interact("name", "Ada");
    await page.interact("name", "Ada & José");
    await page.interact("name", "");
    expect(page.reference.querySelector("p")!.textContent).toBe("Hello, ?");
  });

  it("matches checked properties when a controlled checkbox is toggled", async () => {
    const page = await compareWithReact(`function Form() {
  const [accepted, setAccepted] = useState(false);
  return <div>
    <input id="accept" type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
    <p>{accepted ? "Accepted" : "Waiting"}</p>
    <button type="button" disabled={!accepted}>Continue</button>
  </div>;
}
render(<Form />);`);
    await page.interact("accept");
    expect(page.reference.querySelector("p")!.textContent).toBe("Accepted");
    await page.interact("accept");
    expect(page.reference.querySelector("p")!.textContent).toBe("Waiting");
  });

  it("renders each component as many times as React does", async () => {
    const page = await compareWithReact(`function Row({ label }) {
  console.log("Row", label);
  return <li>{label}</li>;
}
function Child({ onBump }) {
  const [m, setM] = useState(0);
  console.log("Child", m);
  return <button id="both" type="button" onClick={() => { setM(m + 1); onBump(); }}>{m}</button>;
}
function List() {
  const [n, setN] = useState(0);
  console.log("List", n);
  return <div>
    <button id="more" type="button" onClick={() => setN(n + 1)}>More</button>
    <ul><Row label="a" /><Row label={"n" + n} /></ul>
    <Child onBump={() => setN(n + 1)} />
  </div>;
}
render(<List />);`);
    await page.interact("more");
    await page.interact("both");
    await page.interact("more");
  });

  it("skips what React.memo skips, and renders what it renders", async () => {
    const page =
      await compareWithReact(`const Row = React.memo(function Row({ label, onPick }) {
  console.log("Row", label);
  return <li><button id={label} type="button" onClick={() => onPick(label)}>{label}</button></li>;
});
function List() {
  const [n, setN] = useState(0);
  const [names, setNames] = useState(["a", "b"]);
  console.log("List", n);
  return <div>
    <button id="more" type="button" onClick={() => setN(n + 1)}>More</button>
    <button id="flip" type="button" onClick={() => setNames([...names].reverse())}>Flip</button>
    <ul>{names.map((name) => <Row key={name} label={name} onPick={setN} />)}</ul>
  </div>;
}
render(<List />);`);
    await page.interact("more");
    await page.interact("flip");
    await page.interact("a");
  });

  it("recomputes useMemo when React does, and useCallback keeps memo skipping", async () => {
    const page =
      await compareWithReact(`const Child = React.memo(function Child({ onPick }) {
  console.log("Child");
  return <button id="pick" type="button" onClick={onPick}>pick</button>;
});
function App() {
  const [n, setN] = useState(0);
  const [other, setOther] = useState(0);
  const double = useMemo(() => { console.log("work", n); return n * 2; }, [n]);
  const pick = useCallback(() => setOther((o) => o + 1), []);
  return <div>
    <button id="more" type="button" onClick={() => setN(n + 1)}>{double}</button>
    <p>{other}</p>
    <Child onPick={pick} />
  </div>;
}
render(<App />);`);
    await page.interact("more");
    await page.interact("pick");
    await page.interact("more");
  });

  it("keeps the page in order when a memo skip holds a child that rendered alone", async () => {
    const page = await compareWithReact(`function D() {
  const [items, setItems] = useState([1]);
  return <>{items.map((i) => <span key={i}>{i}</span>)}<button id="add" type="button" onClick={() => setItems([...items, items.length + 1])}>add</button></>;
}
const M = React.memo(function M() {
  return <div><D /><p>after</p></div>;
});
function P() {
  const [n, setN] = useState(0);
  return <section><button id="p" type="button" onClick={() => setN(n + 1)}>{n}</button><M /></section>;
}
render(<P />);`);
    await page.interact("add");
    await page.interact("p");
    await page.interact("add");
    await page.interact("p");
  });

  it("removes every node of a subtree whose child rendered alone", async () => {
    const page = await compareWithReact(`function D() {
  const [items, setItems] = useState([1]);
  return <>{items.map((i) => <span key={i}>{i}</span>)}<button id="add" type="button" onClick={() => setItems([...items, items.length + 1])}>add</button></>;
}
function M() {
  return <><D /></>;
}
function P() {
  const [show, setShow] = useState(true);
  return <section><button id="t" type="button" onClick={() => setShow(!show)}>t</button>{show && <M />}</section>;
}
render(<P />);`);
    await page.interact("add");
    await page.interact("t");
    await page.interact("t");
  });

  it("renders nothing for an updater that keeps the state, and no children for a state set back", async () => {
    const page = await compareWithReact(`function Child() {
  console.log("Child");
  return <p>c</p>;
}
function P() {
  const [n, setN] = useState(0);
  console.log("P", n);
  return <div>
    <button id="same" type="button" onClick={() => setN((v) => v)}>same</button>
    <button id="back" type="button" onClick={() => { setN(1); setN(0); }}>back</button>
    <Child />
  </div>;
}
render(<P />);`);
    await page.interact("same");
    await page.interact("back");
  });

  it("keeps the place of a child that renders nothing, so the next keeps its state", async () => {
    const page = await compareWithReact(`function Note() {
  console.log("Note mounts");
  return <p>note</p>;
}
function Counter() {
  const [n, setN] = useState(0);
  console.log("Counter", n);
  return <button id="count" type="button" onClick={() => setN(n + 1)}>{n}</button>;
}
function App() {
  const [show, setShow] = useState(false);
  return <div>
    <button id="toggle" type="button" onClick={() => setShow(!show)}>note</button>
    {show && <Note />}
    <Counter />
  </div>;
}
render(<App />);`);
    await page.interact("count");
    await page.interact("toggle");
    await page.interact("count");
    await page.interact("toggle");
    expect(page.logs).toEqual([
      ["Counter", 0],
      ["Counter", 1],
      ["Note mounts"],
      ["Counter", 1],
      ["Counter", 2],
      ["Counter", 2],
    ]);
  });

  it("follows two Add clicks through the shop as React does", async () => {
    const shop = examples.find((e) => e.id === "react-shop")!.code;
    const page = await compareWithReact(shop);
    await page.interact({ select: "button", nth: 0 });
    await page.interact({ select: "button", nth: 2 });
    expect(page.logs).toEqual([
      ["toast shown:", "Added Mug"],
      ["toast shown:", "Added Tee"],
    ]);
  });
});
