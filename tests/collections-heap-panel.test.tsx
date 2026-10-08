// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { motionValue } from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JourneyContext, type Journey } from "../src/animation/useJourney";
import type { HeapObject } from "../src/trace/events";
import { HeapPanel } from "../src/visualization/HeapPanel";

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
// A step that has settled: every value has arrived and is shown.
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
const show = (heap: HeapObject[]) =>
  act(async () =>
    root.render(
      createElement(
        JourneyContext.Provider,
        { value: settled },
        createElement(HeapPanel, { heap }),
      ),
    ),
  );
const heap: HeapObject[] = [
  {
    id: "#1",
    type: "map",
    className: "Map",
    entries: [
      { key: '"ana"', value: 31, entryKey: "ana" },
      { key: "#2", value: { kind: "ref", id: "#3" }, entryKey: { kind: "ref", id: "#2" } },
    ],
  },
  { id: "#2", type: "object", entries: [] },
  { id: "#3", type: "object", entries: [] },
  { id: "#4", type: "set", className: "Set", entries: [{ key: "7", value: 7 }] },
];

describe("maps and sets in the Heap card", () => {
  it("draws a map as key ⇒ value rows, with its size", async () => {
    await show(heap);
    const box = host.querySelector('[data-heap-box="#1"]')!;
    expect(box.querySelector(".heap-object-title")!.textContent).toMatch(/Map.*size 2/);
    expect(box.querySelector('[data-anchor="heap-#1:size"]')).not.toBeNull();
    const rows = box.querySelectorAll(".heap-map-row");
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('[data-anchor=\'heap-#1:"ana":key\']')!.textContent).toBe('"ana"');
    expect(rows[0].querySelector('[data-anchor=\'heap-#1:"ana"\']')!.textContent).toBe("31");
    expect(rows[1].querySelector('[data-anchor="heap-#1:#2:key"]')!.getAttribute("data-ref-to")).toBe("#2");
    expect(rows[1].querySelector('[data-anchor="heap-#1:#2"]')!.getAttribute("data-ref-to")).toBe("#3");
  });
  it("draws a set as values with no index", async () => {
    await show(heap);
    const box = host.querySelector('[data-heap-box="#4"]')!;
    expect(box.querySelector(".heap-object-title")!.textContent).toMatch(/Set.*size 1/);
    expect(box.querySelector(".heap-key")).toBeNull();
    expect(box.querySelector('[data-anchor="heap-#4:7"]')!.textContent).toBe("7");
  });
});
