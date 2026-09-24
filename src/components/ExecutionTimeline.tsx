import type { CSSProperties, ReactNode } from "react";
import { GitBranch } from "lucide-react";
import { describeEvent } from "../trace/describeEvent";
import type { Trace } from "../trace/events";

export function ExecutionTimeline({
  trace,
  index,
  disabled,
  onSeek,
  legend,
}: {
  trace: Trace;
  index: number;
  disabled: boolean;
  onSeek: (index: number) => void;
  /** The timeline's marks use these colours, so the key lives beside it. */
  legend?: ReactNode;
}) {
  const description = describeEvent(trace.steps[index]?.event);
  const progress = trace.steps.length
    ? ((index + 1) / trace.steps.length) * 100
    : 0;
  return (
    <div className="timeline-panel">
      <div className="timeline-label">
        <GitBranch size={14} />
        <span>Execution timeline</span>
        <span className={`event-badge tone-${description.tone}`}>
          {description.label}
        </span>
        <span className="timeline-hint">
          {trace.pendingInput
            ? "More steps after your response."
            : "Every mark is a moment."}
        </span>
      </div>
      <div className="timeline-controls">
        {legend}
        <span className="timeline-percent">
          {trace.pendingInput ? "Awaiting input" : `${Math.round(progress)}%`}
        </span>
      </div>
      <div
        className="timeline-track"
        role="group"
        aria-label="Execution timeline"
      >
        {trace.steps.length > 90 ? (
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
          trace.steps.map((s, i) => (
            <button
              key={s.event.id}
              className={`timeline-tick tone-${describeEvent(s.event).tone} ${i <= index ? "tick-played" : ""} ${i === index ? "tick-current" : ""}`}
              aria-label={`Go to step ${i + 1}: ${describeEvent(s.event).label}`}
              aria-current={i === index ? "step" : undefined}
              title={`${i + 1}. ${describeEvent(s.event).title}`}
              disabled={disabled}
              onClick={() => onSeek(i)}
            />
          ))
        )}
      </div>
    </div>
  );
}
