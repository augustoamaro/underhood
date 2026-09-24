import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import type { DomNode } from "../src/trace/events";

const react = (code: string) => interpret(code, { mode: "react" });
const run = (code: string) => {
  const trace = react(code);
  expect(trace.error).toBeUndefined();
  return trace;
};
const html = (nodes: DomNode[]): string =>
  nodes
    .map((n) =>
      n.tag === "#text"
        ? n.text
        : `<${n.tag}${n.attributes.map((a) => ` ${a.name}="${a.value}"`).join("")}>${html(n.children)}</${n.tag}>`,
    )
    .join("");
const page = (code: string) => html(run(code).steps.at(-1)!.state.react!.dom);

const app = `function Titulo({ texto }) {
  return <h1 className="titulo">{texto}</h1>;
}
function App() {
  const nome = "Ana";
  return (
    <div>
      <Titulo texto={"Olá, " + nome} />
      <p>Você tem {2 + 1} recados.</p>
    </div>
  );
}
render(<App />);`;

describe("two modes, never mixed", () => {
  it("keeps JSX and render out of the JS·TS mode", () => {
    expect(interpret("const x = <p>oi</p>;").error?.kind).toBe("syntax");
    expect(interpret("render(1);").error?.message).toMatch(/render/);
    // and TypeScript's own angle brackets out of React mode's way
    expect(interpret("const n = <number>1;").error).toBeUndefined();
    expect(react("const n = <number>1;").error?.kind).toBe("syntax");
  });
});

describe("the first render", () => {
  it("paints nested components with props into the page", () => {
    expect(page(app)).toBe(
      '<div><h1 class="titulo">Olá, Ana</h1><p>Você tem 3 recados.</p></div>',
    );
  });
  it("renders every component before it touches the page", () => {
    const types = run(app)
      .steps.map((s) => s.event.type)
      .filter((t) => t === "render" || t === "dom-create");
    expect(types).toEqual([
      "render",
      "render",
      "dom-create",
      "dom-create",
      "dom-create",
    ]);
  });
  it("calls a component like any function, with its props", () => {
    const calls = run(app)
      .steps.map((s) => s.event)
      .filter((e) => e.type === "function-call");
    expect(calls.map((c) => c.type === "function-call" && c.name)).toEqual([
      "App",
      "Titulo",
    ]);
  });
  it("keeps the tree of components, with what each one received", () => {
    const tree = run(app).steps.at(-1)!.state.react!.tree;
    expect(tree).toMatchObject([
      {
        name: "App",
        children: [
          { name: "Titulo", props: [{ name: "texto", value: "Olá, Ana" }] },
        ],
      },
    ]);
  });
  it("grows the page one step at a time", () => {
    const sizes = run(app).steps.map(
      (s) => html(s.state.react?.dom ?? []).length,
    );
    expect(sizes[0]).toBe(0);
    expect(new Set(sizes).size).toBeGreaterThan(2);
  });
  it("handles children, fragments, conditionals and lists", () => {
    expect(
      page(
        `function Caixa({ children }) {
  return <section>{children}</section>;
}
function App() {
  const itens = ["a", "b"];
  return (
    <>
      <Caixa><strong>dentro</strong></Caixa>
      {itens.length > 1 && <em>muitos</em>}
      {false}
      <ul>{itens.map((i) => <li key={i}>{i}</li>)}</ul>
    </>
  );
}
render(<App />);`,
      ),
    ).toBe(
      "<section><strong>dentro</strong></section><em>muitos</em><ul><li>a</li><li>b</li></ul>",
    );
  });
  it("accepts the lines a tutorial starts with", () => {
    expect(
      page(
        `import { useState } from "react";
import { createRoot } from "react-dom/client";
export default function App() {
  return <p>oi</p>;
}
createRoot(document.getElementById("root")).render(<App />);`,
      ),
    ).toBe("<p>oi</p>");
  });
});

describe("what it refuses, by name", () => {
  it("names the tag, the attribute and the import", () => {
    expect(react("render(<iframe />);").error?.message).toMatch(/<iframe>/);
    expect(
      react('render(<p dangerouslySetInnerHTML={{ __html: "x" }} />);').error
        ?.message,
    ).toMatch(/dangerouslySetInnerHTML/);
    expect(react('import x from "lodash";').error?.message).toMatch(/lodash/);
    expect(
      react("function A() {\n  return 1;\n}\nrender(A);").error?.message,
    ).toMatch(/render/);
  });
});
