import type { TraceStep, TreeNode } from "./events";
import { PHASES, type Phase } from "./phases";

export type StopState = "done" | "current" | "skipped" | "ahead";
export type RailStop = { phase: Phase; state: StopState; meta?: string };
export type Rail = {
  /** False before the first render: nothing to follow yet. */
  active: boolean;
  /** A step inside the cycle, not after it. */
  live: boolean;
  stops: RailStop[];
};

const rank = (phase: Phase | undefined) =>
  phase === undefined ? -1 : PHASES.indexOf(phase);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const count = (nodes: TreeNode[]): number =>
  nodes.reduce((n, node) => n + 1 + count(node.children), 0);

/** Where the cycle that `at` belongs to begins: a cycle only moves forward
    through the stops, so it begins where they start again. */
function cycleStart(phases: (Phase | undefined)[], at: number) {
  let start = at;
  while (
    start > 0 &&
    phases[start - 1] !== undefined &&
    rank(phases[start - 1]) <= rank(phases[start])
  )
    start--;
  return start;
}

/** The last step of the cycle that `at` belongs to, even past the cursor:
    what React will still do in it. */
export function cycleEnd(phases: (Phase | undefined)[], at: number) {
  let end = at;
  while (
    end + 1 < phases.length &&
    phases[end + 1] !== undefined &&
    rank(phases[end + 1]) >= rank(phases[end])
  )
    end++;
  return end;
}

/**
 * The steps of the cycle the step at `index` shows: up to it while React
 * works, and the whole last cycle while the page waits. None before the
 * first render.
 */
export function cycleOf(
  phases: (Phase | undefined)[],
  index: number,
): { start: number; end: number; live: boolean } | undefined {
  let end = index;
  const live = index >= 0 && phases[index] !== undefined;
  if (!live) {
    end = index - 1;
    while (end >= 0 && phases[end] === undefined) end--;
  }
  if (end < 0) return undefined;
  return { start: cycleStart(phases, end), end, live };
}

/**
 * The six stops for the step at `index`: which are behind, which is now,
 * and what each one counted in this cycle so far. While the page waits, the
 * last cycle stays on the rail, finished.
 */
export function railStops(
  steps: TraceStep[],
  phases: (Phase | undefined)[],
  index: number,
): Rail {
  const found = cycleOf(phases, index);
  if (!found)
    return {
      active: false,
      live: false,
      stops: PHASES.map((phase) => ({ phase, state: "ahead" })),
    };
  const { start, end, live } = found;
  const cycle = steps.slice(start, end + 1).map((s) => s.event);
  const reached = new Set(phases.slice(start, end + 1));
  const current = live ? phases[end] : undefined;
  const of = (...types: string[]) =>
    cycle.filter((e) => types.includes(e.type)).length;
  const meta: Partial<Record<Phase, string>> = {};
  for (const e of cycle) {
    if (e.type === "interaction" && !meta.trigger)
      meta.trigger = `${e.kind === "click" ? "Click" : e.kind === "submit" ? "Submit" : "Input"} on <${e.tag}>`;
    if (e.type === "dequeued" && !meta.trigger)
      meta.trigger = e.queue === "timer" ? "A timer" : "A promise";
    if (e.type === "batch")
      meta.queue =
        e.updates === 1 ? "1 update" : `${e.updates} updates → 1 render`;
    if (e.type === "compare")
      meta.compare = e.first
        ? "All new"
        : e.nodes.length + e.removed.length === 0
          ? "No difference"
          : plural(e.nodes.length + e.removed.length, "difference");
  }
  if (reached.has("render")) {
    const tree = steps[end].state.react?.tree ?? [];
    meta.render = `${of("render")} of ${count(tree)} rendered`;
  }
  if (reached.has("commit"))
    meta.commit = plural(
      of("dom-create", "dom-text", "dom-attribute", "dom-move", "dom-remove"),
      "change",
    );
  if (reached.has("effects")) {
    const ran = of("effect-run");
    const cleaned = of("effect-cleanup");
    meta.effects = [
      ran ? `${plural(ran, "effect")} ran` : "",
      cleaned ? plural(cleaned, "cleanup") : "",
    ]
      .filter(Boolean)
      .join(", ");
  }
  return {
    active: true,
    live,
    stops: PHASES.map((phase) => ({
      phase,
      state:
        phase === current
          ? "current"
          : reached.has(phase)
            ? "done"
            : current !== undefined && rank(phase) < rank(current)
              ? "skipped"
              : !live && rank(phase) < Math.max(...[...reached].map(rank))
                ? "skipped"
                : "ahead",
      ...(meta[phase] ? { meta: meta[phase] } : {}),
    })),
  };
}
