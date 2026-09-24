import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import {
  formatValue,
  type DomNode,
  type Interaction,
} from "../src/trace/events";

const react = (code: string, interactions: Interaction[] = []) =>
  interpret(code, { mode: "react", interactions });
const text = (nodes: DomNode[]): string =>
  nodes.map((n) => (n.tag === "#text" ? n.text : text(n.children))).join("");
const all = (nodes: DomNode[], tag: string): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === tag ? [n] : []),
    ...all(n.children, tag),
  ]);
const logs = (t: ReturnType<typeof react>) =>
  t.steps
    .at(-1)!
    .state.console.map((e) => e.values.map((v) => formatValue(v)).join(" "));
/** Click the nth button of the page as it stands after the clicks so far. */
const clicking = (code: string, buttons: number[]) => {
  const done: Interaction[] = [];
  for (const n of buttons) {
    const page = react(code, done).steps.at(-1)!.state.react!.dom;
    done.push({ kind: "click", target: all(page, "button")[n].id });
  }
  return react(code, done);
};

const effects = `function App() {
  const [n, setN] = useState(0);
  const [outro, setOutro] = useState(0);
  useEffect(() => {
    console.log("montou");
  }, []);
  useEffect(() => {
    console.log("n agora", n);
    return () => console.log("limpa", n);
  }, [n]);
  return (
    <div>
      <button onClick={() => setN(n + 1)}>n</button>
      <button onClick={() => setOutro(outro + 1)}>outro</button>
    </div>
  );
}
render(<App />);`;

describe("effects run after the page is up to date", () => {
  it("runs them after the commit, not during the render", () => {
    const types = react(effects).steps.map((s) => s.event.type);
    expect(types.indexOf("effect-run")).toBeGreaterThan(
      types.lastIndexOf("dom-create"),
    );
    expect(logs(react(effects))).toEqual(['"montou"', '"n agora" 0']);
  });
  it("runs again only when a dependency changed, cleaning up first", () => {
    expect(logs(clicking(effects, [0]))).toEqual([
      '"montou"',
      '"n agora" 0',
      '"limpa" 0',
      '"n agora" 1',
    ]);
    // Another state changed: [n] is the same, so nothing runs.
    expect(logs(clicking(effects, [1]))).toEqual(['"montou"', '"n agora" 0']);
  });
  it("cleans up when the component leaves the page", () => {
    const code = `function Relogio() {
  useEffect(() => {
    console.log("liga");
    return () => console.log("desliga");
  }, []);
  return <p>tic</p>;
}
function App() {
  const [ver, setVer] = useState(true);
  return (
    <div>
      <button onClick={() => setVer(!ver)}>troca</button>
      {ver && <Relogio />}
    </div>
  );
}
render(<App />);`;
    const trace = clicking(code, [0]);
    expect(trace.error).toBeUndefined();
    expect(logs(trace)).toEqual(['"liga"', '"desliga"']);
    expect(text(trace.steps.at(-1)!.state.react!.dom)).toBe("troca");
  });
  it("lets a custom hook be just a function that calls hooks", () => {
    const code = `function useContador(inicio) {
  const [n, setN] = useState(inicio);
  return [n, () => setN(n + 1)];
}
function App() {
  const [n, mais] = useContador(5);
  return <button onClick={mais}>{n}</button>;
}
render(<App />);`;
    expect(text(clicking(code, [0, 0]).steps.at(-1)!.state.react!.dom)).toBe(
      "7",
    );
  });
});

const lista = `function Item({ nome }) {
  const [vezes, setVezes] = useState(0);
  return (
    <li>
      <button onClick={() => setVezes(vezes + 1)}>{nome} {vezes}</button>
    </li>
  );
}
function App() {
  const [itens, setItens] = useState(["a", "b", "c"]);
  return (
    <div>
      <button onClick={() => setItens([itens[2], itens[0], itens[1]])}>gira</button>
      <button onClick={() => setItens(["z", ...itens])}>novo</button>
      <ul>{itens.map((i) => <Item key={i} nome={i} />)}</ul>
    </div>
  );
}
render(<App />);`;

