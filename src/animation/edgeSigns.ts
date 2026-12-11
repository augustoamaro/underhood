/** A card where the canvas has it, in canvas units. */
export type Placed = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};
export type Side = "left" | "right" | "top" | "bottom";
/** A sign on the canvas edge: which card, which edge, and where along it. */
export type Sign = { id: string; side: Side; at: number };

/**
 * The cards the view leaves mostly out, each with a sign on the edge it lies
 * beyond. A card cut by a sliver needs none; one cut by more than a fifth
 * does, since nothing else says there is more canvas that way.
 */
export function edgeSigns(
  cards: Placed[],
  view: { x: number; y: number; zoom: number },
  size: { width: number; height: number },
  { gap = 30, top = 64, margin = 20 } = {},
): Sign[] {
  if (!size.width || !size.height) return [];
  const signs: Sign[] = [];
  for (const card of cards) {
    const left = card.x * view.zoom + view.x;
    const up = card.y * view.zoom + view.y;
    const width = card.width * view.zoom;
    const height = card.height * view.zoom;
    if (width <= 0 || height <= 0) continue;
    const hidden: Record<Side, number> = {
      left: Math.max(0, -left) / width,
      right: Math.max(0, left + width - size.width) / width,
      top: Math.max(0, -up) / height,
      bottom: Math.max(0, up + height - size.height) / height,
    };
    const seen =
      Math.max(0, 1 - hidden.left - hidden.right) *
      Math.max(0, 1 - hidden.top - hidden.bottom);
    if (seen >= 0.8) continue;
    const side = (Object.keys(hidden) as Side[]).reduce((a, b) =>
      hidden[b] > hidden[a] ? b : a,
    );
    const across = side === "left" || side === "right";
    const middle = across ? up + height / 2 : left + width / 2;
    const end = across ? size.height - margin : size.width - margin;
    signs.push({
      id: card.id,
      side,
      at: Math.min(Math.max(middle, across ? top : margin), end),
    });
  }
  // Signs on one edge keep apart, in the order of their cards.
  const bySide = new Map<Side, Sign[]>();
  for (const sign of signs)
    bySide.set(sign.side, [...(bySide.get(sign.side) ?? []), sign]);
  for (const row of bySide.values()) {
    row.sort((a, b) => a.at - b.at);
    for (let i = 1; i < row.length; i++)
      row[i].at = Math.max(row[i].at, row[i - 1].at + gap);
  }
  return signs;
}
