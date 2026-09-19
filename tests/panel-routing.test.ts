import { describe, expect, it } from "vitest";
import {
  routeAroundPanels,
  segmentCrossesPanel,
  visiblePanelRect,
} from "../src/animation/panelRouting";
describe("connections outside card content", () => {
  it("ignores clipped card portions when connecting the separate editor", () => {
    const viewport = { x: 400, y: 100, width: 600, height: 600 };
    const pannedCard = { x: 200, y: 130, width: 300, height: 300 };
    const visible = visiblePanelRect(pannedCard, viewport)!;
    expect(visible).toEqual({ x: 400, y: 130, width: 100, height: 300 });
    expect(
      routeAroundPanels({ x: 350, y: 200 }, { x: 600, y: 200 }, [visible]),
    ).toBeDefined();
    expect(
      visiblePanelRect({ x: 50, y: 150, width: 250, height: 200 }, viewport),
    ).toBeUndefined();
  });
  it("keeps routes between canvas cards inside the viewport", () => {
    const bounds = { x: 0, y: 0, width: 350, height: 200 };
    const rail = routeAroundPanels(
      { x: 30, y: 90 },
      { x: 300, y: 90 },
      [{ x: 100, y: 0, width: 80, height: 130 }],
      bounds,
    )!;
    expect(rail).toBeDefined();
    for (const point of rail.points) {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(350);
      expect(point.y).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThanOrEqual(200);
    }
    expect(
      routeAroundPanels({ x: -10, y: 90 }, { x: 300, y: 90 }, [], bounds),
    ).toBeUndefined();
  });
  it("routes around a card placed between two ports", () => {
    const obstacle = { x: 140, y: 30, width: 100, height: 140 };
    const rail = routeAroundPanels({ x: 100, y: 100 }, { x: 300, y: 100 }, [
      obstacle,
    ])!;
    expect(rail).toBeDefined();
    expect(rail.points[0]).toEqual({ x: 100, y: 100 });
    expect(rail.points.at(-1)).toEqual({ x: 300, y: 100 });
    expect(
      rail.points
        .slice(1)
        .some((p, i) => segmentCrossesPanel(rail.points[i], p, obstacle)),
    ).toBe(false);
  });
  it("finds a path around multiple moved cards without diagonal segments", () => {
    const panels = [
      { x: 120, y: 20, width: 100, height: 210 },
      { x: 230, y: 140, width: 80, height: 150 },
    ];
    const rail = routeAroundPanels(
      { x: 90, y: 160 },
      { x: 350, y: 160 },
      panels,
    )!;
    for (let i = 1; i < rail.points.length; i++) {
      const a = rail.points[i - 1],
        b = rail.points[i];
      expect(a.x === b.x || a.y === b.y).toBe(true);
      for (const panel of panels)
        expect(segmentCrossesPanel(a, b, panel)).toBe(false);
    }
  });
  it("does not draw through overlapping cards when a port is obscured", () => {
    expect(
      routeAroundPanels({ x: 50, y: 50 }, { x: 200, y: 50 }, [
        { x: 0, y: 0, width: 100, height: 100 },
      ]),
    ).toBeUndefined();
  });
});
