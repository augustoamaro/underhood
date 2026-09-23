import { railFromPoints, type Point } from "./railGeometry";

export type Box = { left: number; top: number; right: number; bottom: number };
/** A box that has scrolled out of its card: the edge of the list it went
 * past, above or below, and how wide that list is. */
export type ScrolledAway = {
  edge: "above" | "below";
  y: number;
  left: number;
  right: number;
};
/** One reference arrow: the chip holding it, and what it points at. */
export type Reference = {
  /** The box it points at. */
  to: string;
  /** The visible chip holding the reference. */
  chip: Box;
  /** Chip and box are both in the heap card. */
  inHeap: boolean;
  /** For a variable, its whole row: the arrow leaves from the row's end, so
   * it never runs through the kind label beside the chip or the name. */
  row?: Box;
  /** For a reference in the heap, the box it is an entry of. */
  holder?: Box;
  /** For a reference in the heap, where the list's own room ends on the
   * right, scrollbar included: lanes run past it. */
  listRight?: number;
  /** The part of the box that shows, or where it scrolled away. */
  target: Box | ScrolledAway;
};
export type Route = { path: string; offscreen?: "above" | "below" };

/** Room kept between neighbouring heads, and from a box's corners. */
const HEAD_GAP = 14;
const CORNER = 6;
/** The free strip beside the boxes in a list, where arrows to boxes scrolled
 * out of it run up or down without crossing the boxes still in view. */
const STRIP = 7;
/** The least run along that strip that still reads as pointing somewhere. */
const RUN = 12;
/** Arrows between heap boxes climb in lanes right of the boxes: the first
 * leaves room for a head before the box, the rest nest outside it. */
const LANE_START = 12;
const LANE_GAP = 5;
/** An entry this close to its box's right side leaves straight from there. */
const AT_END = 24;

const scrolledAway = (target: Box | ScrolledAway): target is ScrolledAway =>
  "edge" in target;

/**
 * A lone reference arrives at the middle of its box's header. Several names
 * for one box arrive side by side along that edge instead of on one point, in
 * the order they leave, so no two cross and each keeps its own head. Arrows
 * to boxes scrolled out of their card run along the strip beside the list
 * to the edge they went past and share one head there: the boxes cannot be
 * told apart, only where they went.
 */
export function referenceRoutes(refs: Reference[]): (Route | null)[] {
  const routes = new Map<Reference, Route | null>();
  memoryRoutes(
    refs.filter((ref) => !ref.inHeap),
    routes,
  );
  heapRoutes(
    refs.filter((ref) => ref.inHeap),
    routes,
  );
  return refs.map((ref) => routes.get(ref) ?? null);
}

function memoryRoutes(refs: Reference[], routes: Map<Reference, Route | null>) {
  const groups = new Map<string, Reference[]>();
  for (const ref of refs) {
    if (scrolledAway(ref.target)) {
      routes.set(ref, toHiddenBox(ref, ref.target));
      continue;
    }
    const key = `${ref.to}|${leftward(ref)}`;
    groups.set(key, [...(groups.get(key) ?? []), ref]);
  }
  for (const group of groups.values()) {
    const target = group[0].target as Box;
    const ys = slots(target, group.length);
    [...group]
      .sort((a, b) => middle(a.chip) - middle(b.chip))
      .forEach((ref, i) => {
        const back = leftward(ref);
        const x1 = departure(ref, back),
          y1 = middle(ref.chip);
        const x2 = back ? target.right : target.left,
          y2 = ys[i];
        const reach = Math.max(40, Math.abs(x2 - x1) / 2);
        const c1 = x1 + (back ? -reach : reach),
          c2 = x2 + (back ? reach : -reach);
        routes.set(ref, {
          path: `M ${x1} ${y1} C ${c1} ${y1}, ${c2} ${y2}, ${x2} ${y2}`,
        });
      });
  }
}

/** From memory, along the strip on the list's near side to its edge. */
function toHiddenBox(ref: Reference, target: ScrolledAway): Route | null {
  const back = leftward(ref);
  const x1 = departure(ref, back),
    y1 = middle(ref.chip);
  // A name level with or past that edge has no way to point along it.
  if (target.edge === "above" ? y1 < target.y + RUN : y1 > target.y - RUN)
    return null;
  const strip = back ? target.right - STRIP : target.left + STRIP;
  return {
    path: rail([
      { x: x1, y: y1 },
      { x: strip, y: y1 },
      { x: strip, y: target.y },
    ]),
    offscreen: target.edge,
  };
}

type Climb = {
  ref: Reference;
  holder: Box;
  start: Point;
  /** Leaves from under its box rather than from its right side. */
  drop: boolean;
  /** Where it turns into its lane, and where it leaves it. */
  from: number;
  to: number;
  /** The box's right side, when the box is in view. */
  into?: number;
  lane: number;
};

/**
 * Between heap boxes, an arrow leaves an entry from its right side, or drops
 * out under an array's cells so it crosses none of the others. It climbs in a
 * lane right of the boxes and comes into the target from the right. Lanes
 * nest, shorter climbs inside, and heads are ordered to match, so arrows that
 * share a stretch of the list do not cross.
 */
