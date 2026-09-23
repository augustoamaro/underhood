import { describe, expect, it } from "vitest";
import {
  referencePaths,
  type ReferenceEnds,
} from "../src/animation/referenceGeometry";

// Value vs reference: `list` and `same` both hold #1, two rows apart.
const box = { to: "#1", x2: 1565, top: 261, height: 99 };
const list: ReferenceEnds = {
  ...box,
  x1: 1415,
  y1: 290,
  leftward: false,
  sameCard: false,
};
const same: ReferenceEnds = { ...list, y1: 332 };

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
    const [path] = referencePaths([list]);
    expect(end(path)).toEqual([1565, 279]);
  });

  it("gives two names for one box two heads instead of one", () => {
    const [a, b] = referencePaths([list, same]);
    expect(end(a)).not.toEqual(end(b));
    for (const path of [a, b]) {
      const [x, y] = end(path);
      expect(x).toBe(1565);
      expect(y).toBeGreaterThan(box.top + 6);
      expect(y).toBeLessThan(box.top + box.height - 6);
    }
    // Far enough apart for two separate 7px heads.
    expect(Math.abs(end(a)[1] - end(b)[1])).toBeGreaterThanOrEqual(10);
  });

  it("keeps the arrows in the order they leave, so they never cross", () => {
    // The lower name listed first still arrives lower.
    const [lower, upper] = referencePaths([same, list]);
    expect(end(upper)[1]).toBeLessThan(end(lower)[1]);
    for (let t = 0; t <= 1; t += 0.05)
      expect(heightAt(upper, t)).toBeLessThan(heightAt(lower, t));
  });

  it("spreads only the references that reach the same edge of the same box", () => {
    const other = { ...same, to: "#2", top: 400 };
    const [a, b] = referencePaths([list, other]);
    expect(end(a)).toEqual([1565, 279]);
    expect(end(b)).toEqual([1565, 418]);
  });

  it("fits many references within a short box", () => {
    const short = { ...box, height: 40 };
    const paths = referencePaths(
      [0, 1, 2, 3].map((i) => ({ ...list, ...short, y1: 290 + i * 40 })),
    );
    const ends = paths.map((p) => end(p)[1]);
    expect(new Set(ends).size).toBe(4);
    for (const y of ends) {
      expect(y).toBeGreaterThanOrEqual(short.top + 6);
      expect(y).toBeLessThanOrEqual(short.top + short.height - 6);
    }
  });
});
