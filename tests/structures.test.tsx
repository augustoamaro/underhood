// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HelpDialog } from "../src/components/HelpDialog";
import { ComponentsPanel } from "../src/visualization/ComponentsPanel";
import { EventLoopPanel } from "../src/visualization/EventLoopPanel";
import { initialState } from "../src/trace/events";
import { examples } from "../src/examples/examples";

// What runs a program is made of data structures: each card is one of them,
// and the help says which.
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has the element but not its modal methods.
  HTMLDialogElement.prototype.showModal ??= () => {};
  HTMLDialogElement.prototype.close ??= () => {};
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const render = (element: ReturnType<typeof createElement>) =>
  act(async () => root.render(element));
const structures = () => {
  const section = [...host.querySelectorAll("section")].find(
    (s) => s.querySelector("h3")?.textContent === "The structures underneath",
  );
  return [...(section?.querySelectorAll("dt") ?? [])].map(
    (dt) => dt.textContent,
  );
};

describe("the structures underneath", () => {
  it("names the structure behind each JavaScript card", async () => {
    await render(createElement(HelpDialog, { open: false, onClose: () => {} }));
    expect(structures()).toEqual([
      "Stack",
      "Queue",
      "Priority queue",
      "Graph",
      "Hash table",
      "Chain",
    ]);
  });
  it("adds React's trees and its list of hooks in React mode", async () => {
    await render(
      createElement(HelpDialog, {
        open: false,
        onClose: () => {},
        mode: "react",
      }),
    );
    expect(structures()).toEqual([
      "Stack",
      "Queue",
      "Priority queue",
      "Graph",
      "Hash table",
      "Chain",
      "Tree",
      "List",
    ]);
  });
  it("says in the Components card's help that hooks are a list in call order", async () => {
    await render(createElement(ComponentsPanel, { tree: [] }));
    expect(host.querySelector(".card-help-text")!.textContent).toMatch(
      /hooks in a list.*order/,
    );
  });
  it("says in the Event loop card that microtasks leave in the order they came", async () => {
    const clock = {
      ...initialState.clock,
      microtasks: [{ id: "m1", label: "then(f)" }],
    };
    await render(createElement(EventLoopPanel, { clock }));
    expect(host.querySelector(".panel-note")!.textContent).toMatch(
      /order they came/,
    );
  });
});

describe("an empty card says only that it is empty", () => {
  it("keeps what the card is for behind its ?, out of the body", async () => {
    await render(createElement(ComponentsPanel, { tree: [] }));
    expect(host.querySelector(".card-empty")!.textContent).toBe(
      "no components yet",
    );
    expect(host.querySelector(".panel-note")).toBeNull();
    const help = host.querySelector(".card-help-button")!;
    expect(help.getAttribute("aria-label")).toBe("About Components");
    expect(help.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("React mode's help and examples", () => {
  const terms = (title: string) => {
    const section = [...host.querySelectorAll("section")].find(
      (s) => s.querySelector("h3")?.textContent === title,
    );
    return [...(section?.querySelectorAll("dt") ?? [])].map(
      (dt) => dt.textContent,
    );
  };
  it("reads the Components, Browser and DOM cards like the others", async () => {
    await render(
      createElement(HelpDialog, {
        open: false,
        onClose: () => {},
        mode: "react",
      }),
    );
    expect(terms("Reading the screen")).toEqual(
      expect.arrayContaining(["Components", "Browser", "DOM"]),
    );
    expect(terms("React mode")).toEqual(
      expect.arrayContaining([
        "Props",
        "Hooks are slots",
        "Dependencies",
        "Keys",
        "React steps",
      ]),
    );
  });
  it("keeps the React cards out of the JavaScript help", async () => {
    await render(createElement(HelpDialog, { open: false, onClose: () => {} }));
    expect(terms("Reading the screen")).not.toContain("Components");
    expect(terms("React mode")).toEqual([]);
  });
  it("orders the React examples so each one builds on the last", () => {
    expect(
      examples
        .filter((e) => "mode" in e && e.mode === "react")
        .map((e) => e.name),
    ).toEqual([
      "First render",
      "Props & lists",
      "State & a click",
      "A controlled input",
      "Checkbox & disabled",
      "Forms",
      "Map in state",
      "Lists & keys",
      "Effects",
      "Refs",
      "useReducer",
      "Why it rendered",
      "A small shop",
    ]);
  });
});
