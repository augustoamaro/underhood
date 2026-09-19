export type CardArea =
  "input" | "code" | "memory" | "evaluation" | "stack" | "console";
export type LayoutKind = "grid" | "row";
export type Layout = {
  positions: Record<CardArea, { x: number; y: number }>;
  codeHeight: number;
};
/** Two rows suit most screens; a short, wide canvas reads better as one. */
export const layouts: Record<LayoutKind, Layout> = {
  grid: {
    positions: {
      input: { x: -385, y: 35 },
      code: { x: 30, y: 35 },
      memory: { x: 510, y: 35 },
      evaluation: { x: 955, y: 35 },
      stack: { x: 510, y: 495 },
      console: { x: 955, y: 495 },
    },
    codeHeight: 690,
  },
  row: {
    positions: {
      input: { x: -385, y: 35 },
      code: { x: 30, y: 35 },
      memory: { x: 510, y: 35 },
      evaluation: { x: 955, y: 35 },
      stack: { x: 1400, y: 35 },
      console: { x: 1400, y: 315 },
    },
    codeHeight: 510,
  },
};
export const CARD_WIDTH = 385;
export const CODE_WIDTH = 430;
export const INPUT_HEIGHT = 320;
const cardHeights: Record<Exclude<CardArea, "code">, number> = {
  input: INPUT_HEIGHT,
  memory: 335,
  evaluation: 400,
  stack: 230,
  console: 230,
};
/** The input card only exists for programs that call prompt(). */
export function layoutBounds(layout: Layout, hasInput = false) {
  const areas = (Object.keys(layout.positions) as CardArea[]).filter(
    (area) => hasInput || area !== "input",
  );
  const boxes = areas.map((area) => ({
    ...layout.positions[area],
    width: area === "code" ? CODE_WIDTH : CARD_WIDTH,
    height: area === "code" ? layout.codeHeight : cardHeights[area],
  }));
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  return {
    boxes,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - left,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - top,
  };
}
/** Pick the arrangement whose cards end up largest once fitted to the canvas. */
export function layoutFor(
  width: number,
  height: number,
  hasInput = false,
): LayoutKind {
  if (width <= 0 || height <= 0) return "grid";
  const fit = (kind: LayoutKind) => {
    const bounds = layoutBounds(layouts[kind], hasInput);
    return Math.min(width / bounds.width, height / bounds.height);
  };
  return fit("row") > fit("grid") ? "row" : "grid";
}

/** Room a card keeps above it: its Origin / Destination tag lives there. */
export const CARD_GAP = 44;
export type CardBox = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};
/**
 * Cards grow with their content. Working from the top, each card that would
 * sit on, or too close under, one already placed moves down just enough. The
 * result depends only on where cards belong and how tall they are now, so
 * everything returns by itself when a card shrinks.
 */
export function settle(boxes: CardBox[]): Record<string, number> {
  const placed: CardBox[] = [];
  for (const box of [...boxes].sort((a, b) => a.y - b.y)) {
    let y = box.y;
    for (let moved = true; moved;) {
      moved = false;
      for (const above of placed) {
        const sharesColumn =
          box.x < above.x + above.width && above.x < box.x + box.width;
        const floor = above.y + above.height + CARD_GAP;
        if (sharesColumn && y < floor && y + box.height > above.y) {
          y = floor;
          moved = true;
        }
      }
    }
    placed.push({ ...box, y });
  }
  return Object.fromEntries(placed.map((b) => [b.id, b.y]));
}
