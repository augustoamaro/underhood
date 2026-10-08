import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import type { DomNode, Interaction } from "../src/trace/events";

const run = (code: string, interactions: Interaction[] = []) =>
  interpret(code, { mode: "react", interactions });
const byId = (nodes: DomNode[], id: string): DomNode | undefined => {
  for (const node of nodes) {
    if (node.attributes.some((a) => a.name === "id" && a.value === id))
      return node;
    const child = byId(node.children, id);
    if (child) return child;
  }
};
type Action = {
  id: string;
  kind?: Interaction["kind"];
  value?: string;
  checked?: boolean;
};
const acting = (code: string, actions: Action[]) => {
  const interactions: Interaction[] = [];
  for (const { id, kind = "click", value = "", checked } of actions) {
    const before = run(code, interactions);
    expect(before.error).toBeUndefined();
    const target = byId(before.steps.at(-1)!.state.react!.dom, id);
    expect(target, `page contains ${id}`).toBeDefined();
    interactions.push(
      kind === "input"
        ? {
            kind,
            target: target!.id,
            value,
            ...(checked === undefined ? {} : { checked }),
          }
        : { kind, target: target!.id },
    );
  }
  return run(code, interactions);
};
const logs = (trace: ReturnType<typeof run>) => {
  expect(trace.error).toBeUndefined();
  return trace.steps.at(-1)!.state.console.map((entry) => entry.values);
};

