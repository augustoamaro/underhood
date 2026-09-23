import { describe, expect, it } from "vitest";
import {
  referenceRoutes,
  type Box,
  type Reference,
} from "../src/animation/referenceGeometry";

// Value vs reference: `list` and `same` both hold #1, two rows apart.
const box: Box = { left: 1565, top: 261, right: 1920, bottom: 360 };
const chipAt = (y: number): Box => ({
  left: 1355,
  top: y - 14,
  right: 1415,
  bottom: y + 14,
});
const list: Reference = {
  to: "#1",
  chip: chipAt(290),
  inHeap: false,
  target: box,
};
const same: Reference = { ...list, chip: chipAt(332) };
const paths = (refs: Reference[]) =>
  referenceRoutes(refs).map((route) => route!.path);

const numbers = (path: string) => path.match(/-?[\d.]+/g)!.map(Number);
const end = (path: string) => numbers(path).slice(-2);
/** The curve's height at t, for paths of the form M x y C x y, x y, x y. */
const heightAt = (path: string, t: number) => {
  const [, y0, , y1, , y2, , y3] = numbers(path);
  const s = 1 - t;
  return s ** 3 * y0 + 3 * s ** 2 * t * y1 + 3 * s * t ** 2 * y2 + t ** 3 * y3;
};

describe("reference arrows", () => {
  it("brings a lone reference to the middle of the box's header", () => {
    const [path] = paths([list]);
    expect(end(path)).toEqual([1565, 279]);
  });

  it("gives two names for one box two heads instead of one", () => {
    const [a, b] = paths([list, same]);
    expect(end(a)).not.toEqual(end(b));
    for (const path of [a, b]) {
      const [x, y] = end(path);
      expect(x).toBe(1565);
      expect(y).toBeGreaterThan(box.top + 6);
      expect(y).toBeLessThan(box.bottom - 6);
    }
    // Far enough apart for two separate 7px heads.
    expect(Math.abs(end(a)[1] - end(b)[1])).toBeGreaterThanOrEqual(10);
  });

  it("keeps the arrows in the order they leave, so they never cross", () => {
    // The lower name listed first still arrives lower.
    const [lower, upper] = paths([same, list]);
    expect(end(upper)[1]).toBeLessThan(end(lower)[1]);
    for (let t = 0; t <= 1; t += 0.05)
      expect(heightAt(upper, t)).toBeLessThan(heightAt(lower, t));
  });

  it("spreads only the references that reach the same edge of the same box", () => {
    const other: Reference = {
      ...same,
      to: "#2",
      target: { ...box, top: 400, bottom: 499 },
    };
    const [a, b] = paths([list, other]);
    expect(end(a)).toEqual([1565, 279]);
    expect(end(b)).toEqual([1565, 418]);
  });

  it("fits many references within a short box", () => {
    const short = { ...box, bottom: box.top + 40 };
    const ends = paths(
      [0, 1, 2, 3].map((i) => ({
        ...list,
        chip: chipAt(290 + i * 40),
        target: short,
      })),
    ).map((p) => end(p)[1]);
    expect(new Set(ends).size).toBe(4);
    for (const y of ends) {
      expect(y).toBeGreaterThanOrEqual(short.top + 6);
      expect(y).toBeLessThanOrEqual(short.bottom - 6);
    }
  });
});

describe("where an arrow leaves a variable's row", () => {
  // The row: lock, name, dashes, the chip, then its kind ("array").
  const row: Box = { left: 1135, top: 269, right: 1462, bottom: 311 };

  it("leaves past the kind label, not through it", () => {
    const [path] = paths([{ ...list, row }]);
    expect(numbers(path).slice(0, 2)).toEqual([1462, 290]);
  });

  it("leaves from the row's other end when the box is to its left", () => {
    const [path] = paths([
      {
        ...list,
        row,
        target: { left: 300, top: 261, right: 655, bottom: 360 },
      },
    ]);
    expect(numbers(path).slice(0, 2)).toEqual([1135, 290]);
    expect(end(path)).toEqual([655, 279]);
  });
});

describe("references to boxes scrolled out of their card", () => {
  const above = { edge: "above" as const, y: 250, left: 1550, right: 1935 };
  const route = (ref: Reference) => referenceRoutes([ref])[0]!;

  it("runs up the strip beside the list and ends on its edge, pointing up", () => {
    const { path, offscreen } = route({ ...list, target: above });
    expect(offscreen).toBe("above");
    const [cx, cy, x, y] = numbers(path).slice(-4);
    // The strip left of the boxes, so no box still in view is crossed.
    expect([x, y]).toEqual([1557, 250]);
    expect(cx).toBe(x);
    expect(cy).toBeGreaterThan(y);
  });

  it("gathers every arrow to hidden boxes on one side into a single head", () => {
    const heads = referenceRoutes([
      { ...list, target: above },
      { ...same, to: "#2", target: above },
    ]).map((r) => end(r!.path).join());
    expect(new Set(heads).size).toBe(1);
  });

  it("climbs the lane right of the boxes from a cell of a heap box", () => {
    const cell: Reference = {
      to: "#1",
      chip: { left: 1600, top: 420, right: 1660, bottom: 448 },
      holder: { left: 1565, top: 380, right: 1920, bottom: 470 },
      inHeap: true,
      target: above,
    };
    const points = numbers(route(cell).path);
    // Drops out under its box instead of crossing back over the row.
    expect(points.slice(0, 2)).toEqual([1630, 448]);
    expect(end(route(cell).path)).toEqual([1932, 250]);
  });

  it("draws nothing from a name level with the edge its box went past", () => {
    expect(
      referenceRoutes([{ ...list, chip: chipAt(255), target: above }]),
    ).toEqual([null]);
  });
});

