export type Point = { x: number; y: number };
export type Rail = {
  points: Point[];
  path: string;
  length: number;
  segments: number[];
};
type Routing =
  | { corridorX: number }
  | { sourceExitX: number; targetExitX: number; busY: number };
export function buildRail(from: Point, to: Point, routing: Routing): Rail {
  const points = (
    "corridorX" in routing
      ? [
          from,
          { x: routing.corridorX, y: from.y },
          { x: routing.corridorX, y: to.y },
          to,
        ]
      : [
          from,
          { x: routing.sourceExitX, y: from.y },
          { x: routing.sourceExitX, y: routing.busY },
          { x: routing.targetExitX, y: routing.busY },
          { x: routing.targetExitX, y: to.y },
          to,
        ]
  ).filter(
    (point, index, list) =>
      !index || point.x !== list[index - 1].x || point.y !== list[index - 1].y,
  );
  return railFromPoints(points);
}
export function railFromPoints(points: Point[]): Rail {
  const segments = points
    .slice(1)
    .map((point, index) =>
      Math.hypot(point.x - points[index].x, point.y - points[index].y),
    );
  return {
    points,
    segments,
    length: segments.reduce((sum, n) => sum + n, 0),
    path: roundedPath(points, segments),
  };
}
/** Joins a routed rail to the card edges with short straight stubs. */
export function withStubs(
  sourceEdge: Point,
  sourcePort: Point,
  rail: Rail,
  targetPort: Point,
  targetEdge: Point,
): Rail {
  // Ports repeat the ends of the routed rail; keep one of each.
  const points = [
    sourceEdge,
    sourcePort,
    ...rail.points,
    targetPort,
    targetEdge,
  ].filter((p, i, all) => !i || p.x !== all[i - 1].x || p.y !== all[i - 1].y);
  // A corner is where the direction changes; everything else is one segment.
  return railFromPoints(
    points.filter((p, i) => {
      const a = points[i - 1],
        b = points[i + 1];
      return (
        !a ||
        !b ||
        !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y))
      );
    }),
  );
}
const CORNER_RADIUS = 10;
/** Corners are arcs, never wider than half of either segment they join. */
function roundedPath(points: Point[], segments: number[]): string {
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const radius = Math.min(
      CORNER_RADIUS,
      segments[i - 1] / 2,
      segments[i] / 2,
    );
    const toward = (other: Point, length: number) => ({
      x: p.x + ((other.x - p.x) / length) * radius,
      y: p.y + ((other.y - p.y) / length) * radius,
    });
    const enter = toward(points[i - 1], segments[i - 1]);
    const leave = toward(points[i + 1], segments[i]);
    path += ` L ${enter.x} ${enter.y} Q ${p.x} ${p.y} ${leave.x} ${leave.y}`;
  }
  const last = points.at(-1)!;
  return points.length > 1 ? `${path} L ${last.x} ${last.y}` : path;
}
export function pointOnRail(rail: Rail, progress: number): Point {
  let remaining = Math.max(0, Math.min(1, progress)) * rail.length;
  for (let i = 0; i < rail.segments.length; i++) {
    const length = rail.segments[i];
    if (remaining <= length) {
      const fraction = length ? remaining / length : 0;
      return {
        x:
          rail.points[i].x +
          (rail.points[i + 1].x - rail.points[i].x) * fraction,
        y:
          rail.points[i].y +
          (rail.points[i + 1].y - rail.points[i].y) * fraction,
      };
    }
    remaining -= length;
  }
  return rail.points.at(-1)!;
}
