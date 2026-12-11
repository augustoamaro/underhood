import type { ExecutionEvent, TraceStep } from "./events";

/**
 * What React does, as against the JavaScript it runs: a render, a hook, a
 * request for a new render, a commit, an effect, a click. In React mode the
 * Step stops only at these, so a click reaches React in one step; what the
 * program printed, and the end, are kept too.
 */
const REACT_STEPS = new Set<ExecutionEvent["type"]>([
  "batch",
  "render",
  "render-skip",
  "render-bailout",
  "hook-state",
  "state-queue",
  "interaction",
  "effect-run",
  "effect-cleanup",
  "compare",
  "dom-create",
  "dom-text",
  "dom-attribute",
  "dom-remove",
  "dom-move",
  "dom-focus",
  "wait-interaction",
  "submit-reload",
  "console",
  "complete",
  "error",
]);
export const isReactStep = (event: ExecutionEvent) =>
  REACT_STEPS.has(event.type);

/** The next React step after `index`; the last step when none is left. */
export function nextReactStep(
  steps: TraceStep[],
  index: number,
): number | undefined {
  for (let i = index + 1; i < steps.length; i++)
    if (isReactStep(steps[i].event)) return i;
  return index < steps.length - 1 ? steps.length - 1 : undefined;
}
/** The React step before `index`, or the start. */
export function previousReactStep(steps: TraceStep[], index: number): number {
  for (let i = index - 1; i >= 0; i--)
    if (isReactStep(steps[i].event)) return i;
  return -1;
}
/** The JavaScript steps between the last React step and this one, which
    the React Step went past: where they start, and how many. */
export function skippedBefore(
  steps: TraceStep[],
  index: number,
): { from: number; count: number } | undefined {
  const step = steps[index];
  if (!step || !isReactStep(step.event)) return;
  const from = previousReactStep(steps, index) + 1;
  return index > from ? { from, count: index - from } : undefined;
}
