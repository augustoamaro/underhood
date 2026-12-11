// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MotionGlobalConfig, motionValue } from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JourneyContext, type Journey } from "../src/animation/useJourney";
import type { Transfer } from "../src/animation/animationController";
import type { CanvasProps } from "../src/visualization/ExecutionCanvas";
import { ReactStage } from "../src/visualization/ReactStage";
import { PhaseRail } from "../src/visualization/PhaseRail";
import { initialState } from "../src/trace/events";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";

// React mode's stage (UH-57): the rail, the components, the code and the page
// stay in front; every other card waits in the strip, and comes forward when
// the learner opens it or the step's journey reaches it.
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  MotionGlobalConfig.skipAnimations = true;
  // jsdom has no layout: the console scrolls to its last line all the same.
  HTMLElement.prototype.scrollTo = () => {};
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  MotionGlobalConfig.skipAnimations = false;
  vi.unstubAllGlobals();
});

const journey = (transfers: Transfer[] = []): Journey => ({
  phase: "settled",
  active: 0,
  delivered: transfers.length,
  settled: true,
  transfers,
  elapsed: motionValue(0),
  reduced: true,
  paused: false,
  runKey: "stage",
  travels: [],
  received: () => true,
  reportRail: () => {},
});
const toConsole: Transfer = {
  from: "code-line",
  to: "console-output",
  fromArea: "code",
  toArea: "console",
  fromLabel: "Line 5",
  toLabel: "Output",
  label: "string",
  value: "hi",
  tone: "green",
};
const panel = (name: string): ReactNode =>
  createElement("section", { className: "panel", "aria-label": name }, name);
const props = (extra: Partial<CanvasProps> = {}): CanvasProps => ({
  state: initialState,
  cited: { names: new Set(), refs: new Set() },
  speed: 1,
  focus: true,
  codePanel: panel("Source code"),
  stepsPanel: panel("Steps"),
  componentsPanel: panel("Components"),
  browserPanel: panel("Browser"),
  onExplain: () => {},
  awaitingInput: false,
  editing: false,
  ...extra,
});
const show = (extra: Partial<CanvasProps> = {}, transfers: Transfer[] = []) =>
  act(async () =>
    root.render(
      createElement(
        JourneyContext.Provider,
        { value: journey(transfers) },
        createElement(ReactStage, {
          ...props(extra),
          rail: createElement("ol", { className: "phase-rail" }),
        }),
      ),
    ),
  );
const tabs = () =>
  [...host.querySelectorAll<HTMLButtonElement>(".strip-tab")].map((t) =>
    t.textContent?.trim(),
  );
const tab = (name: string) =>
  [...host.querySelectorAll<HTMLButtonElement>(".strip-tab")].find(
    (t) => t.textContent?.trim() === name,
  )!;
const drawer = () => host.querySelector<HTMLElement>(".stage-drawer");
const press = (key: string, target: Element) =>
  act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });

