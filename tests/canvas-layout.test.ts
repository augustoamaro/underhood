import { describe, expect, it } from "vitest";
import {
  layoutBounds,
  layoutFor,
  layouts,
} from "../src/animation/canvasLayout";

describe("canvas layout", () => {
  it("uses two rows on ordinary and portrait canvases", () => {
    expect(layoutFor(1366, 600)).toBe("grid");
    expect(layoutFor(390, 330)).toBe("grid");
  });
  it("uses a single row when that leaves the cards larger", () => {
    expect(layoutFor(2560, 600)).toBe("row");
    expect(layoutFor(1366, 480)).toBe("row");
  });
  it("falls back to two rows before the canvas has been measured", () => {
    expect(layoutFor(0, 0)).toBe("grid");
  });
  it("makes room for the input card only when the program prompts", () => {
    const without = layoutBounds(layouts.grid).width;
    const withInput = layoutBounds(layouts.grid, true).width;
    expect(withInput).toBeGreaterThan(without);
    expect(layoutBounds(layouts.grid).boxes).toHaveLength(5);
    expect(layoutBounds(layouts.grid, true).boxes).toHaveLength(6);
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
