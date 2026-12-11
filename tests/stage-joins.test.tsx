// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MotionGlobalConfig } from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import type { DomNode, TraceStep } from "../src/trace/events";
import { CodePanel } from "../src/visualization/CodePanel";
import { BrowserPanel } from "../src/visualization/BrowserPanel";
import { ComponentsPanel } from "../src/visualization/ComponentsPanel";
import { StageFocus } from "../src/visualization/stageFocus";
import { JourneyContext, type Journey } from "../src/animation/useJourney";
import { motionValue } from "framer-motion";

// The React stage, joined up (UH-59): the code shows each hook's slot, the
// page shows what Compare found and Commit changed, and a component on the
// map and what it made on the page point at each other.
MotionGlobalConfig.skipAnimations = true;
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLElement.prototype.scrollTo = () => {};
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
const code = examples.find((e) => e.name === "Why it rendered")!.code;
const steps: TraceStep[] = (() => {
  const page = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!
    .dom;
  return interpret(code, {
    mode: "react",
    interactions: [{ kind: "click", target: buttons(page)[0].id }],
  }).steps;
})();
const find = (type: string, from = 0) =>
  steps.findIndex((s, i) => i >= from && s.event.type === type);
const click = find("interaction");

const settled: Journey = {
  phase: "settled",
  active: 0,
  delivered: 0,
  settled: true,
  transfers: [],
  elapsed: motionValue(0),
  reduced: true,
  paused: false,
  runKey: "settled",
  travels: [],
  received: () => true,
  reportRail: () => {},
};
const code_ = (index: number, react = true, editing = false) =>
  createElement(
    JourneyContext.Provider,
    { value: settled },
    createElement(CodePanel, {
      code,
      draft: code,
      filename: "Renders.jsx",
      editing,
      event: steps[index].event,
      speed: 1,
      breakpoints: new Set<number>(),
      steps,
      index,
      react,
      onToggleBreakpoint: () => {},
      onEdit: () => {},
      onDraft: () => {},
      onApply: () => {},
      onCancel: () => {},
    }),
  );
const page = (index: number) =>
  createElement(BrowserPanel, {
    dom: steps[index].state.react!.dom,
    waiting: false,
    onInteract: () => {},
    tree: steps[index].state.react!.tree,
    steps,
    index,
  });

describe("the code's slot notes", () => {
  it("sit under each hook call, with what happened to the slot", async () => {
    const queued = find("state-queue", click);
    await act(async () => root.render(code_(queued)));
    const notes = [...host.querySelectorAll<HTMLElement>(".slot-note")];
    expect(notes).toHaveLength(4);
    expect(notes[0].dataset.status).toBe("queued");
    expect(notes[0].textContent).toBe("1count0queued: count + 1");
    expect(notes[0].hasAttribute("data-now")).toBe(true);
    // Each note sits right under its line.
    expect(notes[0].previousElementSibling!.getAttribute("data-line")).toBe(
      "12",
    );
  });
  it("are not in JavaScript mode, nor while the code is edited", async () => {
    await act(async () => root.render(code_(click, false)));
    expect(host.querySelector(".slot-note")).toBeNull();
    await act(async () => root.render(code_(click, true, true)));
    expect(host.querySelector(".slot-note")).toBeNull();
  });
});

describe("the page through Compare and Commit", () => {
  const compare = find("compare", click);
  it("is marked from Compare, and says it has not changed yet", async () => {
    await act(async () => root.render(page(compare)));
    const marks = [...host.querySelectorAll<HTMLElement>(".page-mark")];
    expect(marks.map((m) => m.textContent)).toEqual(['"0" → "1"', '"0" → "2"']);
    expect(marks.some((m) => m.hasAttribute("data-landed"))).toBe(false);
    expect(host.querySelector(".browser-address")!.textContent).toBe(
      "not changed yet",
    );
  });
  it("is marked solid as the commit lands, then updated", async () => {
    await act(async () => root.render(page(compare + 2)));
    const marks = [...host.querySelectorAll<HTMLElement>(".page-mark")];
    expect(marks.every((m) => m.hasAttribute("data-landed"))).toBe(true);
    expect(host.querySelector(".browser-address")!.textContent).toBe(
      "page updated",
    );
  });
  it("is just the page again once it waits for the learner", async () => {
    await act(async () => root.render(page(steps.length - 1)));
    expect(host.querySelector(".page-mark")).toBeNull();
  });
});

describe("the map and the page", () => {
  const end = steps.length - 1;
  const stage = () =>
    createElement(
      StageFocus,
      null,
      createElement(ComponentsPanel, {
        tree: steps[end].state.react!.tree,
        steps,
        index: end,
      }),
      page(end),
    );
  const over = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    });
  it("outline on the page what a component on the map made", async () => {
    await act(async () => root.render(stage()));
    const plain = [...host.querySelectorAll(".map-head")].find((h) =>
      h.textContent!.startsWith("2Plain"),
    )!;
    await over(plain);
    expect(host.querySelectorAll(".page-xray")).toHaveLength(1);
    expect(
      plain.closest<HTMLElement>(".map-box")!.hasAttribute("data-xray"),
    ).toBe(true);
  });
  it("outline on the map the component a part of the page came from", async () => {
    await act(async () => root.render(stage()));
    const kept = [...host.querySelectorAll(".browser-page button")].find(
      (b) => b.textContent === "Kept",
    )!;
    await over(kept);
    const lit = [...host.querySelectorAll(".map-box[data-xray]")].map(
      (b) => b.querySelector(".map-name")!.textContent,
    );
    expect(lit).toEqual(["Kept"]);
  });
});
