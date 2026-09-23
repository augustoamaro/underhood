// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReferenceArrows } from "../src/visualization/ReferenceArrows";

// jsdom has no layout engine: every element measured here carries its box
// as data-rect="left,top,width,height" in canvas pixels.
function rect(left: number, top: number, width: number, height: number) {
  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect;
}

let root: Root;
let host: HTMLDivElement;
let surface: HTMLDivElement;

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
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const box = (this as HTMLElement).dataset?.rect;
      if (!box) return rect(0, 0, 0, 0);
      const [left, top, width, height] = box.split(",").map(Number);
      return rect(left, top, width, height);
    },
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  surface.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Memory on the left, the heap on the right, as on a desktop canvas. */
async function renderScene(markup: string) {
  surface = document.createElement("div");
  surface.setAttribute("data-flow-surface", "");
  surface.dataset.rect = "0,0,1200,800";
  surface.innerHTML = `
    <div data-execution-canvas data-rect="0,0,1200,800">${markup}</div>
    <div id="arrows"></div>`;
  document.body.append(surface);
  host = surface.querySelector("#arrows")!;
  root = createRoot(host);
  await act(async () =>
    root.render(createElement(ReferenceArrows, { revision: "r" })),
  );
  await settle();
}
async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(40);
  });
}
const paths = () =>
  [...surface.querySelectorAll(".reference-arrows > path")].map((p) =>
    p.getAttribute("d")!,
  );
const heap = (boxes: string) => `
  <section class="panel heap-panel" data-rect="700,100,385,500">
    <div class="heap-body" style="overflow: auto" data-rect="700,150,385,440">
      ${boxes}
    </div>
  </section>`;
const memoryRow = (chip: string, top = 200) => `
  <section class="panel" data-rect="200,100,385,500">
    <div class="variable-row" data-rect="215,${top - 21},355,42">
      <code class="variable-name">list</code>
      ${chip.replace("{top}", String(top - 14))}
      <span class="variable-type" data-rect="515,${top - 7},55,14">array</span>
    </div>
  </section>`;

