import type { TraceStep } from "./events";

/**
 * A breakpoint is about arriving at a line, not about every event on it:
 * execution enters a line when the previous step was on another line, or in
 * another call of the function.
 */
export function entersBreakpoint(
  steps: TraceStep[],
  index: number,
  lines: ReadonlySet<number>,
): boolean {
  const step = steps[index];
  if (!step || !lines.has(step.event.line)) return false;
  const previous = steps[index - 1];
  // Entering a block keeps you in the same call; only the frame tells calls apart.
  const frame = (s: TraceStep) => s.state.stack.at(-1)?.id;
  return (
    !previous ||
    previous.event.line !== step.event.line ||
    frame(previous) !== frame(step)
  );
}
/** The first step after `index` that arrives at a marked line. */
export function nextBreakpoint(
  steps: TraceStep[],
  index: number,
  lines: ReadonlySet<number>,
): number | undefined {
  if (!lines.size) return;
  for (let i = index + 1; i < steps.length; i++)
    if (entersBreakpoint(steps, i, lines)) return i;
}
