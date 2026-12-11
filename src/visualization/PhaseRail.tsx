"use client";
import { useMemo, type CSSProperties } from "react";
import {
  GitCompareArrows,
  Layers,
  MousePointerClick,
  PenLine,
  SquareFunction,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { TraceStep } from "../trace/events";
import { PHASES, tracePhases, type Phase } from "../trace/phases";
import { railStops } from "../trace/railStops";

const STOPS: Record<Phase, { name: string; icon: LucideIcon }> = {
  trigger: { name: "Trigger", icon: MousePointerClick },
  queue: { name: "Queue", icon: Layers },
  render: { name: "Render", icon: SquareFunction },
  compare: { name: "Compare", icon: GitCompareArrows },
  commit: { name: "Commit", icon: PenLine },
  effects: { name: "Effects", icon: Zap },
};

/**
 * What React is doing: the six stops every commit goes through, the one the
 * step is at, and what each counted in this cycle so far.
 */
export function PhaseRail({
  steps,
  index,
}: {
  steps: TraceStep[];
  index: number;
}) {
  const phases = useMemo(() => tracePhases(steps), [steps]);
  const rail = railStops(steps, phases, index);
  const last = rail.stops.findLastIndex(
    (s) => s.state === "current" || s.state === "done",
  );
  const now = rail.stops.find((s) => s.state === "current");
  return (
    <div className="phase-rail-wrap">
      <ol
        className="phase-rail"
        aria-label="What React is doing"
        data-active={rail.active}
        data-tone={rail.stops[last]?.phase}
        style={
          {
            "--rail-fill": last > 0 ? last / (PHASES.length - 1) : 0,
          } as CSSProperties
        }
      >
        {rail.stops.map((stop) => {
          const { name, icon: Icon } = STOPS[stop.phase];
          return (
            <li
              key={stop.phase}
              className="rail-stop"
              data-phase={stop.phase}
              data-state={stop.state}
              aria-current={stop.state === "current" ? "step" : undefined}
            >
              <span
                className="rail-dot"
                key={stop.state === "current" ? index : stop.state}
              >
                <Icon size={14} aria-hidden />
              </span>
              <span className="rail-name">{name}</span>
              <span className="rail-meta">{stop.meta ?? ""}</span>
            </li>
          );
        })}
      </ol>
      {/* Phones keep the dots; the stop the step is at is named below. */}
      {now && (
        <p className="rail-now" data-phase={now.phase} aria-hidden>
          <b>{STOPS[now.phase].name}</b>
          {now.meta ? ` · ${now.meta}` : ""}
        </p>
      )}
    </div>
  );
}
