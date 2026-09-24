// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DomNode, DomTouch } from "../src/trace/events";
import { DomPanel } from "../src/visualization/DomPanel";

const text = (id: string, value: string): DomNode => ({
  id,
  tag: "#text",
  text: value,
  attributes: [],
  listeners: [],
  children: [],
});
const element = (
  id: string,
  tag: string,
  children: DomNode[] = [],
  over: Partial<DomNode> = {},
): DomNode => ({ id, tag, attributes: [], listeners: [], children, ...over });
const page = [
  element("d", "div", [
    element("p", "p", [text("t1", "Value: "), text("t2", "2")]),
    element("b", "button", [text("t3", "Add 2")], {
      attributes: [{ name: "class", value: "add" }],
      listeners: ["click"],
    }),
    element("i", "input", [], {
      attributes: [{ name: "style", value: "color: red; background: blue" }],
    }),
  ]),
];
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
const show = (
  dom: DomNode[],
  nodes: DomTouch[] = [],
  removed: string[] = [],
  refs: { nodeId: string; box: string }[] = [],
  focused?: string,
) =>
  act(async () =>
    root.render(
      createElement(DomPanel, {
        dom,
        touched: { nodes, removed },
        refs,
        focused,
      }),
    ),
  );
const rows = () => [...host.querySelectorAll<HTMLElement>(".dom-row")];

describe("the DOM card", () => {
  it("draws one row per node, indented by depth", async () => {
    await show(page);
    expect(rows().map((r) => r.style.getPropertyValue("--depth"))).toEqual([
      "0",
      "1",
      "2",
      "2",
      "1",
      "2",
      "1",
    ]);
  });
  it("shows tags with attributes and listeners, and text in quotes", async () => {
    await show(page);
    const [, , , , button, label] = rows();
    expect(button.querySelector(".dom-node")!.textContent).toBe(
      '<button class="add" onclick>',
    );
    expect(label.querySelector(".dom-node")!.textContent).toBe('"Add 2"');
  });
  it("marks what the commit touched, with the detail", async () => {
    await show(page, [{ nodeId: "t2", kind: "text", detail: '"0" → "2"' }]);
    const mark = host.querySelector('.dom-mark[data-kind="text"]')!;
    expect(mark.textContent).toBe('text "0" → "2"');
    expect(rows()[3].contains(mark)).toBe(true);
  });
  it("marks only the topmost new row", async () => {
    await show(page, [
      { nodeId: "p", kind: "new" },
      { nodeId: "t1", kind: "new" },
      { nodeId: "t2", kind: "new" },
    ]);
    expect(host.querySelectorAll('.dom-mark[data-kind="new"]')).toHaveLength(1);
    expect(rows()[1].querySelector(".dom-mark")).not.toBeNull();
  });
  it("lists removed tags under the tree", async () => {
    await show(page, [], ["li", "li"]);
    expect(host.querySelector(".dom-removed")!.textContent).toBe(
      "removed: <li>, <li>",
    );
  });
  it("shows the ref box and the focus", async () => {
    await show(page, [], [], [{ nodeId: "i", box: "#7" }], "i");
    const chips = [...rows()[6].querySelectorAll(".dom-chip")].map(
      (c) => c.textContent,
    );
    expect(chips).toEqual(["ref #7", "focus"]);
  });
  it("cuts long attribute values", async () => {
    await show(page);
    expect(rows()[6].querySelector(".dom-node")!.textContent).toBe(
      '<input style="color: red; background: …">',
    );
  });
  it("says what will appear when there is no page yet", async () => {
    await show([]);
    expect(host.textContent).toContain(
      "The page's nodes appear here after the first commit.",
    );
  });
});
