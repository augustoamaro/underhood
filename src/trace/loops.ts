import type { ExecutionEvent, TraceStep } from "./events";

/**
 * The loop to show at this step: the innermost one still running. A loop
 * leaves at its exit, which is still shown on that step, or once the call it
 * ran in has returned (a `return` inside a loop never reaches its exit).
 */
export function activeLoop(
  steps: TraceStep[],
  index: number,
): ExecutionEvent | undefined {
  const open: { event: ExecutionEvent; depth: number }[] = [];
  for (let i = 0; i <= index && i < steps.length; i++) {
    const { event, state } = steps[i];
    const depth = state.stack.length;
    for (let k = open.length - 1; k >= 0; k--)
      if (open[k].depth > depth) open.splice(k, 1);
    if (!("loopId" in event) || !event.loopId) continue;
    const at = open.findIndex(
      (o) => "loopId" in o.event && o.event.loopId === event.loopId,
    );
    const since = at >= 0 ? open[at].depth : depth;
    if (at >= 0) open.splice(at, 1);
    if (event.type !== "loop-exit" || i === index)
      open.push({ event, depth: since });
  }
  return open.at(-1)?.event;
}
