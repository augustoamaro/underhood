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

/**
 * The last step of the line that runs next, like a debugger's "step over":
 * execution carries on until it arrives at another line in the same call or
 * a shallower one. A function called on the line runs inside that one step,
 * unless a marked line inside it is reached first.
 */
export function nextLine(
  steps: TraceStep[],
  index: number,
  breakpoints: ReadonlySet<number> = new Set(),
): number | undefined {
  // Going back up a loop, or leaving it, happens on the closing brace but
  // belongs to what comes next: the condition again, or the line after.
  const passing = (s: TraceStep) =>
    s.event.type === "loop-back" || s.event.type === "loop-exit";
  // A call already has the new frame on the stack; it is still the caller's.
  const level = (s: TraceStep) =>
    s.state.stack.length - (s.event.type === "function-call" ? 1 : 0);
  const owner = (s: TraceStep) => s.state.stack[level(s) - 1]?.id;
  let start = index + 1;
  while (start < steps.length - 1 && passing(steps[start])) start++;
  if (start >= steps.length) return;
  const from = steps[start];
  for (let k = start + 1; k < steps.length; k++) {
    const step = steps[k];
    if (entersBreakpoint(steps, k, breakpoints) && level(step) > level(from))
      return k;
    if (passing(step)) continue;
    if (
      level(step) <= level(from) &&
      (step.event.line !== from.event.line || owner(step) !== owner(from))
    ) {
      let stop = k - 1;
      while (stop > start && passing(steps[stop])) stop--;
      return stop;
    }
  }
  return steps.length - 1;
}
