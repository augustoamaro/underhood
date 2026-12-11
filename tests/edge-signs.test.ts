import { describe, expect, it } from "vitest";
import { edgeSigns } from "../src/animation/edgeSigns";

// A card the view cuts off gets a sign on the edge it lies beyond (UH-51).
const view = { x: 0, y: 0, zoom: 1 };
const size = { width: 1000, height: 600 };
const card = (id: string, x: number, y: number) => ({
  id,
  x,
  y,
  width: 400,
  height: 300,
});

describe("signs on the canvas edge", () => {
  it("leaves alone a card in view, or one cut by a sliver", () => {
    expect(edgeSigns([card("memory", 100, 100)], view, size)).toEqual([]);
    expect(edgeSigns([card("heap", 640, 100)], view, size)).toEqual([]);
  });
  it("signs a card cut in half on the right, beside its middle", () => {
    expect(edgeSigns([card("evaluation", 800, 100)], view, size)).toEqual([
      { id: "evaluation", side: "right", at: 250 },
    ]);
  });
  it("signs cards out of sight on the edge they lie beyond", () => {
    const signs = edgeSigns(
      [card("console", 100, 900), card("code", -900, 100)],
      view,
      size,
    );
    expect(signs).toEqual([
      { id: "console", side: "bottom", at: 300 },
      { id: "code", side: "left", at: 250 },
    ]);
  });
  it("keeps two signs on one edge apart", () => {
    const [a, b] = edgeSigns(
      [card("evaluation", 900, 100), card("console", 900, 110)],
      view,
      size,
    );
    expect(b.at - a.at).toBeGreaterThanOrEqual(30);
  });
  it("follows the camera: pan and zoom move the cards", () => {
    expect(
      edgeSigns(
        [card("evaluation", 800, 100)],
        { x: -500, y: 0, zoom: 1 },
        size,
      ),
    ).toEqual([]);
    expect(
      edgeSigns([card("memory", 100, 100)], { x: 0, y: 0, zoom: 3 }, size),
    ).toHaveLength(1);
  });
});
