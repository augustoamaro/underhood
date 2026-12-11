// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { motionValue } from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JourneyContext, type Journey } from "../src/animation/useJourney";
import { MovingValue } from "../src/visualization/MovingValue";

// The value on its way is the strongest thing on screen and carries its
// step's name; with reduced motion it only lands (UH-55).
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("requestAnimationFrame", (run: () => void) =>
    setTimeout(run, 0),
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const journey = (reduced: boolean): Journey => ({
  phase: "travel",
  active: 0,
  delivered: 0,
  settled: false,
  transfers: [
    {
      from: "code-7",
      to: "heap-1-2",
      fromArea: "code",
      toArea: "heap",
      fromLabel: "Line 7",
      toLabel: "#1[2]",
      label: "2",
      value: 3,
      tone: "amber",
    },
  ],
  elapsed: motionValue(500),
  reduced,
  paused: false,
  runKey: "run",
  travels: [1000],
  received: () => false,
  reportRail: () => {},
});
const show = async (reduced: boolean) => {
  await act(async () =>
    root.render(
      createElement(
        "div",
        { "data-flow-surface": "" },
        createElement(
          "div",
          { className: "panel" },
          createElement("span", { "data-anchor": "code-7" }, "3"),
          createElement("span", { "data-anchor": "heap-1-2" }, "…"),
        ),
        createElement(
          JourneyContext.Provider,
          { value: journey(reduced) },
          createElement(MovingValue, {
            step: { name: "Write property", line: "same[2] = 3;" },
          }),
        ),
      ),
    ),
  );
  // The rail is measured on the next frame.
  await act(async () => new Promise((done) => setTimeout(done, 5)));
};

describe("the moving value", () => {
  it("carries the value and the step's name and line", async () => {
    await show(false);
    const packet = host.querySelector(".rail-packet")!;
    expect(packet.querySelector("code")!.textContent).toBe("3");
    expect(packet.querySelector(".packet-caption b")!.textContent).toBe(
      "Write property",
    );
    expect(packet.querySelector(".packet-caption span")!.textContent).toBe(
      "same[2] = 3;",
    );
  });
  it("does not travel with reduced motion", async () => {
    await show(true);
    expect(host.querySelector(".connection-layer")).not.toBeNull();
    expect(host.querySelector(".rail-packet")).toBeNull();
  });
});