function heapRoutes(refs: Reference[], routes: Map<Reference, Route | null>) {
  const climbs: Climb[] = refs.map((ref) => {
    const holder = ref.holder ?? ref.chip;
    const drop = holder.right - ref.chip.right > AT_END;
    const start = drop
      ? { x: (ref.chip.left + ref.chip.right) / 2, y: ref.chip.bottom }
      : { x: ref.chip.right, y: middle(ref.chip) };
    const from = drop ? holder.bottom + 6 : start.y;
    return { ref, holder, start, drop, from, to: from, lane: 0 };
  });
  const toBox = new Map<string, Climb[]>();
  const hidden: Climb[] = [];
  for (const climb of climbs) {
    const target = climb.ref.target;
    if (!scrolledAway(target)) {
      toBox.set(climb.ref.to, [...(toBox.get(climb.ref.to) ?? []), climb]);
      continue;
    }
    if (
      target.edge === "above"
        ? climb.from < target.y + RUN
        : climb.from > target.y - RUN
    ) {
      routes.set(climb.ref, null);
      continue;
    }
    climb.to = target.y;
    hidden.push(climb);
  }
  for (const group of toBox.values()) {
    const target = group[0].ref.target as Box;
    // Those coming down take the upper heads, nearest first; those coming up
    // the lower ones, farthest first. Either way the outer lane turns in
    // beyond the inner one's reach. Cells of one array tie: the leftmost
    // takes the outer lane, so the others drop inside it.
    const down = (c: Climb) => c.from < target.top;
    group.sort(
      (a, b) =>
        Number(down(b)) - Number(down(a)) ||
        b.from - a.from ||
        (down(a) ? b.start.x - a.start.x : a.start.x - b.start.x),
    );
    const ys = slots(target, group.length);
    group.forEach((climb, i) => {
      climb.to = ys[i];
      climb.into = target.right;
    });
  }
  // Each climb takes the lane just outside every shorter one it overlaps.
  // Arrows to boxes scrolled away share one lane per edge, so one head.
  const bundles = [
    ...[...toBox.values()].flat().map((climb) => [climb]),
    ...(["above", "below"] as const)
      .map((edge) =>
        hidden.filter(
          (climb) => (climb.ref.target as ScrolledAway).edge === edge,
        ),
      )
      .filter((bundle) => bundle.length),
  ];
  const extent = (bundle: Climb[]) => {
    const ys = bundle.flatMap((climb) => [climb.from, climb.to]);
    return { top: Math.min(...ys), bottom: Math.max(...ys) };
  };
  const placed: { top: number; bottom: number; lane: number }[] = [];
  for (const bundle of [...bundles].sort(
    (a, b) =>
      extent(a).bottom - extent(a).top - (extent(b).bottom - extent(b).top),
  )) {
    const span = extent(bundle);
    const lane =
      Math.max(
        -1,
        ...placed
          .filter((o) => o.top <= span.bottom && span.top <= o.bottom)
          .map((o) => o.lane),
      ) + 1;
    placed.push({ ...span, lane });
    for (const climb of bundle) climb.lane = lane;
  }
  // Under an array, the outer lanes run lowest, below the inner ones' turns.
  const under = new Map<Box, Climb[]>();
  for (const climb of climbs)
    if (climb.drop && routes.get(climb.ref) !== null)
      under.set(climb.holder, [...(under.get(climb.holder) ?? []), climb]);
  for (const [holder, drops] of under)
    drops
      .sort((a, b) => a.lane - b.lane)
      .forEach((climb, i) => {
        climb.from = holder.bottom + 4 + 3 * Math.min(i, 2);
      });
  // Past the boxes and the list's scrollbar, so no lane runs over either.
  const first = Math.max(
    ...climbs.map((climb) =>
      Math.max(
        Math.max(climb.holder.right, climb.into ?? 0) + LANE_START,
        (climb.ref.listRight ?? 0) + LANE_GAP,
      ),
    ),
  );
  for (const climb of climbs) {
    if (routes.get(climb.ref) === null) continue;
    const x = first + climb.lane * LANE_GAP;
    const points = [climb.start];
    if (climb.drop) points.push({ x: climb.start.x, y: climb.from });
    points.push({ x, y: climb.from }, { x, y: climb.to });
    if (climb.into !== undefined) points.push({ x: climb.into, y: climb.to });
    const target = climb.ref.target;
    routes.set(climb.ref, {
      path: rail(points),
      offscreen: scrolledAway(target) ? target.edge : undefined,
    });
  }
}

/** Heights along a box's side for its heads: one at the middle of the
 * header, several spread around it and kept inside the box. */
function slots(target: Box, count: number): number[] {
  const height = target.bottom - target.top;
  const room = Math.max(0, height - 2 * CORNER);
  const gap = count > 1 ? Math.min(HEAD_GAP, room / (count - 1)) : 0;
  const span = gap * (count - 1);
  const first = Math.min(
    Math.max(
      target.top + Math.min(18, height / 2) - span / 2,
      target.top + CORNER,
    ),
    target.bottom - CORNER - span,
  );
  return Array.from({ length: count }, (_, i) => first + i * gap);
}
/** Rounded corners; points that repeat the one before them are dropped. */
const rail = (points: Point[]) =>
  railFromPoints(
    points.filter(
      (p, i) => !i || p.x !== points[i - 1].x || p.y !== points[i - 1].y,
    ),
  ).path;
const middle = (box: Box) => (box.top + box.bottom) / 2;
/** A variable's arrow leaves its row on the side that faces the box. */
function departure(ref: Reference, back: boolean) {
  const from = ref.row ?? ref.chip;
  return back ? from.left : from.right;
}
/** The box is to the left of the chip. */
function leftward(ref: Reference) {
  return (ref.target.left + ref.target.right) / 2 < ref.chip.left;
}
