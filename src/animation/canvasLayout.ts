import type { JourneyPhase } from "./animationController";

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
export type CanvasSize = { width: number; height: number };

/** Hold both ends in view until delivery, then return to reading the result.
 * Source and travel share a camera target so pickup finishes before departure. */
export function followCanvasTarget(
  phase: JourneyPhase,
  from: CardArea,
  to: CardArea,
): { area: CardArea; ids: string[]; overview: boolean } {
  const overview = (phase === "source" || phase === "travel") && from !== to;
  return { area: to, ids: overview ? [from, to] : [to], overview };
}

export type FollowCameraState = {
  runKey: string;
  active: number;
  follow: boolean;
  paused: boolean;
  reduced: boolean;
  speed: number;
};

/** A changed control cannot restart a full camera move partway through pickup.
 * null holds the camera; zero immediately reaches the current phase's view. */
export function followCameraDuration(
  current: FollowCameraState,
  previous?: FollowCameraState,
): number | null {
  if (!current.follow || current.paused) return null;
  const sameTransfer =
    previous?.runKey === current.runKey && previous.active === current.active;
  if (
    current.reduced ||
    (sameTransfer &&
      (previous.paused ||
        !previous.follow ||
        previous.speed !== current.speed ||
        previous.reduced !== current.reduced))
  )
    return 0;
  return 300 / current.speed;
}

/** Clear the tools and the active-card tag without wasting a short canvas. */
export function canvasPadding({ width, height }: CanvasSize) {
  const side = width < 720 ? 12 : 24;
  return { top: height < 360 ? 64 : 78, right: side, bottom: 12, left: side };
}

/** Scroll card contents instead of scaling the text to fit a small screen. */
export function canvasCardSize(
  size: CanvasSize,
  width: number,
  height: number,
) {
  const padding = canvasPadding(size);
  return {
    width: Math.min(
      width,
      Math.max(1, size.width - padding.left - padding.right),
    ),
    height: Math.min(
      height,
      Math.max(1, size.height - padding.top - padding.bottom),
    ),
  };
}

/** Keep the overview only when its 13px code is still at least 12px. Otherwise
 * open at the requested card's top, retaining readable text and nearby cards.
 * The explicit overview is allowed to trade reading size for orientation. */
export function canvasFrame(
  size: CanvasSize,
  boxes: CardBox[],
  focusId = "code",
  overview = false,
) {
  if (!boxes.length || size.width <= 0 || size.height <= 0)
    return { x: 0, y: 0, zoom: 1, focused: false };
  // Use the same preferred-to-visible width as the rendered cards. React
  // Flow's measurements can still describe the previous viewport on first
  // load or resize; they must not make the camera shrink already-sized text.
  boxes = boxes.map((box) => ({
    ...box,
    width: canvasCardSize(size, box.width, box.height).width,
  }));
  const padding = canvasPadding(size);
  const width = Math.max(1, size.width - padding.left - padding.right);
  const height = Math.max(1, size.height - padding.top - padding.bottom);
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const boundsWidth = Math.max(...boxes.map((b) => b.x + b.width)) - left;
  const boundsHeight = Math.max(...boxes.map((b) => b.y + b.height)) - top;
  const fit = Math.min(1, width / boundsWidth, height / boundsHeight);
  // A selected card stays anchored while its contents resize. Centering its
  // temporarily smaller measured height can leave the expanded card clipped.
  if (overview || (boxes.length > 1 && fit >= 12 / 13)) {
    return {
      x: padding.left + (width - boundsWidth * fit) / 2 - left * fit,
      y: padding.top + (height - boundsHeight * fit) / 2 - top * fit,
      zoom: fit,
      focused: false,
    };
  }
  const card = boxes.find((b) => b.id === focusId) ?? boxes[0];
  const zoom = Math.min(1, width / card.width);
  return {
    x: padding.left - card.x * zoom,
    y: padding.top - card.y * zoom,
    zoom,
    focused: true,
  };
}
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
