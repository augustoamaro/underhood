import type { TraceStep } from "./events";
import type { Phase } from "./phases";
import { componentMap, type ComponentMap } from "./componentMap";
import { cycleEnd, cycleOf } from "./railStops";

/** One commit of the trace, as a bar of the history. */
export type CommitBar = {
  /** The step its Render starts at: where a click on the bar goes. */
  start: number;
  /** The components React called that had something new. */
  fresh: number;
  /** The ones it called with nothing new. */
  same: number;
};

/** How many components React called, with and without something new. */
export function counts(map: ComponentMap) {
  let fresh = 0;
  let same = 0;
  for (const entry of map.entries.values())
    if (entry.status === "same") same++;
    else if (
      entry.status === "mount" ||
      entry.status === "state" ||
      entry.status === "props"
    )
      fresh++;
  return { fresh, same };
}

/** Every commit of the trace, in order: each cycle that reached Compare. */
export function commitHistory(
  steps: TraceStep[],
  phases: (Phase | undefined)[],
): CommitBar[] {
  const bars: CommitBar[] = [];
  steps.forEach(({ event }, i) => {
    if (event.type !== "compare") return;
    const cycle = cycleOf(phases, i);
    if (!cycle) return;
    let start = cycle.start;
    for (let j = cycle.start; j <= i; j++)
      if (steps[j].event.type === "render") {
        start = j;
        break;
      }
    // What React did to each component, once the whole cycle is done.
    bars.push({
      start,
      ...counts(componentMap(steps, phases, cycleEnd(phases, i))),
    });
  });
  return bars;
}

/** The history up to the step: the commits it has reached, and which one
    it is in (or has just finished). The one React is still rendering grows
    as it calls each component. */
export function historyAt(
  bars: CommitBar[],
  index: number,
  steps?: TraceStep[],
  phases?: (Phase | undefined)[],
) {
  const reached = bars.filter((bar) => bar.start <= index);
  const cycle = phases && cycleOf(phases, index);
  const last = reached.at(-1);
  if (steps && phases && cycle?.live && last && last.start >= cycle.start)
    reached[reached.length - 1] = {
      start: last.start,
      ...counts(componentMap(steps, phases, index)),
    };
  const called = reached.reduce((n, b) => n + b.fresh + b.same, 0);
  const same = reached.reduce((n, b) => n + b.same, 0);
  const plural = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? "" : "s"}`;
  return {
    reached,
    current: reached.length - 1,
    summary: reached.length
      ? `${plural(reached.length, "commit")}. React called ${plural(called, "component")}, ${same} with nothing new.`
      : "No commit yet.",
  };
}
