import { describe, expect, it } from "vitest";
import {
  arranged,
  CARD_GAP,
  canvasFrame,
  canvasCardSize,
  engagedOutOfView,
  followCanvasTarget,
  followCameraDuration,
  layoutBounds,
  layoutFor,
  layouts,
  settle,
  STEPS_HEIGHT,
  TABLE_HEIGHT,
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

describe("the column left of the code", () => {
  it.each(["grid", "row"] as const)(
    "stacks the trace table, the steps and the program's input in %s",
    (kind) => {
      const { positions } = arranged(kind, false, true, false, false, true);
      // The table the learner turned on takes the top, level with the code.
      expect(positions.table).toEqual(layouts[kind].positions.steps);
      expect(positions.steps.x).toBe(positions.table.x);
      expect(positions.input.x).toBe(positions.table.x);
      expect(positions.steps.y).toBe(
        positions.table.y + TABLE_HEIGHT + CARD_GAP,
      );
      expect(positions.input.y).toBe(
        positions.steps.y + STEPS_HEIGHT + CARD_GAP,
      );
      const boxes = layoutBounds(
        arranged(kind, true, true, false, false, true),
        true,
        true,
        true,
        false,
        true,
      ).boxes;
      for (const a of boxes)
        for (const b of boxes)
          if (a !== b)
            expect(
              a.x + a.width <= b.x ||
                b.x + b.width <= a.x ||
                a.y + a.height <= b.y ||
                b.y + b.height <= a.y,
            ).toBe(true);
    },
  );

  it("keeps the trace table at the top when the steps card is off", () => {
    const { positions } = arranged("grid", false, false, false, false, true);
    expect(positions.table).toEqual(layouts.grid.positions.steps);
    expect(positions.input.y).toBe(positions.table.y + TABLE_HEIGHT + CARD_GAP);
  });

  it("leaves every arrangement as it was while the trace table is off", () => {
    for (const kind of ["grid", "row"] as const) {
      expect(arranged(kind, false, true).positions.input).toEqual(
        layouts[kind].positions.input,
      );
      expect(arranged(kind, false, false).positions.input).toEqual(
        layouts[kind].positions.steps,
      );
    }
  });

  it("counts the trace table in the scene only while it is on", () => {
    const off = layoutBounds(arranged("grid", false, true), true);
    const on = layoutBounds(
      arranged("grid", false, true, false, false, true),
      true,
      false,
      true,
      false,
      true,
    );
    expect(on.boxes).toHaveLength(off.boxes.length + 1);
    expect(on.height).toBeGreaterThan(off.height);
    expect(on.width).toBe(off.width);
  });
});

describe("following values between distant cards", () => {
  const distant = [
    { id: "memory", x: 510, y: 35, width: 385, height: 335 },
    { id: "console", x: 3400, y: 1295, width: 385, height: 230 },
    { id: "heap", x: 12000, y: 35, width: 385, height: 400 },
  ];
  const frameAt = (
    phase: "source" | "travel" | "receive" | "resolve" | "settled",
    size: { width: number; height: number },
  ) => {
    const plan = followCanvasTarget(phase, "memory", "console");
    return canvasFrame(
      size,
      distant.filter((card) => plan.ids.includes(card.id)),
      plan.area,
      plan.overview,
    );
  };

  it.each([
    { width: 390, height: 580 },
    { width: 1440, height: 620 },
  ])(
    "keeps both ends visible throughout travel at $width px, even after dragging the destination far away",
    (size) => {
      const pickup = frameAt("source", size);
      const flight = frameAt("travel", size);
      expect(flight).toEqual(pickup);
      // Actual screen bounds matter: a missing endpoint removes MovingValue's
      // entire rail, even when the camera eventually reaches the right card.
      for (const card of distant.slice(0, 2)) {
        const visible = canvasCardSize(size, card.width, card.height);
        expect(flight.x + card.x * flight.zoom).toBeGreaterThanOrEqual(0);
        expect(
          flight.x + (card.x + visible.width) * flight.zoom,
        ).toBeLessThanOrEqual(size.width);
        expect(flight.y + card.y * flight.zoom).toBeGreaterThanOrEqual(0);
        expect(
          flight.y + (card.y + visible.height) * flight.zoom,
        ).toBeLessThanOrEqual(size.height);
      }
      expect(flight.zoom).toBeGreaterThan(0.1);
    },
  );

  it.each(["receive", "resolve", "settled"] as const)(
    "restores readable destination text during %s",
    (phase) => {
      const frame = frameAt(phase, { width: 390, height: 580 });
      expect(frame.zoom).toBe(1);
      expect(frame.x + 3400).toBe(12);
      // Whole, between the top inset and the bottom one.
      expect(frame.y + 1295).toBeGreaterThanOrEqual(78);
      expect(frame.y + 1295 + 230).toBeLessThanOrEqual(568);
    },
  );
});

describe("following values to cards at the edge of the scene", () => {
  // Value vs reference on a wide desktop: the heap sits beside memory, so
  // the expression lab and the console form the last column.
  const scene = [
    { id: "code", x: 30, y: 35, width: 430, height: 580 },
    { id: "memory", x: 510, y: 35, width: 385, height: 335 },
    { id: "heap", x: 955, y: 35, width: 385, height: 400 },
    { id: "evaluation", x: 1400, y: 35, width: 385, height: 400 },
    { id: "stack", x: 510, y: 495, width: 385, height: 230 },
    { id: "console", x: 1400, y: 495, width: 385, height: 230 },
  ];
  const frameAt = (
    phase: "travel" | "receive",
    from: string,
    to: string,
    size: { width: number; height: number },
    cards = scene,
  ) => {
    const plan = followCanvasTarget(
      phase,
      from as "memory",
      to as "evaluation",
    );
    return canvasFrame(
      size,
      cards.filter((card) => plan.ids.includes(card.id)),
      plan.area,
      plan.overview,
      cards,
    );
  };
  const onScreen = (
    frame: ReturnType<typeof canvasFrame>,
    size: { width: number; height: number },
    id: string,
    cards = scene,
  ) => {
    const card = cards.find((c) => c.id === id)!;
    return (
      frame.x + card.x * frame.zoom >= 0 &&
      frame.x + (card.x + card.width) * frame.zoom <= size.width
    );
  };
  const whole = (
    frame: ReturnType<typeof canvasFrame>,
    size: { width: number; height: number },
    id: string,
    cards = scene,
  ) => {
    const card = cards.find((c) => c.id === id)!;
    return (
      onScreen(frame, size, id, cards) &&
      frame.y + card.y * frame.zoom >= 0 &&
      frame.y + (card.y + card.height) * frame.zoom <= size.height
    );
  };

  it("keeps the origin beside the destination on arrival when both read at full size", () => {
    const size = { width: 2560, height: 709 };
    const flight = frameAt("travel", "memory", "evaluation", size);
    const arrival = frameAt("receive", "memory", "evaluation", size);
    // Nothing to zoom into: the camera stays where the flight ended.
    expect(arrival).toEqual(flight);
    expect(arrival.zoom).toBe(1);
    expect(onScreen(arrival, size, "memory")).toBe(true);
    expect(onScreen(arrival, size, "evaluation")).toBe(true);
  });

  it("keeps a tall origin in view beside the destination when only its height stops the pair from fitting", () => {
    const size = { width: 2560, height: 709 };
    const tall = scene.map((card) =>
      card.id === "code" ? { ...card, height: 690 } : card,
    );
    const arrival = frameAt("receive", "code", "evaluation", size, tall);
    expect(arrival.zoom).toBe(1);
    expect(arrival.y + 35).toBe(78);
    expect(onScreen(arrival, size, "code", tall)).toBe(true);
    expect(onScreen(arrival, size, "evaluation", tall)).toBe(true);
  });

  it.each([
    { width: 1440, height: 620 },
    { width: 768, height: 450 },
  ])(
    "brings the neighbours of a last-column destination instead of empty canvas at $width px",
    (size) => {
      const arrival = frameAt("receive", "code", "evaluation", size);
      expect(arrival.zoom).toBe(1);
      expect(onScreen(arrival, size, "evaluation")).toBe(true);
      // The scene's right edge meets the canvas's right inset.
      expect(arrival.x + 1785).toBe(size.width - 24);
    },
  );

  it("stops at the scene's edges around a readable pair instead of centring it in empty canvas", () => {
    const size = { width: 2560, height: 709 };
    const flight = frameAt("travel", "memory", "evaluation", size);
    expect(flight.zoom).toBe(1);
    // The pair's top meets the top inset, so the row below shows as well.
    expect(flight.y + 35).toBe(78);
    expect(whole(flight, size, "memory")).toBe(true);
    expect(whole(flight, size, "evaluation")).toBe(true);
  });

  it("shows the row above a bottom-row destination instead of empty canvas below it", () => {
    const size = { width: 2560, height: 709 };
    // Memory and the console are too far apart to read together.
    const arrival = frameAt("receive", "memory", "console", size);
    expect(arrival.zoom).toBe(1);
    expect(whole(arrival, size, "console")).toBe(true);
    // The scene's bottom meets the canvas's bottom inset...
    expect(arrival.y + 725).toBe(709 - 12);
    // ...so most of memory, where the value came from, stays in view.
    expect(arrival.y + 370).toBeGreaterThan(78 + 335 / 2);
    // Choosing the console from the card menu frames it the same way.
    const chosen = canvasFrame(
      size,
      scene.filter((card) => card.id === "console"),
      "console",
      false,
      scene,
    );
    expect(chosen.y).toBe(arrival.y);
  });

  it("keeps the top of a card taller than the view", () => {
    const size = { width: 1440, height: 400 };
    const frame = canvasFrame(size, [scene[0]], "code", false, scene);
    expect(frame.zoom).toBe(1);
    expect(frame.y + 35).toBe(78);
  });
});

describe("changing controls while the Follow camera moves", () => {
  const running = {
    runKey: "step-3",
    active: 0,
    follow: true,
    paused: false,
    reduced: false,
    speed: 0.25,
  };

  it("reaches the overview immediately when speed changes mid-pickup", () => {
    expect(followCameraDuration({ ...running, speed: 3 }, running)).toBe(0);
  });

  it("holds on Pause and resumes immediately without restarting a full pickup", () => {
    const paused = { ...running, paused: true };
    expect(followCameraDuration(paused, running)).toBeNull();
    expect(followCameraDuration(running, paused)).toBe(0);
  });

  it("leaves manual navigation alone while Follow is off and snaps when reenabled", () => {
    const disabled = { ...running, follow: false };
    expect(followCameraDuration(disabled, running)).toBeNull();
    expect(followCameraDuration(running, disabled)).toBe(0);
  });

  it("applies a changed motion preference immediately to the current transfer", () => {
    const reduced = { ...running, reduced: true };
    expect(followCameraDuration(reduced, running)).toBe(0);
    expect(followCameraDuration(running, reduced)).toBe(0);
  });

  it("allows a fresh transfer to ease in before pickup or receipt finishes", () => {
    const next = { ...running, active: 1, speed: 3 };
    const duration = followCameraDuration(next, running)!;
    expect(duration).toBeGreaterThan(0);
    expect(duration).toBeLessThan(350 / 3);
  });
});

describe("keeping the engaged cards in view while Follow is off", () => {
  const view = { x: 0, y: 0, width: 1400, height: 670 };
  const card = (x: number, y: number, width = 385, height = 400) => ({
    x,
    y,
    width,
    height,
  });
  it("leaves the camera alone while both cards show", () => {
    expect(engagedOutOfView(view, [card(20, 80), card(900, 80)])).toBe(false);
  });
  it("moves when a card is entirely off screen", () => {
    expect(engagedOutOfView(view, [card(20, 80), card(1500, 80)])).toBe(true);
  });
  it("moves when a card is cut by the side of the view", () => {
    expect(engagedOutOfView(view, [card(1200, 80)])).toBe(true);
  });
  it("moves when only a card's title shows at the bottom", () => {
    expect(engagedOutOfView(view, [card(20, 620)])).toBe(true);
  });
  it("accepts a bottom card whose upper part shows", () => {
    expect(engagedOutOfView(view, [card(20, 400)])).toBe(false);
  });
  it("accepts a card taller than the view while it fills the view", () => {
    expect(engagedOutOfView(view, [card(20, -200, 385, 1400)])).toBe(false);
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
    // Whole, with the cards above it rather than empty canvas below.
    expect(frame.y + 495).toBeGreaterThanOrEqual(78);
    expect(frame.y + 725).toBe(450 - 12);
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