describe("references between boxes in the heap", () => {
  // From the nested-objects run: #1 { x }, #2 { first, second }, #3 an array.
  const one: Box = { left: 1565, top: 261, right: 1920, bottom: 331 };
  const two: Box = { left: 1565, top: 343, right: 1920, bottom: 448 };
  const three: Box = { left: 1565, top: 460, right: 1920, bottom: 559 };
  const entry = (y: number): Box => ({
    left: 1840,
    top: y - 14,
    right: 1899,
    bottom: y + 14,
  });
  const inHeap = (chip: Box, holder: Box, target: Box = one): Reference => ({
    to: "#1",
    chip,
    holder,
    inHeap: true,
    target,
  });
  const first = inHeap(entry(393), two);
  const second = inHeap(entry(429), two);
  /** A route's corners, read from its path (curve controls included). */
  const corners = (path: string) => {
    const n = numbers(path);
    return Array.from({ length: n.length / 2 }, (_, i) => ({
      x: n[2 * i],
      y: n[2 * i + 1],
    }));
  };
  const crosses = (a: string, b: string) => {
    const p = corners(a),
      q = corners(b);
    const side = (
      o: { x: number; y: number },
      s: { x: number; y: number },
      t: { x: number; y: number },
    ) => (s.x - o.x) * (t.y - o.y) - (s.y - o.y) * (t.x - o.x);
    for (let i = 0; i < p.length - 1; i++)
      for (let j = 0; j < q.length - 1; j++)
        if (
          side(p[i], p[i + 1], q[j]) * side(p[i], p[i + 1], q[j + 1]) < 0 &&
          side(q[j], q[j + 1], p[i]) * side(q[j], q[j + 1], p[i + 1]) < 0
        )
          return true;
    return false;
  };

  it("leaves an entry from its right and climbs beside the boxes into the target's right side", () => {
    const route = referenceRoutes([first])[0]!;
    const points = corners(route.path);
    expect(points[0]).toEqual({ x: 1899, y: 393 });
    // Never back over the chip or into the boxes on the way.
    for (const p of points.slice(1, -1)) expect(p.x).toBeGreaterThan(1899);
    const [x, y] = end(route.path);
    expect(x).toBe(1920);
    expect(y).toBeGreaterThan(one.top);
    expect(y).toBeLessThan(one.bottom);
    // It comes in from the right, so the head points into the box.
    expect(points.at(-2)!.x).toBeGreaterThan(1920);
  });

  it("nests two entries that point at one box, so they never cross", () => {
    const [a, b] = referenceRoutes([first, second]).map((r) => r!.path);
    expect(end(a)).not.toEqual(end(b));
    expect(crosses(a, b)).toBe(false);
  });

  it("drops an array cell below its box before turning, clear of the cells beside it", () => {
    const cell = (left: number): Box => ({
      left,
      top: 519,
      right: left + 59,
      bottom: 547,
    });
    const [a, b] = referenceRoutes([
      inHeap(cell(1575), three),
      inHeap(cell(1640), three),
    ]).map((r) => r!.path);
    const points = corners(a);
    expect(points[0]).toEqual({ x: 1604.5, y: 547 });
    // Straight down, out of the box, before anything runs sideways.
    const turn = points.findIndex((p) => p.x !== points[0].x);
    expect(points[turn - 1].y).toBeGreaterThan(three.bottom);
    expect(points[turn].y).toBeGreaterThan(three.bottom);
    expect(crosses(a, b)).toBe(false);
  });

  it("runs its lanes past the list's scrollbar", () => {
    const route = referenceRoutes([{ ...first, listRight: 1934 }])[0]!;
    const lane = corners(route.path).find((p) => p.y < 393 && p.y > 300)!;
    expect(lane.x).toBeGreaterThan(1934);
  });

  it("loops a box's reference to itself around its right side", () => {
    const self = inHeap(entry(520), three, three);
    const route = referenceRoutes([{ ...self, to: "#3" }])[0]!;
    const [x, y] = end(route.path);
    expect(x).toBe(1920);
    expect(y).toBeLessThan(520);
    for (const p of corners(route.path).slice(1, -1))
      expect(p.x).toBeGreaterThan(1899);
  });
});