describe("one React event across the page", () => {
  it("explains default submit even without a submit listener", () => {
    const trace = acting(
      `render(<form><button id="send" onClick={() => console.log("click")}>Send</button></form>);`,
      [{ id: "send" }],
    );
    expect(logs(trace)).toEqual([["click"]]);
    expect(
      trace.steps.filter((s) => s.event.type === "submit-reload"),
    ).toHaveLength(1);
  });

  it("records a native submit button with no program listeners", () => {
    const trace = acting(
      `render(<form><button id="send">Send</button></form>);`,
      [{ id: "send" }],
    );
    expect(trace.error).toBeUndefined();
    expect(trace.steps.some((s) => s.event.type === "submit-reload")).toBe(
      true,
    );
    expect(trace.steps.at(-1)!.event.type).toBe("wait-interaction");
  });

  it("uses the post-click render for a physical click's default submit", () => {
    const trace = acting(
      `function App() {
        const [n, setN] = useState(0);
        console.log("render", n);
        return <form onSubmit={e => { e.preventDefault(); console.log("submit", n); }}>
          <button id="send" onClick={() => { console.log("click", n); setN(n + 1); }}>Send</button>
        </form>;
      }
      render(<App />);`,
      [{ id: "send" }],
    );
    expect(logs(trace)).toEqual([
      ["render", 0],
      ["click", 0],
      ["render", 1],
      ["submit", 1],
    ]);
  });

  it.each([
    'e.currentTarget.className = "changed"',
    'e.currentTarget.value += "more"',
    "e.currentTarget.value++",
    "delete e.currentTarget.className",
    '({ value: e.currentTarget.value } = { value: "new" })',
    'Object.assign(e.currentTarget, { className: "changed" })',
  ])("refuses student DOM writes by name: %s", (write) => {
    const trace = acting(
      `render(<button id="child" type="button" onClick={e => {
        try { ${write}; } catch (error) { console.log("caught"); }
      }}>Go</button>);`,
      [{ id: "child" }],
    );
    expect(trace.error?.message).toMatch(/DOM.*(className|value)/);
    expect(trace.steps.at(-1)!.state.console).toHaveLength(0);
  });

  it("runs handlers from child to ancestors, skipping a node without one", () => {
    const trace = acting(
      `render(<section onClick={() => console.log("grand")}>
      <div><p onClick={() => console.log("parent")}>
        <button id="child" onClick={() => console.log("child")}>Go</button>
      </p></div>
    </section>);`,
      [{ id: "child" }],
    );
    expect(logs(trace)).toEqual([["child"], ["parent"], ["grand"]]);
    expect(
      trace.steps.filter((s) => s.event.type === "interaction"),
    ).toHaveLength(1);
  });

  it("starts at a descendant without a listener", () => {
    expect(
      logs(
        acting(
          `render(<div onClick={() => console.log("parent")}>
      <button><span id="leaf">Go</span></button>
    </div>);`,
          [{ id: "leaf" }],
        ),
      ),
    ).toEqual([["parent"]]);
  });

  it("batches state updates from every handler before rendering", () => {
    const code = `function App() {
      const [n, setN] = useState(0);
      console.log("render", n);
      return <div onClick={() => setN(v => v + 1)}>
        <button id="child" onClick={() => setN(v => v + 2)}>Go</button><p>{n}</p>
      </div>;
    }
    render(<App />);`;
    expect(logs(acting(code, [{ id: "child" }]))).toEqual([
      ["render", 0],
      ["render", 3],
    ]);
  });

  it("stopPropagation stops ancestors without canceling the default", () => {
    expect(
      logs(
        acting(
          `render(<div onClick={() => console.log("parent")}>
      <button id="child" onClick={e => {
        e.stopPropagation(); console.log(e.defaultPrevented, e.isPropagationStopped());
      }}>Go</button>
    </div>);`,
          [{ id: "child" }],
        ),
      ),
    ).toEqual([[false, true]]);
  });

  it("preventDefault cancels the default without stopping propagation", () => {
    expect(
      logs(
        acting(
          `render(<div onClick={e => console.log("parent", e.defaultPrevented)}>
      <button id="child" onClick={e => {
        e.preventDefault(); console.log(e.isDefaultPrevented(), e.isPropagationStopped());
      }}>Go</button>
    </div>);`,
          [{ id: "child" }],
        ),
      ),
    ).toEqual([
      [true, false],
      ["parent", true],
    ]);
  });

  it("finishes the captured path before committing removal of the target", () => {
    expect(
      logs(
        acting(
          `function App() {
      const [show, setShow] = useState(true);
      return <div onClick={() => console.log("parent")}>
        {show && <button id="child" onClick={() => { console.log("child"); setShow(false); }}>Go</button>}
      </div>;
    }
    render(<App />);`,
          [{ id: "child" }],
        ),
      ),
    ).toEqual([["child"], ["parent"]]);
  });

  it("does not run a disabled button's own click handler", () => {
    expect(
      logs(
        acting(
          `render(<button id="child" disabled onClick={() => console.log("disabled")}>Go</button>);`,
          [{ id: "child" }],
        ),
      ),
    ).toEqual([]);
  });

  it("submits a form after a click on its button without a click listener", () => {
    expect(
      logs(
        acting(
          `render(<form onSubmit={e => { e.preventDefault(); console.log("submit"); }}>
      <button id="send">Send</button>
    </form>);`,
          [{ id: "send" }],
        ),
      ),
    ).toEqual([["submit"]]);
  });

  it("allows stopPropagation's default submit while keeping click ancestors stopped", () => {
    expect(
      logs(
        acting(
          `render(<form onClick={() => console.log("parent")} onSubmit={e => { e.preventDefault(); console.log("submit"); }}>
      <button id="send" onClick={e => { e.stopPropagation(); console.log("click"); }}>Send</button>
    </form>);`,
          [{ id: "send" }],
        ),
      ),
    ).toEqual([["click"], ["submit"]]);
  });

  it("cancels the default submit with preventDefault while propagating click", () => {
    expect(
      logs(
        acting(
          `render(<form onClick={() => console.log("parent")} onSubmit={e => { e.preventDefault(); console.log("submit"); }}>
      <button id="send" onClick={e => { e.preventDefault(); console.log("click"); }}>Send</button>
    </form>);`,
          [{ id: "send" }],
        ),
      ),
    ).toEqual([["click"], ["parent"]]);
  });

  it("keeps replay deterministic across multiple propagated clicks", () => {
    const code = `function App() {
      const [n, setN] = useState(0);
      return <div onClick={() => setN(v => v + 1)}>
        <button id="child" onClick={() => { setN(v => v + 2); console.log(n); }}>{n}</button>
      </div>;
    }
    render(<App />);`;
    const actions: Action[] = [{ id: "child" }, { id: "child" }];
    expect(logs(acting(code, actions))).toEqual([[0], [3]]);
    expect(acting(code, actions)).toEqual(acting(code, actions));
  });
});

