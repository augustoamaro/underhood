// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { motionValue } from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JourneyContext, type Journey } from "../src/animation/useJourney";
import { CurrentStep } from "../src/components/CurrentStep";
import { interpret } from "../src/interpreter/interpreter";

// The explanation keeps two lines so the canvas never moves; what does not
// fit opens over it (UH-33).
let root: Root;
let host: HTMLDivElement;
let fits = true;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no layout: a paragraph is as tall as the test says.
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
    () => (fits ? 40 : 60),
  );
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(40);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fits = true;
});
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
const steps = interpret("let a = 1;\nlet b = a;").steps;
const show = (at: number) =>
  act(async () =>
    root.render(
      createElement(
        JourneyContext.Provider,
        { value: settled },
        createElement(CurrentStep, { event: steps[at].event, changes: [] }),
      ),
    ),
  );
const more = () => host.querySelector<HTMLButtonElement>(".step-words-more");
const whole = () => host.querySelector<HTMLElement>(".step-words-whole")!;

describe("a long explanation", () => {
  it("offers nothing more when it fits in two lines", async () => {
    await show(1);
    expect(more()).toBeNull();
    expect(whole().hidden).toBe(true);
  });
  it("opens the rest over the canvas, and closes again", async () => {
    fits = false;
    await show(1);
    expect(more()!.textContent).toBe("More");
    await act(async () => more()!.click());
    expect(whole().hidden).toBe(false);
    expect(more()!.getAttribute("aria-expanded")).toBe("true");
    expect(whole().textContent).toBe(
      host.querySelector(".step-words")!.textContent,
    );
    await act(async () => more()!.click());
    expect(whole().hidden).toBe(true);
  });
  it("closes by itself on the next step", async () => {
    fits = false;
    await show(1);
    await act(async () => more()!.click());
    await show(2);
    expect(whole().hidden).toBe(true);
    expect(more()!.textContent).toBe("More");
  });
});

// React steps: the JavaScript Step went past is one click away (UH-54).
describe("the JavaScript steps went past", () => {
  const render = (props: object) =>
    act(async () =>
      root.render(
        createElement(
          JourneyContext.Provider,
          { value: settled },
          createElement(CurrentStep, {
            event: steps[0].event,
            changes: [],
            ...props,
          }),
        ),
      ),
    );
  it("says how many, and Show opens them", async () => {
    const onShowSkipped = vi.fn();
    await render({ skipped: 10, onShowSkipped });
    const line = host.querySelector(".step-skipped")!;
    expect(line.textContent).toBe("10 JavaScript steps before this oneShow");
    await act(async () => line.querySelector("button")!.click());
    expect(onShowSkipped).toHaveBeenCalledOnce();
  });
  it("says nothing when none were", async () => {
    await render({});
    expect(host.querySelector(".step-skipped")).toBeNull();
  });
});
