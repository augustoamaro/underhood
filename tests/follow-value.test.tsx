// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { motionValue } from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasFrame, followCanvasTarget } from "../src/animation/canvasLayout";
import { JourneyContext, type Journey } from "../src/animation/useJourney";
import type { Transfer } from "../src/animation/animationController";
import { MovingValue } from "../src/visualization/MovingValue";

const size = { width: 390, height: 580 };
const cards = [
  { id: "memory", x: 510, y: 35, width: 385, height: 335 },
  { id: "console", x: 2400, y: 645, width: 385, height: 230 },
];
const transfer: Transfer = {
  from: "memory-a",
  to: "console-a",
  fromArea: "memory",
  toArea: "console",
  fromLabel: "a",
  toLabel: "Output",
  label: "number",
  value: 42,
  tone: "green",
};
let root: Root;
let host: HTMLDivElement;
let viewport: ReturnType<typeof canvasFrame>;
let counter = 0;

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 16),
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  // jsdom has no layout engine. Only physical measurements are supplied;
  // routing, offscreen rejection, and packet rendering use the real component.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      if (
        this.hasAttribute("data-flow-surface") ||
        this.hasAttribute("data-execution-canvas")
      )
        return rect(0, 0, size.width, size.height);
      const area =
        this.closest<HTMLElement>("[data-test-card]")?.dataset.testCard;
      const card = cards.find((candidate) => candidate.id === area);
      if (!card) return rect(0, 0, 0, 0);
      const anchor = this.hasAttribute("data-anchor");
      return rect(
        viewport.x + (card.x + (anchor ? 20 : 0)) * viewport.zoom,
        viewport.y + (card.y + (anchor ? 80 : 0)) * viewport.zoom,
        (anchor ? 60 : 366) * viewport.zoom,
        (anchor ? 24 : card.height) * viewport.zoom,
      );
    },
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function renderFlight() {
  const journey: Journey = {
    phase: "travel",
    active: 0,
    delivered: 0,
    settled: false,
    transfers: [transfer],
    elapsed: motionValue(800),
    reduced: false,
    paused: false,
    runKey: `flight-${counter++}`,
    travels: [1050],
    received: () => false,
    reportRail: () => {},
  };
  await act(async () =>
    root.render(
      createElement(
        JourneyContext.Provider,
        { value: journey },
        createElement(
          "div",
          { "data-flow-surface": true },
          createElement(
            "div",
            { "data-execution-canvas": true },
            ...cards.map((card) =>
              createElement(
                "section",
                {
                  className: "panel",
                  "data-test-card": card.id,
                  key: card.id,
                },
                createElement("span", { "data-anchor": `${card.id}-a` }, "42"),
              ),
            ),
          ),
          createElement(MovingValue),
        ),
      ),
    ),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(20);
  });
}

describe("Follow keeps the moving value visible", () => {
  it("retains the real packet between distant cards instead of discarding its offscreen origin", async () => {
    // Previous framing moved to the destination as soon as travel started.
    viewport = canvasFrame(size, cards, "console");
    await renderFlight();
    expect(host.querySelector(".rail-packet")).toBeNull();

    const plan = followCanvasTarget("travel", "memory", "console");
    viewport = canvasFrame(
      size,
      cards.filter((card) => plan.ids.includes(card.id)),
      plan.area,
      plan.overview,
    );
    await renderFlight();
    expect(host.querySelector(".rail-packet")?.textContent).toContain("42");
    expect(
      host
        .querySelector(".mechanical-connection")
        ?.getAttribute("data-transfer-from"),
    ).toBe("memory-a");
    expect(
      host
        .querySelector(".mechanical-connection")
        ?.getAttribute("data-transfer-to"),
    ).toBe("console-a");
  });
});
