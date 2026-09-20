import { describe, expect, it } from "vitest";
import {
  arranged,
  CARD_GAP,
  canvasFrame,
  canvasCardSize,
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

describe("readable canvas framing", () => {
  const cards = [
    { id: "code", x: 30, y: 35, width: 430, height: 690 },
    { id: "memory", x: 510, y: 35, width: 385, height: 335 },
    { id: "heap", x: 955, y: 35, width: 385, height: 400 },
    { id: "evaluation", x: 1400, y: 35, width: 385, height: 400 },
    { id: "console", x: 1400, y: 495, width: 385, height: 230 },
  ];

  it.each([
    { width: 768, height: 750 },
    { width: 1366, height: 480 },
  ])(
    "opens on readable code when the whole scene is too small at $width px",
    (size) => {
      const frame = canvasFrame(size, cards, "code");
      expect(frame.focused).toBe(true);
      expect(frame.zoom * 13).toBeGreaterThanOrEqual(12);
      expect(frame.x + 30 * frame.zoom).toBeGreaterThanOrEqual(12);
      expect(frame.y + 35 * frame.zoom).toBeLessThanOrEqual(78);
    },
  );

  it("preserves a legible overview on a large canvas", () => {
    const frame = canvasFrame({ width: 2560, height: 937 }, cards, "code");
    expect(frame.focused).toBe(false);
    expect(frame.zoom).toBe(1);
    expect(frame.x + 1785).toBeLessThan(2560);
    expect(frame.y + 725).toBeLessThan(937);
  });

  it("lets the explicit overview show every card even below the reading scale", () => {
    const frame = canvasFrame({ width: 768, height: 750 }, cards, "code", true);
    expect(frame.focused).toBe(false);
    expect(frame.zoom).toBeLessThan(12 / 13);
    for (const card of cards) {
      expect(frame.x + card.x * frame.zoom).toBeGreaterThanOrEqual(0);
      expect(frame.x + (card.x + card.width) * frame.zoom).toBeLessThanOrEqual(
        768,
      );
      expect(frame.y + card.y * frame.zoom).toBeGreaterThanOrEqual(0);
      expect(frame.y + (card.y + card.height) * frame.zoom).toBeLessThanOrEqual(
        750,
      );
    }
  });

  it("keeps a short phone's first code lines visible at native text size", () => {
    const size = { width: 320, height: 260 };
    const code = { ...cards[0], ...canvasCardSize(size, 430, 690) };
    const frame = canvasFrame(size, [code, ...cards.slice(1)], "code");
    expect(frame.zoom).toBe(1);
    expect(code.width).toBe(296);
    const top = frame.y + code.y;
    // Header and the first three lines fit above the bottom of the canvas.
    expect(top + 40 + 3 * 32).toBeLessThan(260);
    expect(top + code.height).toBeLessThanOrEqual(248);
  });

  it("uses the adapted code width before the first phone measurement arrives", () => {
    const frame = canvasFrame({ width: 390, height: 580 }, cards, "code");
    expect(frame.zoom).toBe(1);
    expect(frame.x + 30).toBe(12);
    expect(frame.x + 30 + 366).toBe(378);
    expect(frame.y + 35).toBe(78);
  });

  it("frames a distant active card without shrinking to include the origin", () => {
    const frame = canvasFrame({ width: 768, height: 450 }, cards, "console");
    expect(frame.zoom).toBe(1);
    expect(frame.x + 1400).toBeGreaterThanOrEqual(12);
    expect(frame.y + 495).toBeLessThanOrEqual(78);
    expect(frame.y + 725).toBeLessThan(450);
  });

  it("keeps a selected card at the top while its measured height catches up after resize", () => {
    for (const height of [86, 249]) {
      const memory = { id: "memory", x: 510, y: 35, width: 296, height };
      const frame = canvasFrame(
        { width: 320, height: 325 },
        [memory],
        "memory",
      );
      expect(frame.zoom).toBe(1);
      expect(frame.x + memory.x).toBe(12);
      expect(frame.y + memory.y).toBe(64);
      // The expanded card remains entirely above the canvas's bottom inset.
      expect(frame.y + memory.y + 249).toBeLessThanOrEqual(313);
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