describe("the React stage", () => {
  it("keeps the components, the code and the page in front", async () => {
    await show();
    expect(host.querySelector(".stage-map [aria-label]")!.textContent).toBe(
      "Components",
    );
    expect(host.querySelector(".stage-code [aria-label]")!.textContent).toBe(
      "Source code",
    );
    expect(host.querySelector(".stage-page [aria-label]")!.textContent).toBe(
      "Browser",
    );
    expect(host.querySelector(".stage-rail .phase-rail")).not.toBeNull();
    expect(drawer()).toBeNull();
  });

  it("puts a tab in the strip only for a card the program has", async () => {
    await show();
    expect(tabs()).toEqual(["Steps", "Console", "Memory", "Lab", "Stack"]);
    await show({
      domPanel: panel("DOM"),
      heapPanel: panel("Heap"),
      loopPanel: panel("Event loop"),
      inputPanel: panel("Input"),
    });
    expect(tabs()).toEqual([
      "Steps",
      "Console",
      "DOM",
      "Memory",
      "Heap",
      "Event loop",
      "Lab",
      "Stack",
      "Input",
    ]);
  });

  it("opens a card from its tab, and puts it back from the tab again", async () => {
    await show({ domPanel: panel("DOM") });
    await act(async () => tab("DOM").click());
    expect(drawer()!.textContent).toContain("DOM");
    expect(tab("DOM").getAttribute("aria-pressed")).toBe("true");
    await act(async () => tab("DOM").click());
    expect(drawer()).toBeNull();
    expect(tab("DOM").getAttribute("aria-pressed")).toBe("false");
  });

  it("puts an opened card back with its close button or Escape", async () => {
    await show({ domPanel: panel("DOM") });
    await act(async () => tab("DOM").click());
    await act(async () =>
      host.querySelector<HTMLButtonElement>(".drawer-close")!.click(),
    );
    expect(drawer()).toBeNull();
    await act(async () => tab("Steps").click());
    expect(drawer()!.textContent).toContain("Steps");
    await press("Escape", tab("Steps"));
    expect(drawer()).toBeNull();
  });

  it("leaves Escape to a part of the page that keeps its keys", async () => {
    await show();
    await act(async () => tab("Steps").click());
    const menu = document.createElement("div");
    menu.setAttribute("data-owns-keys", "");
    document.body.append(menu);
    await press("Escape", menu);
    expect(drawer()!.textContent).toContain("Steps");
    menu.remove();
  });

  it("brings forward the card the step's journey reaches, for that step", async () => {
    await show({}, [toConsole]);
    expect(drawer()!.getAttribute("aria-label")).toBe("Console");
    expect(tab("Console").hasAttribute("data-cited")).toBe(true);
    // Nobody opened it: there is nothing to close, and the next step takes
    // it back.
    expect(host.querySelector(".drawer-close")).toBeNull();
    expect(drawer()!.querySelector(".card-role")!.textContent).toBe(
      "Destination",
    );
    await show({}, []);
    expect(drawer()).toBeNull();
  });

  it("keeps in front the card the learner opened, over the one cited", async () => {
    await show({ domPanel: panel("DOM") }, [toConsole]);
    await act(async () => tab("DOM").click());
    expect(drawer()!.textContent).toContain("DOM");
    expect(tab("Console").hasAttribute("data-cited")).toBe(true);
    await press("Escape", tab("DOM"));
    expect(drawer()!.getAttribute("aria-label")).toBe("Console");
  });

  it("brings the input card forward while the program waits for an answer", async () => {
    await show({ inputPanel: panel("Input"), awaitingInput: true });
    expect(drawer()!.textContent).toContain("Input");
  });
});

describe("the phase rail", () => {
  const code = examples.find((e) => e.name === "State & a click")!.code;
  const steps = interpret(code, { mode: "react" }).steps;
  const rail = (index: number) =>
    act(async () => root.render(createElement(PhaseRail, { steps, index })));
  it("marks the stop React is at, and names it for phones", async () => {
    await rail(steps.findIndex((s) => s.event.type === "compare"));
    const current = host.querySelector('[aria-current="step"]')!;
    expect(current.getAttribute("data-phase")).toBe("compare");
    expect(current.querySelector(".rail-meta")!.textContent).toBe("All new");
    expect(host.querySelector(".rail-now")!.textContent).toBe(
      "Compare · All new",
    );
    expect(
      [...host.querySelectorAll(".rail-stop")].map((s) =>
        s.getAttribute("data-state"),
      ),
    ).toEqual(["skipped", "skipped", "done", "current", "ahead", "ahead"]);
  });
  it("waits, dimmed, before React has rendered anything", async () => {
    await rail(0);
    expect(host.querySelector(".phase-rail")!.getAttribute("data-active")).toBe(
      "false",
    );
    expect(host.querySelector('[aria-current="step"]')).toBeNull();
    expect(host.querySelector(".rail-now")).toBeNull();
  });
});