describe("keys say who is who", () => {
  it("moves nodes instead of rebuilding them, and state follows its key", () => {
    // click "a" (button 2), then rotate
    const trace = clicking(lista, [2, 0]);
    expect(trace.error).toBeUndefined();
    expect(text(all(trace.steps.at(-1)!.state.react!.dom, "ul"))).toBe(
      "c 0a 1b 0",
    );
    const after = trace.steps
      .slice(trace.steps.map((s) => s.event.type).lastIndexOf("interaction"))
      .map((s) => s.event.type);
    expect(after).toContain("dom-move");
    expect(after).not.toContain("dom-create");
    expect(after).not.toContain("dom-remove");
  });
  it("creates only the new one when something is added at the head", () => {
    const trace = clicking(lista, [1]);
    const after = trace.steps
      .slice(trace.steps.map((s) => s.event.type).lastIndexOf("interaction"))
      .map((s) => s.event);
    expect(
      after.filter((e) => e.type === "dom-create" && e.tag === "li"),
    ).toHaveLength(1);
    expect(text(all(trace.steps.at(-1)!.state.react!.dom, "ul"))).toBe(
      "z 0a 0b 0c 0",
    );
  });
});

describe("typing into a controlled input", () => {
  const form = `function App() {
  const [nome, setNome] = useState("");
  return (
    <div>
      <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="nome" />
      <p>Olá, {nome || "?"}</p>
    </div>
  );
}
render(<App />);`;
  it("hands the handler what was typed, and the page follows the state", () => {
    const input = all(react(form).steps.at(-1)!.state.react!.dom, "input")[0];
    expect(input.listeners).toEqual(["change"]);
    const trace = react(form, [
      { kind: "input", target: input.id, value: "A" },
      { kind: "input", target: input.id, value: "An" },
    ]);
    expect(trace.error).toBeUndefined();
    const page = trace.steps.at(-1)!.state.react!.dom;
    expect(text(page)).toBe("Olá, An");
    expect(
      all(page, "input")[0].attributes.find((a) => a.name === "value")?.value,
    ).toBe("An");
  });
});

describe("state set later: a timer, an await, a promise", () => {
  const page = (code: string) => {
    const trace = react(code);
    expect(trace.error).toBeUndefined();
    return text(trace.steps.at(-1)!.state.react!.dom);
  };
  it("renders again after a timer sets state", () => {
    expect(
      page(`function App() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => setN(1), 100);
    return () => clearTimeout(id);
  }, []);
  return <p>{n}</p>;
}
render(<App />);`),
    ).toBe("1");
  });
  it("renders again after an await, as when data arrives in an effect", () => {
    expect(
      page(`function App() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    async function load() {
      const data = await Promise.resolve(["a", "b"]);
      setItems(data);
    }
    load();
  }, []);
  return <p>{items.length ? items.join(",") : "loading"}</p>;
}
render(<App />);`),
    ).toBe("a,b");
  });
  it("renders once for several sets in one task, as React batches them", () => {
    const trace = react(`function App() {
  const [a, setA] = useState(0);
  const [b, setB] = useState(0);
  useEffect(() => {
    setTimeout(() => {
      setA(1);
      setB(2);
    }, 10);
  }, []);
  return <p>{a + b}</p>;
}
render(<App />);`);
    expect(text(trace.steps.at(-1)!.state.react!.dom)).toBe("3");
    const renders = trace.steps.filter((s) => s.event.type === "render").length;
    expect(renders).toBe(2);
  });
  it("renders what a timer set before the page waits for a click", () => {
    const trace = react(`function App() {
  const [n, setN] = useState(0);
  useEffect(() => {
    setTimeout(() => setN(5), 10);
  }, []);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}
render(<App />);`);
    expect(trace.steps.at(-1)!.event.type).toBe("wait-interaction");
    expect(text(trace.steps.at(-1)!.state.react!.dom)).toBe("5");
  });
});
