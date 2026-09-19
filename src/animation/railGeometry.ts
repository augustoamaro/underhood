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
    path: points.map((p, i) => `${i ? "L" : "M"} ${p.x} ${p.y}`).join(" "),
  };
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
