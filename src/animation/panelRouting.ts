import { railFromPoints, type Point, type Rail } from "./railGeometry";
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
    x: r.x - 5,
    y: r.y - 5,
    width: r.width + 10,
    height: r.height + 10,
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
  const distance = points.map(() => Infinity),
    previous = points.map(() => -1),
    visited = new Set<number>();
  distance[start] = 0;
  while (visited.size < points.length) {
    let current = -1,
      shortest = Infinity;
    for (let i = 0; i < points.length; i++)
      if (!visited.has(i) && distance[i] < shortest) {
        current = i;
        shortest = distance[i];
      }
    if (current < 0) return;
    if (current === end) break;
    visited.add(current);
    const x = current % xs.length,
      y = Math.floor(current / xs.length);
    const neighbors = [
      x > 0 ? current - 1 : -1,
      x < xs.length - 1 ? current + 1 : -1,
      y > 0 ? current - xs.length : -1,
      y < ys.length - 1 ? current + xs.length : -1,
    ];
    for (const next of neighbors) {
      if (next < 0 || visited.has(next) || blocked[next]) continue;
      const a = points[current],
        b = points[next];
      if (obstacles.some((r) => segmentCrossesPanel(a, b, r))) continue;
      const candidate = shortest + Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      if (candidate < distance[next]) {
        distance[next] = candidate;
        previous[next] = current;
      }
    }
  }
  if (!Number.isFinite(distance[end])) return;
  const path: Point[] = [];
  for (let index = end; index >= 0; index = previous[index])
    path.unshift(points[index]);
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
