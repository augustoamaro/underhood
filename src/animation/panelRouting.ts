import { railFromPoints, type Point, type Rail } from "./railGeometry";
/** Space kept between a rail and any card it passes. */
export const CLEARANCE = 10;
/** What one extra corner is worth, in pixels of detour. */
const TURN_COST = 48;
export type PanelRect = { x: number; y: number; width: number; height: number };
export function visiblePanelRect(
  panel: PanelRect,
  viewport: PanelRect,
): PanelRect | undefined {
  const x = Math.max(panel.x, viewport.x);
  const y = Math.max(panel.y, viewport.y);
  const right = Math.min(panel.x + panel.width, viewport.x + viewport.width);
  const bottom = Math.min(panel.y + panel.height, viewport.y + viewport.height);
  if (right <= x || bottom <= y) return;
  return { x, y, width: right - x, height: bottom - y };
}
export function segmentCrossesPanel(a: Point, b: Point, r: PanelRect): boolean {
  if (a.y === b.y)
    return (
      a.y > r.y &&
      a.y < r.y + r.height &&
      Math.max(a.x, b.x) > r.x &&
      Math.min(a.x, b.x) < r.x + r.width
    );
  return (
    a.x > r.x &&
    a.x < r.x + r.width &&
    Math.max(a.y, b.y) > r.y &&
    Math.min(a.y, b.y) < r.y + r.height
  );
}
/** Small rectilinear visibility graph: no segment may enter a card's content. */
export function routeAroundPanels(
  from: Point,
  to: Point,
  panels: PanelRect[],
  bounds?: PanelRect,
): Rail | undefined {
  const inBounds = (p: Point) =>
    !bounds ||
    (p.x >= bounds.x &&
      p.x <= bounds.x + bounds.width &&
      p.y >= bounds.y &&
      p.y <= bounds.y + bounds.height);
  if (!inBounds(from) || !inBounds(to)) return;
  const obstacles = panels.map((r) => ({
    x: r.x - CLEARANCE,
    y: r.y - CLEARANCE,
    width: r.width + CLEARANCE * 2,
    height: r.height + CLEARANCE * 2,
  }));
  const inside = (p: Point) =>
    obstacles.some(
      (r) =>
        p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height,
    );
  if (inside(from) || inside(to)) return;
  let xs = [
    ...new Set([
      from.x,
      to.x,
      ...obstacles.flatMap((r) => [r.x, r.x + r.width]),
    ]),
  ].sort((a, b) => a - b);
  let ys = [
    ...new Set([
      from.y,
      to.y,
      ...obstacles.flatMap((r) => [r.y, r.y + r.height]),
    ]),
  ].sort((a, b) => a - b);
  xs.unshift(xs[0] - 24);
  xs.push(xs.at(-1)! + 24);
  ys.unshift(ys[0] - 24);
  ys.push(ys.at(-1)! + 24);
  if (bounds) {
    xs = [...new Set([...xs, bounds.x, bounds.x + bounds.width])]
      .filter((x) => x >= bounds.x && x <= bounds.x + bounds.width)
      .sort((a, b) => a - b);
    ys = [...new Set([...ys, bounds.y, bounds.y + bounds.height])]
      .filter((y) => y >= bounds.y && y <= bounds.y + bounds.height)
      .sort((a, b) => a - b);
  }
  const points = ys.flatMap((y) => xs.map((x) => ({ x, y })));
  const blocked = points.map(inside);
  const start = points.findIndex((p) => p.x === from.x && p.y === from.y);
  const end = points.findIndex((p) => p.x === to.x && p.y === to.y);
  // Dijkstra over (point, direction of arrival): a turn costs extra, so the
  // rail takes one clean corner rather than a staircase of the same length.
  const states = points.length * 2;
  const distance = new Array<number>(states).fill(Infinity),
    previous = new Array<number>(states).fill(-1),
    visited = new Uint8Array(states);
  distance[start * 2] = distance[start * 2 + 1] = 0;
  let reached = -1;
  for (;;) {
    let current = -1,
      shortest = Infinity;
    for (let i = 0; i < states; i++)
      if (!visited[i] && distance[i] < shortest) {
        current = i;
        shortest = distance[i];
      }
    if (current < 0) return;
    const node = current >> 1,
      heading = current & 1;
    if (node === end) {
      reached = current;
      break;
    }
    visited[current] = 1;
    const x = node % xs.length,
      y = Math.floor(node / xs.length);
    const neighbors = [
      [x > 0 ? node - 1 : -1, 0],
      [x < xs.length - 1 ? node + 1 : -1, 0],
      [y > 0 ? node - xs.length : -1, 1],
      [y < ys.length - 1 ? node + xs.length : -1, 1],
    ];
    for (const [next, direction] of neighbors) {
      if (next < 0 || blocked[next] || visited[next * 2 + direction]) continue;
      const a = points[node],
        b = points[next];
      if (obstacles.some((r) => segmentCrossesPanel(a, b, r))) continue;
      const turn = node !== start && direction !== heading ? TURN_COST : 0;
      const candidate =
        shortest + Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + turn;
      if (candidate < distance[next * 2 + direction]) {
        distance[next * 2 + direction] = candidate;
        previous[next * 2 + direction] = current;
      }
    }
  }
  const path: Point[] = [];
  for (let state = reached; state >= 0; state = previous[state]) {
    path.unshift(points[state >> 1]);
    if (state >> 1 === start) break;
  }
  const simplified = path.filter(
    (p, i) =>
      !i ||
      i === path.length - 1 ||
      !(
        (path[i - 1].x === p.x && path[i + 1].x === p.x) ||
        (path[i - 1].y === p.y && path[i + 1].y === p.y)
      ),
  );
  return railFromPoints(simplified);
}
