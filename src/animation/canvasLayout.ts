import type { JourneyPhase } from "./animationController";

export type CardArea =
  | "steps"
  | "table"
  | "input"
  | "code"
  | "memory"
  | "evaluation"
  | "stack"
  | "console"
  | "heap"
  | "loop"
  | "components"
  | "browser"
  | "dom";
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
      dom: { x: 1845, y: 869 },
      // Top of the column when on, above the steps; placed by `arranged`.
      table: { x: -415, y: 35 },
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
      dom: { x: 2290, y: 689 },
      // Top of the column when on, above the steps; placed by `arranged`.
      table: { x: -415, y: 35 },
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
export const TABLE_HEIGHT = 400;
const cardHeights: Record<Exclude<CardArea, "code">, number> = {
  steps: STEPS_HEIGHT,
  table: TABLE_HEIGHT,
  input: INPUT_HEIGHT,
  heap: 400,
  memory: 335,
  evaluation: 400,
  stack: 230,
  console: 230,
  loop: 330,
  components: 400,
  browser: 330,
  dom: 300,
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
  hasTable = false,
): Layout {
  const plain = arrangedPlain(kind, hasHeap, hasSteps, hasLoop, hasTable);
  if (!hasReact) return plain;
  // React mode: what rendered and the page sit right beside the code, and
  // everything else moves one column over.
  const column = plain.positions.memory.x;
  const browserY = kind === "grid" ? 495 : 455;
  const positions = Object.fromEntries(
    (Object.keys(plain.positions) as CardArea[]).map((area) => {
      const at = plain.positions[area];
      return [
        area,
        area === "components"
          ? { x: column, y: 35 }
          : area === "browser"
            ? { x: column, y: browserY }
            : area === "dom"
              ? { x: column, y: browserY + cardHeights.browser + CARD_GAP }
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
  hasTable = false,
): Layout {
  // Left of the code, top down: the trace table, the steps, then what the
  // program asks. The table is only there when asked for, so it takes the
  // top, level with the code, where the camera keeps it. A card that is off
  // leaves its place to the ones below.
  const top = layouts[kind].positions.steps;
  const column = { ...layouts[kind].positions };
  let y = top.y;
  for (const [area, on, height] of [
    ["table", hasTable, TABLE_HEIGHT],
    ["steps", hasSteps, STEPS_HEIGHT],
    ["input", true, INPUT_HEIGHT],
  ] as const) {
    column[area] = { x: top.x, y };
    if (on) y += height + CARD_GAP;
  }
  const base: Layout = { ...layouts[kind], positions: column };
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
  hasTable = false,
) {
  const areas = (Object.keys(layout.positions) as CardArea[]).filter(
    (area) =>
      (hasInput || area !== "input") &&
      (hasHeap || area !== "heap") &&
      (hasLoop || area !== "loop") &&
      (hasTable || area !== "table") &&
      area !== "components" &&
      area !== "browser" &&
      area !== "dom" &&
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
  hasTable = false,
): LayoutKind {
  if (width <= 0 || height <= 0) return "grid";
  const fit = (kind: LayoutKind) => {
    const bounds = layoutBounds(
      arranged(kind, hasHeap, hasSteps, false, false, hasTable),
      hasInput,
      hasHeap,
      hasSteps,
      false,
      hasTable,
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

/** Hold both ends in view until delivery, then return to reading the result:
 * the pair stays framed while its text is still readable, and otherwise the
 * destination opens at full size with the origin beside it where it fits.
 * Source and travel share a camera target so pickup finishes before departure. */
export function followCanvasTarget(
  phase: JourneyPhase,
  from: CardArea,
  to: CardArea,
): { area: CardArea; ids: string[]; overview: boolean } {
  const overview = (phase === "source" || phase === "travel") && from !== to;
  return { area: to, ids: from === to ? [to] : [from, to], overview };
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

type Rect = { x: number; y: number; width: number; height: number };
/** Whether a step's origin or destination is too far out of view to read.
 * Across, a card must show whole: a cut edge hides where the value lands.
 * Down, most of it is enough, since cards grow and scroll inside themselves;
 * a card taller than the view counts as shown while it fills the view. */
export function engagedOutOfView(view: Rect, cards: Rect[]) {
  const overlap = (from: number, size: number, start: number, length: number) =>
    Math.max(0, Math.min(from + size, start + length) - Math.max(from, start));
  return cards.some((card) => {
    const across = overlap(card.x, card.width, view.x, view.width);
    const down = overlap(card.y, card.height, view.y, view.height);
    return (
      across < Math.min(card.width, view.width) - 2 ||
      down < Math.min(card.height, view.height) * 0.6
    );
  });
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
 * The explicit overview is allowed to trade reading size for orientation.
 * `scene` is every card on the canvas: around what must show, the view holds
 * the rest of the scene rather than empty canvas. */
export function canvasFrame(
  size: CanvasSize,
  boxes: CardBox[],
  focusId = "code",
  overview = false,
  scene: CardBox[] = boxes,
) {
  if (!boxes.length || size.width <= 0 || size.height <= 0)
    return { x: 0, y: 0, zoom: 1, focused: false };
  // Use the same preferred-to-visible width as the rendered cards. React
  // Flow's measurements can still describe the previous viewport on first
  // load or resize; they must not make the camera shrink already-sized text.
  const visible = (box: CardBox) => ({
    ...box,
    width: canvasCardSize(size, box.width, box.height).width,
  });
  boxes = boxes.map(visible);
  const all = [...scene.map(visible), ...boxes];
  const padding = canvasPadding(size);
  const width = Math.max(1, size.width - padding.left - padding.right);
  const height = Math.max(1, size.height - padding.top - padding.bottom);
  const group = { x: spanOf(boxes, "x"), y: spanOf(boxes, "y") };
  const fit = Math.min(
    1,
    width / (group.x.to - group.x.from),
    height / (group.y.to - group.y.from),
  );
  const at = (zoom: number, x: number, y: number, focused: boolean) => ({
    x: padding.left - x * zoom,
    y: padding.top - y * zoom,
    zoom,
    focused,
  });
  if (overview || (boxes.length > 1 && fit >= 12 / 13)) {
    const across = width / fit;
    const down = height / fit;
    return at(
      fit,
      viewStart(group.x, centred(group.x, across), spanOf(all, "x"), across),
      viewStart(group.y, centred(group.y, down), spanOf(all, "y"), down),
      false,
    );
  }
  const card = boxes.find((b) => b.id === focusId) ?? boxes[0];
  const zoom = Math.min(1, width / card.width);
  const across = width / zoom;
  const down = height / zoom;
  // Across, the other requested cards stay beside the card where they fit.
  // Down, it leans toward the top of them: a selected card stays anchored
  // while its contents resize, since centring its temporarily smaller
  // measured height can leave the expanded card clipped.
  return at(
    zoom,
    viewStart(
      spanOf([card], "x"),
      centred(group.x, across),
      spanOf(all, "x"),
      across,
    ),
    viewStart(spanOf([card], "y"), group.y.from, spanOf(all, "y"), down, false),
    true,
  );
}
type Span = { from: number; to: number };
function spanOf(boxes: CardBox[], axis: "x" | "y"): Span {
  const length = axis === "x" ? "width" : "height";
  return {
    from: Math.min(...boxes.map((b) => b[axis])),
    to: Math.max(...boxes.map((b) => b[axis] + b[length])),
  };
}
const centred = ({ from, to }: Span, view: number) => (from + to - view) / 2;
/** Where the view starts on one axis, in canvas units. `whole` always shows
 * in full, or from its start when it is longer than the view. Within that the
 * view leans toward `wanted`, but stops at the scene's edges, so a card at the
 * end of the layout brings its neighbours instead of empty canvas. A scene
 * that fits shows entirely: centred, or from the top down. */
function viewStart(
  whole: Span,
  wanted: number,
  scene: Span,
  view: number,
  centre = true,
) {
  if (scene.to - scene.from <= view)
    return centre ? centred(scene, view) : scene.from;
  const min = Math.max(scene.from, Math.min(whole.to - view, whole.from));
  const max = Math.min(scene.to - view, whole.from);
  return Math.min(max, Math.max(min, wanted));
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
