import { describe, expect, it } from "vitest";
import { scrollsItself } from "../src/visualization/wheel";

// The Trace table on "Value vs reference": wider than its card, but with
// every row in view.
const table = {
  overflowX: "auto",
  overflowY: "auto",
  scrollWidth: 437,
  clientWidth: 383,
  scrollHeight: 300,
  clientHeight: 351,
};

describe("a wheel over a card's content", () => {
  it("scrolls a table sideways when it only overflows sideways", () => {
    expect(
      scrollsItself({ deltaX: 120, deltaY: 0, shiftKey: false }, table),
    ).toBe(true);
    // Shift turns an up-and-down wheel sideways, as browsers do.
    expect(
      scrollsItself({ deltaX: 0, deltaY: 100, shiftKey: true }, table),
    ).toBe(true);
  });

  it("leaves an up-and-down wheel to the canvas when nothing more is below", () => {
    expect(
      scrollsItself({ deltaX: 0, deltaY: 100, shiftKey: false }, table),
    ).toBe(false);
  });

  it("keeps scrolling content that overflows up and down, whichever way the wheel turns", () => {
    const list = { ...table, scrollWidth: 383, scrollHeight: 900 };
    expect(
      scrollsItself({ deltaX: 0, deltaY: 100, shiftKey: false }, list),
    ).toBe(true);
    expect(
      scrollsItself({ deltaX: 120, deltaY: 0, shiftKey: false }, list),
    ).toBe(true);
  });

  it("zooms over content that does not scroll", () => {
    const still = { ...table, overflowX: "visible", overflowY: "visible" };
    expect(
      scrollsItself({ deltaX: 120, deltaY: 0, shiftKey: false }, still),
    ).toBe(false);
  });
});