describe("reference arrows in the canvas", () => {
  it("waits for a reference to arrive before drawing its arrow", async () => {
    await renderScene(
      memoryRow(
        `<div class="value-chip value-awaiting" data-ref-to="#1" data-rect="450,{top},60,28">···</div>`,
      ) +
        heap(
          `<div class="heap-object" data-heap-box="#1" data-rect="715,165,355,100"></div>`,
        ),
    );
    // The name is declared, but the value is still on its way.
    expect(paths()).toEqual([]);

    const chip = surface.querySelector(".value-chip")!;
    chip.classList.remove("value-awaiting");
    await settle();
    expect(paths()).toHaveLength(1);
  });

  it("waits for a new box to appear before pointing at it", async () => {
    await renderScene(
      memoryRow(
        `<div class="value-chip" data-ref-to="#1" data-rect="450,{top},60,28">→ #1</div>`,
      ) +
        heap(
          `<div class="heap-object value-awaiting" data-heap-box="#1" data-rect="715,165,355,100"></div>`,
        ),
    );
    expect(paths()).toEqual([]);
  });

  it("points at the edge of the list when the box has scrolled out of its card", async () => {
    // The heap list shows 150..590; box #1 sits above it, scrolled away.
    await renderScene(
      memoryRow(
        `<div class="value-chip" data-ref-to="#1" data-rect="450,{top},60,28">→ #1</div>`,
      ) +
        heap(
          `<div class="heap-object" data-heap-box="#1" data-rect="715,40,355,100"></div>`,
        ),
    );
    expect(paths()).toHaveLength(1);
    const arrow = surface.querySelector(".reference-arrows > path")!;
    expect(arrow.getAttribute("data-offscreen")).toBe("above");
    // The head sits on the list's top edge, pointing up, inside the card.
    const numbers = paths()[0]
      .match(/-?[\d.]+/g)!
      .map(Number);
    const [cx, cy, x, y] = numbers.slice(-4);
    expect(y).toBe(150);
    expect(x).toBeGreaterThan(700);
    expect(x).toBeLessThan(1085);
    expect(cx).toBe(x);
    expect(cy).toBeGreaterThan(y);
  });

  it("draws nothing from a name that has scrolled out of its own card", async () => {
    await renderScene(
      `<section class="panel" data-rect="200,100,385,200">
        <div class="variables" style="overflow: auto" data-rect="200,140,385,160">
          <div class="variable-row" data-rect="215,379,355,42">
            <div class="value-chip" data-ref-to="#1" data-rect="450,386,60,28">→ #1</div>
          </div>
        </div>
      </section>` +
        heap(
          `<div class="heap-object" data-heap-box="#1" data-rect="715,165,355,100"></div>`,
        ),
    );
    expect(paths()).toEqual([]);
  });

  it("aims at the part of a box that still shows when its header has scrolled away", async () => {
    await renderScene(
      memoryRow(
        `<div class="value-chip" data-ref-to="#1" data-rect="450,{top},60,28">→ #1</div>`,
      ) +
        heap(
          `<div class="heap-object" data-heap-box="#1" data-rect="715,110,355,100"></div>`,
        ),
    );
    const [x, y] = paths()[0]
      .match(/-?[\d.]+/g)!
      .map(Number)
      .slice(-2);
    expect(x).toBe(715);
    expect(y).toBeGreaterThanOrEqual(150);
    expect(y).toBeLessThanOrEqual(210);
  });

  it("lets go of the highlight when the pointer leaves the canvas", async () => {
    await renderScene(
      memoryRow(
        `<div class="value-chip" data-ref-to="#1" data-rect="450,{top},60,28">→ #1</div>`,
      ) +
        heap(
          `<div class="heap-object" data-heap-box="#1" data-rect="715,165,355,100"></div>`,
        ),
    );
    const hot = () =>
      surface
        .querySelector(".reference-arrows > path")!
        .getAttribute("data-hot");
    // Nothing touched yet: no arrow stands out.
    expect(hot()).toBe("false");
    await act(async () => {
      surface
        .querySelector("[data-heap-box]")!
        .dispatchEvent(new Event("pointerover", { bubbles: true }));
    });
    expect(hot()).toBe("true");
    await act(async () => {
      surface.dispatchEvent(new Event("pointerleave"));
    });
    expect(hot()).toBe("false");
  });

  it("draws the arrow of a name that slides in after the arrows were drawn", async () => {
    await renderScene(
      memoryRow(
        `<div class="value-chip" data-ref-to="#1" data-rect="450,{top},60,28">→ #1</div>`,
      ) +
        heap(
          `<div class="heap-object" data-heap-box="#1" data-rect="715,165,355,100"></div>`,
        ),
    );
    expect(paths()).toHaveLength(1);
    // A new row enters already holding its value, squeezed while it grows.
    const row = document.createElement("div");
    row.className = "variable-row";
    row.innerHTML = `<div class="value-chip" data-ref-to="#1" data-rect="450,242,60,0">→ #1</div>`;
    surface.querySelector(".variable-row")!.after(row);
    await settle();
    // It settles into place without any class or card size changing.
    row.firstElementChild!.setAttribute("data-rect", "450,242,60,28");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(paths()).toHaveLength(2);
  });

  it("starts a variable's arrow where its row ends, past the kind label", async () => {
    await renderScene(
      memoryRow(
        `<div class="value-chip" data-ref-to="#1" data-rect="450,{top},60,28">→ #1</div>`,
      ) +
        heap(
          `<div class="heap-object" data-heap-box="#1" data-rect="715,165,355,100"></div>`,
        ),
    );
    expect(
      paths()[0]
        .match(/-?[\d.]+/g)!
        .map(Number)
        .slice(0, 2),
    ).toEqual([570, 200]);
  });
});
