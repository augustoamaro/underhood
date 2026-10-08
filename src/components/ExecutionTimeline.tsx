import { useState, type CSSProperties } from "react";
import { describeEvent } from "../trace/describeEvent";
import type { Trace } from "../trace/events";
import { Rich } from "./Rich";

/** The colour key doubles as the badge: the current kind is lit. */
const KINDS = [
  ["violet", "store"],
  ["blue", "read & evaluate"],
  ["amber", "update & return"],
  ["green", "output"],
] as const;

export function ExecutionTimeline({
  trace,
  index,
  disabled,
  onSeek,
}: {
  trace: Trace;
  index: number;
  disabled: boolean;
  onSeek: (index: number) => void;
}) {
  const description = describeEvent(trace.steps[index]?.event);
  const progress = trace.steps.length
    ? ((index + 1) / trace.steps.length) * 100
    : 0;
  // The step under the pointer, named at once: the browser's own tooltip
  // takes a second to appear, too long while scrubbing.
  const [hovered, setHovered] = useState<{
    steps: Trace["steps"];
    index: number;
  }>();
  if (hovered && hovered.steps !== trace.steps) setHovered(undefined);
  const hoveredStep =
    hovered?.steps === trace.steps ? trace.steps[hovered.index] : undefined;
  const many = trace.steps.length > 90;
  return (
    <div className="timeline-panel">
      <div className="timeline-head">
        <span className="value-legend" aria-label="Colour key">
          {KINDS.map(([tone, name]) => (
            <span
              key={tone}
              className={`tone-${tone}`}
              data-current={description.tone === tone ? "" : undefined}
            >
              {name}
            </span>
          ))}
        </span>
        <span className="timeline-position">
          {trace.pendingInput ? (
            "Waiting for your answer"
          ) : (
            <>
              step <b>{index + 1}</b> of {trace.steps.length}
            </>
          )}
        </span>
      </div>
      <div
        className="timeline-track"
        role="group"
        aria-label="Execution timeline"
        onPointerLeave={() => setHovered(undefined)}
      >
        {many ? (
          <input
            className={`timeline-slider tone-${description.tone}`}
            style={{ "--progress": `${progress}%` } as CSSProperties}
            type="range"
            aria-label="Seek execution step"
            min={-1}
            max={trace.steps.length - 1}
            value={index}
            disabled={disabled}
            onChange={(e) => onSeek(Number(e.target.value))}
          />
        ) : (
          trace.steps.map((s, i) => {
            const step = describeEvent(s.event);
            return (
              <button
                key={s.event.id}
                className={`timeline-tick tone-${step.tone} ${i <= index ? "tick-played" : ""} ${i === index ? "tick-current" : ""}`}
                aria-label={`Go to step ${i + 1}: ${step.label}`}
                aria-current={i === index ? "step" : undefined}
                disabled={disabled}
                onClick={() => onSeek(i)}
                onPointerEnter={() =>
                  setHovered({ steps: trace.steps, index: i })
                }
                onFocus={() => setHovered({ steps: trace.steps, index: i })}
                onBlur={() => setHovered(undefined)}
              />
            );
          })
        )}
        {hovered && hoveredStep && !many && (
          <div
            className="timeline-tip"
            role="tooltip"
            style={
              {
                "--at": `${((hovered.index + 0.5) / trace.steps.length) * 100}%`,
              } as CSSProperties
            }
          >
            <b>{hovered.index + 1}</b>
            <Rich>{describeEvent(hoveredStep.event).title}</Rich>
          </div>
        )}
      </div>
    </div>
  );
}
