/** Where one reference arrow starts and which edge of which box it reaches. */
export type ReferenceEnds = {
  /** The box it points at. */
  to: string;
  /** The side of the chip that faces the box. */
  x1: number;
  y1: number;
  /** The edge of the box it reaches, and the box's top and height. */
  x2: number;
  top: number;
  height: number;
  /** The box is to the left of the chip. */
  leftward: boolean;
  /** Chip and box are both in the heap card: the arrow loops out and back. */
  sameCard: boolean;
};

/** Room kept between neighbouring heads, and from the box's corners. */
const HEAD_GAP = 14;
const CORNER = 6;

/**
 * A lone reference arrives at the middle of its box's header. Several names
 * for one box arrive side by side along that edge instead of on one point, in
 * the order they leave, so no two cross and each keeps its own head.
 */
export function referencePaths(ends: ReferenceEnds[]): string[] {
  const arrivals = new Map<ReferenceEnds, number>();
  const edges = new Map<string, ReferenceEnds[]>();
  for (const end of ends) {
    const key = `${end.to}|${end.x2}`;
    edges.set(key, [...(edges.get(key) ?? []), end]);
  }
  for (const group of edges.values()) {
    const { top, height } = group[0];
    const room = Math.max(0, height - 2 * CORNER);
    const gap =
      group.length > 1 ? Math.min(HEAD_GAP, room / (group.length - 1)) : 0;
    const span = gap * (group.length - 1);
    const first = Math.min(
      Math.max(top + Math.min(18, height / 2) - span / 2, top + CORNER),
      top + height - CORNER - span,
    );
    [...group]
      .sort((a, b) => a.y1 - b.y1)
      .forEach((end, i) => arrivals.set(end, first + i * gap));
  }
  return ends.map((end) => {
    const { x1, y1, x2, leftward, sameCard } = end;
    const y2 = arrivals.get(end)!;
    const reach = sameCard ? 46 : Math.max(40, Math.abs(x2 - x1) / 2);
    const c1 = x1 + (leftward ? -reach : reach),
      c2 = x2 + (sameCard || leftward ? reach : -reach);
    return `M ${x1} ${y1} C ${c1} ${y1}, ${c2} ${y2}, ${x2} ${y2}`;
  });
}
