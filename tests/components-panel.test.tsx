// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import type { DomNode, TraceStep } from "../src/trace/events";
import { ComponentsPanel } from "../src/visualization/ComponentsPanel";

// The Components card as the React stage's map (UH-58): a box per component,
// in the colour of what happened to it in the commit, lists as cells, quiet
// branches folded, and a lens that says why.
let root: Root;
let host: HTMLDivElement;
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
const buttons = (nodes: DomNode[]): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === "button" ? [n] : []),
    ...buttons(n.children),
  ]);
/** The program's steps, with its first button clicked once. */
function clicked(code: string): TraceStep[] {
  const page = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!
    .dom;
  return interpret(code, {
    mode: "react",
    interactions: [{ kind: "click", target: buttons(page)[0].id }],
  }).steps;
}
const show = (steps: TraceStep[], index = steps.length - 1) =>
  act(async () =>
    root.render(
      createElement(ComponentsPanel, {
        tree: steps[index].state.react!.tree,
        steps,
        index,
      }),
    ),
  );
const head = (name: string) =>
  [...host.querySelectorAll<HTMLButtonElement>(".map-head")].find(
    (h) => h.querySelector(".map-name")?.textContent === name,
  )!;
const boxOf = (name: string) => head(name).closest<HTMLElement>(".map-box")!;
const lens = () => document.querySelector<HTMLElement>(".map-lens");

describe("the map", () => {
  const steps = clicked(
    examples.find((e) => e.name === "Why it rendered")!.code,
  );
  it("nests each component in the one that renders it", async () => {
    await show(steps);
    expect(boxOf("App").contains(boxOf("Plain"))).toBe(true);
    expect(boxOf("App").contains(boxOf("Kept"))).toBe(true);
    expect(host.querySelector(".count-badge")!.textContent).toBe("3");
  });
  it("colours each box by what happened to it, with its count and reason", async () => {
    await show(steps);
    const seen = ["App", "Plain", "Kept"].map((name) => [
      name,
      boxOf(name).dataset.status,
      head(name).querySelector(".map-renders")!.textContent,
      head(name).querySelector(".map-reason")?.textContent,
    ]);
    expect(seen).toEqual([
      ["App", "state", "×2", "count 0 → 1"],
      ["Plain", "same", "×2", "nothing new"],
      ["Kept", "skipped", "×1", "skipped by memo"],
    ]);
  });
  it("has the four colours that matter in its heading", async () => {
    await show(steps);
    expect(
      [...host.querySelectorAll(".map-legend li")].map((li) => li.textContent),
    ).toEqual([
      "something new",
      "nothing new",
      "skipped by memo",
      "not called",
    ]);
  });
});

describe("a large app", () => {
  // A click renders Counter alone: App and Shelf are not called.
  const code = (books: number) => `function Book({ title }) {
  return <li>{title}</li>;
}
function Shelf() {
  return <ul>{${JSON.stringify(
    Array.from({ length: books }, (_, i) => `B${i + 1}`),
  )}.map((t) => <Book key={t} title={t} />)}</ul>;
}
function Counter() {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}
function App() {
  return (
    <div>
      <Counter />
      <Shelf />
    </div>
  );
}
render(<App />);`;
  it("folds a branch of more than four where nothing happened", async () => {
    await show(clicked(code(5)));
    const shelf = boxOf("Shelf");
    expect(shelf.hasAttribute("data-folded")).toBe(true);
    expect(head("Shelf").querySelector(".map-reason")!.textContent).toBe(
      "5 inside",
    );
    expect(shelf.querySelector(".map-cells")).toBeNull();
    await act(async () => head("Shelf").click());
    expect(boxOf("Shelf").hasAttribute("data-folded")).toBe(false);
    expect(lens()).toBeNull();
  });
  it("leaves open a branch where something happened", async () => {
    const steps = clicked(code(5));
    await show(
      steps,
      steps.findIndex((s) => s.event.type === "interaction") - 1,
    );
    expect(boxOf("Shelf").hasAttribute("data-folded")).toBe(false);
  });
  it("puts a list in one row of cells, each with its key", async () => {
    const steps = clicked(code(5));
    // The first commit: every Book has just rendered.
    await show(
      steps,
      steps.findIndex((s) => s.event.type === "interaction") - 1,
    );
    const list = host.querySelector(".map-list")!;
    expect(list.querySelector(".map-list-name")!.textContent).toBe("Book5");
    expect(
      [...list.querySelectorAll(".map-key")].map((k) => k.textContent),
    ).toEqual(["B1", "B2", "B3", "B4", "B5"]);
  });
  it("keeps only the count in the cells of a list past eight", async () => {
    const steps = clicked(code(9));
    await show(
      steps,
      steps.findIndex((s) => s.event.type === "interaction") - 1,
    );
    const cells = [
      ...host.querySelectorAll<HTMLElement>(".map-cells > .map-box"),
    ];
    expect(cells).toHaveLength(9);
    expect(cells.every((c) => c.dataset.cell === "count")).toBe(true);
    expect(host.querySelector(".map-key")).toBeNull();
    expect(
      cells[0].querySelector(".map-head")!.getAttribute("aria-label"),
    ).toBe("Book B1, rendered 1 time: first render");
  });
});

describe("the lens", () => {
  const steps = clicked(
    examples.find((e) => e.name === "Why it rendered")!.code,
  );
  it("opens on a box with the question, the answer and what changed", async () => {
    await show(steps);
    await act(async () => head("App").click());
    expect(lens()!.querySelector("h3")!.textContent).toBe(
      "Why did App render?",
    );
    expect(lens()!.querySelector(".lens-answer")!.textContent).toBe(
      "Own state",
    );
    const changed = [...lens()!.querySelectorAll("tr[data-changed]")].map(
      (tr) => tr.textContent,
    );
    expect(changed).toEqual(["statecount0 → 1"]);
    expect(head("App").getAttribute("aria-expanded")).toBe("true");
  });
  it("closes with Escape, and on a second click", async () => {
    await show(steps);
    await act(async () => head("Kept").click());
    expect(lens()!.querySelector("h3")!.textContent).toBe(
      "Why was Kept skipped?",
    );
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(lens()).toBeNull();
    await act(async () => head("Plain").click());
    await act(async () => head("Plain").click());
    expect(lens()).toBeNull();
  });
});
