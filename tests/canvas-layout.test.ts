import { describe, expect, it } from "vitest";
import {
  arranged,
  CARD_GAP,
  layoutBounds,
  layoutFor,
  layouts,
  settle,
} from "../src/animation/canvasLayout";

describe("canvas layout", () => {
  it("uses two rows on ordinary and portrait canvases", () => {
    expect(layoutFor(1366, 600)).toBe("grid");
    expect(layoutFor(390, 330)).toBe("grid");
  });
  it("uses a single row when that leaves the cards larger", () => {
    expect(layoutFor(2560, 600)).toBe("row");
    expect(layoutFor(1900, 480)).toBe("row");
    // Not wide enough for one row of six cards: two rows end up larger.
    expect(layoutFor(1366, 480)).toBe("grid");
  });
  it("falls back to two rows before the canvas has been measured", () => {
    expect(layoutFor(0, 0)).toBe("grid");
  });
  it("makes room for the input card only when the program prompts", () => {
    // It sits under the steps card, so the scene grows taller, not wider.
    const without = layoutBounds(layouts.grid);
    const withInput = layoutBounds(layouts.grid, true);
    expect(withInput.height).toBeGreaterThan(without.height);
    expect(withInput.width).toBe(without.width);
    expect(without.boxes).toHaveLength(6);
    expect(withInput.boxes).toHaveLength(7);
  });
  it("puts the heap beside memory, moving the rest one column over", () => {
    for (const kind of ["grid", "row"] as const) {
      const plain = arranged(kind, false).positions;
      const withHeap = arranged(kind, true).positions;
      expect(withHeap.heap.x).toBe(plain.evaluation.x);
      expect(withHeap.heap.x).toBeGreaterThan(withHeap.memory.x);
      expect(withHeap.evaluation.x).toBeGreaterThan(withHeap.heap.x);
      expect(withHeap.memory).toEqual(plain.memory);
      const boxes = layoutBounds(arranged(kind, true), true, true).boxes;
      for (const a of boxes)
        for (const b of boxes)
          if (a !== b)
            expect(
              a.x + a.width <= b.x ||
                b.x + b.width <= a.x ||
                a.y + a.height <= b.y ||
                b.y + b.height <= a.y,
            ).toBe(true);
    }
  });
  it("never stacks cards on top of each other", () => {
    for (const layout of Object.values(layouts)) {
      const boxes = layoutBounds(layout, true).boxes.map((b) => ({
        x: b.x,
        y: b.y,
        w: b.width,
        h: b.height,
      }));
      for (const a of boxes)
        for (const b of boxes)
          if (a !== b)
            expect(
              a.x + a.w <= b.x ||
                b.x + b.w <= a.x ||
                a.y + a.h <= b.y ||
                b.y + b.h <= a.y,
            ).toBe(true);
    }
  });
});

describe("settling cards that grow", () => {
  const boxesOf = (
    kind: "grid" | "row",
    heights: Record<string, number> = {},
  ) =>
    layoutBounds(layouts[kind], true).boxes.map((b, i) => {
      const id = Object.keys(layouts[kind].positions)[i];
      return { id, ...b, height: heights[id] ?? b.height };
    });
  it("leaves both starting arrangements exactly where they are", () => {
    for (const kind of ["grid", "row"] as const) {
      const boxes = boxesOf(kind);
      expect(settle(boxes)).toEqual(
        Object.fromEntries(boxes.map((b) => [b.id, b.y])),
      );
    }
  });
  it("moves the card below out of the way when the one above grows", () => {
    const y = settle(boxesOf("grid", { evaluation: 520 }));
    expect(y.console).toBe(35 + 520 + CARD_GAP);
    // Other columns are not disturbed.
    expect(y.stack).toBe(495);
    expect(y.code).toBe(35);
  });
  it("pushes a whole column down in a chain", () => {
    const y = settle(boxesOf("row", { stack: 400 }));
    expect(y.console).toBe(35 + 400 + CARD_GAP);
  });
  it("lets everything return once the card shrinks again", () => {
    expect(settle(boxesOf("grid", { evaluation: 400 })).console).toBe(495);
  });
  it("never leaves two cards overlapping, whatever their sizes", () => {
    const boxes = boxesOf("grid", { memory: 700, evaluation: 650, code: 900 });
    const y = settle(boxes);
    const placed = boxes.map((b) => ({ ...b, y: y[b.id] }));
    for (const a of placed)
      for (const b of placed)
        if (a !== b)
          expect(
            a.x + a.width <= b.x ||
              b.x + b.width <= a.x ||
              a.y + a.height <= b.y ||
              b.y + b.height <= a.y,
          ).toBe(true);
  });
});
