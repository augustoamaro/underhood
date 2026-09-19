import { describe, expect, it } from "vitest";
import { railFromPoints, withStubs } from "../src/animation/railGeometry";
import { routeAroundPanels } from "../src/animation/panelRouting";

const bends = (points: { x: number; y: number }[]) =>
  points.slice(1, -1).filter((p, i) => {
    const a = points[i],
      b = points[i + 2];
    return !(a.x === p.x && p.x === b.x) && !(a.y === p.y && p.y === b.y);
  }).length;

describe("rail shape", () => {
  it("rounds every corner instead of turning on a point", () => {
    const rail = railFromPoints([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 80 },
    ]);
    expect(rail.path).toBe("M 0 0 L 90 0 Q 100 0 100 10 L 100 80");
  });
  it("shrinks the radius when a segment is too short for it", () => {
    const rail = railFromPoints([
      { x: 0, y: 0 },
      { x: 8, y: 0 },
      { x: 8, y: 50 },
    ]);
    expect(rail.path).toBe("M 0 0 L 4 0 Q 8 0 8 4 L 8 50");
  });
  it("keeps a straight rail straight, and its length unchanged", () => {
    const rail = railFromPoints([
      { x: 0, y: 5 },
      { x: 60, y: 5 },
    ]);
    expect(rail.path).toBe("M 0 5 L 60 5");
    expect(rail.length).toBe(60);
  });
});

describe("rail routing", () => {
  it("prefers one clean turn over a staircase of the same length", () => {
    // The panel is out of the way, but its edges add lines a staircase could use.
    const rail = routeAroundPanels({ x: 0, y: 0 }, { x: 400, y: 300 }, [
      { x: 100, y: 420, width: 120, height: 80 },
    ])!;
    expect(bends(rail.points)).toBe(1);
  });
  it("goes around a card in the way with as few turns as possible", () => {
    const rail = routeAroundPanels({ x: 0, y: 100 }, { x: 500, y: 100 }, [
      { x: 200, y: 40, width: 100, height: 120 },
    ])!;
    expect(bends(rail.points)).toBe(2);
  });
  it("leaves and arrives square to the card before it may turn", () => {
    const rail = withStubs(
      { x: 106, y: 50 },
      { x: 124, y: 50 },
      railFromPoints([
        { x: 124, y: 50 },
        { x: 124, y: 200 },
        { x: 376, y: 200 },
      ]),
      { x: 376, y: 200 },
      { x: 394, y: 200 },
    );
    expect(rail.points[0]).toEqual({ x: 106, y: 50 });
    expect(rail.points[1]).toEqual({ x: 124, y: 50 });
    expect(rail.points.at(-1)).toEqual({ x: 394, y: 200 });
    // The arrival stub continues the last segment, so no extra corner appears.
    expect(bends(rail.points)).toBe(2);
  });
  it("keeps a comfortable distance from the cards it passes", () => {
    const panel = { x: 200, y: 40, width: 100, height: 120 };
    const rail = routeAroundPanels({ x: 0, y: 100 }, { x: 500, y: 100 }, [
      panel,
    ])!;
    const detourY = rail.points.map((p) => p.y).find((y) => y !== 100)!;
    const clearance = Math.min(
      Math.abs(detourY - panel.y),
      Math.abs(detourY - (panel.y + panel.height)),
    );
    expect(clearance).toBeGreaterThanOrEqual(10);
  });
});
