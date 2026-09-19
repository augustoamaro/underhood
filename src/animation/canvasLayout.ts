export type CardArea =
  | "steps"
  | "input"
  | "code"
  | "memory"
  | "evaluation"
  | "stack"
  | "console"
  | "heap"
  | "loop"
  | "components"
  | "browser";
export type LayoutKind = "grid" | "row";
export type Layout = {
  positions: Record<CardArea, { x: number; y: number }>;
  codeHeight: number;
};
/** Two rows suit most screens; a short, wide canvas reads better as one. */
export const layouts: Record<LayoutKind, Layout> = {
  grid: {
    positions: {
      // Left of the code: the run in words, and below it what the program asks.
      steps: { x: -415, y: 35 },
      input: { x: -415, y: 479 },
      code: { x: 30, y: 35 },
      memory: { x: 510, y: 35 },
      evaluation: { x: 955, y: 35 },
      stack: { x: 510, y: 495 },
      console: { x: 955, y: 495 },
      heap: { x: 1400, y: 35 },
      loop: { x: 1400, y: 495 },
      // React mode: what rendered, and the page, right of everything else.
      components: { x: 1845, y: 35 },
      browser: { x: 1845, y: 495 },
    },
    codeHeight: 690,
  },
  row: {
    positions: {
      // Left of the code: the run in words, and below it what the program asks.
      steps: { x: -415, y: 35 },
      input: { x: -415, y: 479 },
      code: { x: 30, y: 35 },
      memory: { x: 510, y: 35 },
      evaluation: { x: 955, y: 35 },
      stack: { x: 1400, y: 35 },
      console: { x: 1400, y: 315 },
      heap: { x: 1845, y: 35 },
      loop: { x: 1845, y: 315 },
      components: { x: 2290, y: 35 },
      browser: { x: 2290, y: 315 },
    },
    codeHeight: 510,
  },
};
/** Tells whatever draws over the cards (rails, reference arrows) to measure
    again: a card moved, or something inside one did. */
export const notifyLayout = () =>
  window.dispatchEvent(new Event("underhood:canvas-layout"));

export const CARD_WIDTH = 385;
export const CODE_WIDTH = 430;
export const INPUT_HEIGHT = 320;
export const STEPS_HEIGHT = 400;
const cardHeights: Record<Exclude<CardArea, "code">, number> = {
  steps: STEPS_HEIGHT,
  input: INPUT_HEIGHT,
  heap: 400,
  memory: 335,
  evaluation: 400,
  stack: 230,
  console: 230,
  loop: 330,
  components: 400,
  browser: 330,
};
const COLUMN = 445;
/**
 * References are arrows from memory into the heap, so the heap sits right
 * beside memory and everything that was there moves one column over. An arrow
 * that had to cross another card would be read as touching it.
 */
export function arranged(
  kind: LayoutKind,
  hasHeap: boolean,
  hasSteps = true,
  hasLoop = false,
  hasReact = false,
): Layout {
  const plain = arrangedPlain(kind, hasHeap, hasSteps, hasLoop);
  if (!hasReact) return plain;
  // React mode: what rendered and the page sit right beside the code, and
  // everything else moves one column over.
  const column = plain.positions.memory.x;
  const positions = Object.fromEntries(
    (Object.keys(plain.positions) as CardArea[]).map((area) => {
      const at = plain.positions[area];
      return [
        area,
        area === "components"
          ? { x: column, y: 35 }
          : area === "browser"
            ? { x: column, y: kind === "grid" ? 495 : 455 }
            : at.x >= column
              ? { x: at.x + COLUMN, y: at.y }
              : at,
      ];
    }),
  ) as Layout["positions"];
  return { ...plain, positions };
}
function arrangedPlain(
  kind: LayoutKind,
  hasHeap: boolean,
  hasSteps = true,
  hasLoop = false,
): Layout {
  // Without the steps card, what the program asks takes its place.
  const base: Layout = hasSteps
    ? layouts[kind]
    : {
        ...layouts[kind],
        positions: {
          ...layouts[kind].positions,
          input: layouts[kind].positions.steps,
        },
      };
  // The event loop card sits under the heap; without a heap it takes its place.
  const withLoop: Layout =
    hasLoop && !hasHeap
      ? {
          ...base,
          positions: {
            ...base.positions,
            loop: { x: base.positions.heap.x, y: base.positions.heap.y },
          },
        }
      : base;
  if (!hasHeap) return withLoop;
  const heapX = base.positions.evaluation.x;
  const positions = Object.fromEntries(
    (Object.keys(base.positions) as CardArea[]).map((area) => {
      const at = base.positions[area];
      return [
        area,
        area === "heap"
          ? { x: heapX, y: 35 }
          : at.x >= heapX
            ? { x: at.x + COLUMN, y: at.y }
            : at,
      ];
    }),
  ) as Layout["positions"];
  return { ...base, positions };
}
/** The input and heap cards only exist for programs that need them. */
export function layoutBounds(
  layout: Layout,
  hasInput = false,
  hasHeap = false,
  hasSteps = true,
  hasLoop = false,
) {
  const areas = (Object.keys(layout.positions) as CardArea[]).filter(
    (area) =>
      (hasInput || area !== "input") &&
      (hasHeap || area !== "heap") &&
      (hasLoop || area !== "loop") &&
      area !== "components" &&
      area !== "browser" &&
      (hasSteps || area !== "steps"),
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
  hasHeap = false,
  hasSteps = true,
): LayoutKind {
  if (width <= 0 || height <= 0) return "grid";
  const fit = (kind: LayoutKind) => {
    const bounds = layoutBounds(
      arranged(kind, hasHeap, hasSteps),
      hasInput,
      hasHeap,
      hasSteps,
    );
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
