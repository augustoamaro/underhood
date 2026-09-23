/** A wheel turned over this box scrolls it rather than zooming the canvas:
 * the box has more to show, up and down, or sideways when the wheel moves
 * that way. A table wider than its card, with every row in view, still
 * scrolls sideways. */
export function scrollsItself(
  wheel: { deltaX: number; deltaY: number; shiftKey: boolean },
  box: {
    overflowX: string;
    overflowY: string;
    scrollWidth: number;
    clientWidth: number;
    scrollHeight: number;
    clientHeight: number;
  },
) {
  const scrolls = (overflow: string, size: number, room: number) =>
    (overflow === "auto" || overflow === "scroll") && size > room + 1;
  // Shift turns an up-and-down wheel sideways, as browsers do.
  const sideways =
    wheel.shiftKey || Math.abs(wheel.deltaX) > Math.abs(wheel.deltaY);
  return (
    scrolls(box.overflowY, box.scrollHeight, box.clientHeight) ||
    (sideways && scrolls(box.overflowX, box.scrollWidth, box.clientWidth))
  );
}
