import { describe, expect, it } from "vitest";
import {
  journeyAt,
  journeyDuration,
  MAX_TRAVEL_MS,
  MIN_TRAVEL_MS,
  PICKUP_MS,
  RECEIVE_MS,
  RESOLVE_MS,
  TRAVEL_MS,
  travelMsFor,
  travelProgress,
} from "../src/animation/animationController";

describe("a value travels at a steady pace, however far it has to go", () => {
  it("takes longer over a longer rail, in proportion", () => {
    const near = travelMsFor(400),
      far = travelMsFor(800);
    expect(far).toBeCloseTo(near * 2, 5);
  });
  it("never rushes a short hop nor drags across a huge canvas", () => {
    expect(travelMsFor(10)).toBe(MIN_TRAVEL_MS);
    expect(travelMsFor(50_000)).toBe(MAX_TRAVEL_MS);
    expect(travelMsFor(NaN)).toBe(TRAVEL_MS);
  });
  it("keeps the eye able to follow: about a third of a screen per second", () => {
    const pxPerSecond = 1000 / (travelMsFor(1000) / 1000);
    expect(pxPerSecond).toBeGreaterThan(250);
    expect(pxPerSecond).toBeLessThan(450);
  });
  it("still accepts a plain count, with the usual time for each transfer", () => {
    expect(journeyDuration(2)).toBe(journeyDuration([TRAVEL_MS, TRAVEL_MS]));
    expect(journeyAt(PICKUP_MS + 1, 1)).toEqual(
      journeyAt(PICKUP_MS + 1, [TRAVEL_MS]),
    );
  });
  it("gives each transfer of a step its own length of time", () => {
    const travels = [1000, 3000];
    expect(journeyDuration(travels)).toBe(
      2 * (PICKUP_MS + RECEIVE_MS) + 4000 + RESOLVE_MS,
    );
    const first = PICKUP_MS + 1000 + RECEIVE_MS;
    expect(journeyAt(first - 1, travels)).toMatchObject({
      active: 0,
      phase: "receive",
    });
    expect(journeyAt(first + 1, travels)).toMatchObject({
      active: 1,
      phase: "source",
    });
    expect(journeyAt(first + PICKUP_MS + 1500, travels)).toMatchObject({
      active: 1,
      phase: "travel",
    });
    // Halfway through the second, longer trip.
    expect(travelProgress(first + PICKUP_MS + 1500, 1, travels)).toBeCloseTo(
      0.5,
      5,
    );
    expect(travelProgress(first + PICKUP_MS + 1500, 0, travels)).toBe(1);
    expect(journeyAt(journeyDuration(travels), travels)).toMatchObject({
      settled: true,
      delivered: 2,
    });
  });
});