describe("event targets are the page's DOM objects", () => {
  it("keeps target fixed while currentTarget follows each handler", () => {
    expect(
      logs(
        acting(
          `render(<div id="parent" onClick={e => console.log(e.target.id, e.currentTarget.id, e.target === e.currentTarget)}>
      <button id="child" onClick={e => console.log(e.target.id, e.currentTarget.id, e.target === e.currentTarget)}>Go</button>
    </div>);`,
          [{ id: "child" }],
        ),
      ),
    ).toEqual([
      ["child", "child", true],
      ["child", "parent", false],
    ]);
  });

  it("uses the same object as a ref and refreshes its DOM attributes", () => {
    expect(
      logs(
        acting(
          `function App() {
      const button = useRef(null);
      const [n, setN] = useState(0);
      return <button ref={button} id={"b" + n} className={"v" + n} onClick={e => {
        console.log(e.currentTarget === button.current, e.target.id, e.target.className, e.target.tagName);
        setN(n + 1);
      }}>Go</button>;
    }
    render(<App />);`,
          [{ id: "b0" }, { id: "b1" }],
        ),
      ),
    ).toEqual([
      [true, "b0", "v0", "BUTTON"],
      [true, "b1", "v1", "BUTTON"],
    ]);
  });

  it("exposes typed value and checked through target, currentTarget and the ref", () => {
    expect(
      logs(
        acting(
          `function App() {
      const input = useRef(null);
      return <div id="parent" onChange={e => console.log(e.currentTarget.id, e.target.id, e.target.checked)}>
        <input id="edit" ref={input} type="checkbox" onChange={e => {
          console.log(e.currentTarget === input.current, e.target === e.currentTarget,
            e.currentTarget.value, e.currentTarget.checked, input.current.disabled);
        }} />
      </div>;
    }
    render(<App />);`,
          [{ id: "edit", kind: "input", value: "on", checked: true }],
        ),
      ),
    ).toEqual([
      [true, true, "on", true, false],
      ["parent", "edit", true],
    ]);
  });

  it.each(["input", "select", "textarea"])(
    "exposes the new %s value during change",
    (tag) => {
      expect(
        logs(
          acting(
            `render(<${tag} id="edit" value="old" onChange={e => console.log(e.currentTarget.value, e.target.id)} />);`,
            [{ id: "edit", kind: "input", value: "new" }],
          ),
        ),
      ).toEqual([["new", "edit"]]);
    },
  );

  it("propagates submit with a form target and independent default cancellation", () => {
    const trace = acting(
      `render(<section id="outer" onSubmit={e => console.log(e.currentTarget.id, e.target.id, e.defaultPrevented)}>
      <form id="form" onSubmit={e => { e.preventDefault(); console.log(e.currentTarget.id, e.target === e.currentTarget); }} />
    </section>);`,
      [{ id: "form", kind: "submit" }],
    );
    expect(logs(trace)).toEqual([
      ["form", true],
      ["outer", "form", true],
    ]);
    expect(trace.steps.some((s) => s.event.type === "submit-reload")).toBe(
      false,
    );
  });

  it("clears currentTarget after dispatch, retaining target for queued work", () => {
    expect(
      logs(
        acting(
          `render(<button id="child" onClick={e => {
      const current = e.currentTarget;
      setTimeout(() => console.log(e.currentTarget, e.target.id, current.id), 0);
    }}>Go</button>);`,
          [{ id: "child" }],
        ),
      ),
    ).toEqual([[null, "child", "child"]]);
  });

  it("clears currentTarget before an async handler resumes", () => {
    expect(
      logs(
        acting(
          `render(<button id="child" onClick={async e => {
      const current = e.currentTarget;
      await 0;
      console.log(e.currentTarget, current.id);
    }}>Go</button>);`,
          [{ id: "child" }],
        ),
      ),
    ).toEqual([[null, "child"]]);
  });

  it("names a DOM field outside the model as a limitation", () => {
    const trace = acting(
      `render(<button id="child" onClick={e => console.log(e.currentTarget.offsetWidth)}>Go</button>);`,
      [{ id: "child" }],
    );
    expect(trace.error?.message).toMatch(/DOM.*offsetWidth|offsetWidth.*DOM/);
  });
});
