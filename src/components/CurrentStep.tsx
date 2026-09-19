import { ArrowRight, CircleHelp, Sparkles } from "lucide-react";
import type { ExecutionEvent } from "../trace/events";
import { describeEvent } from "../trace/describeEvent";
export function CurrentStep({
  event,
  index,
}: {
  event?: ExecutionEvent;
  index: number;
}) {
  const detail = describeEvent(event);
  return (
    <section
      className={`current-step tone-${detail.tone}`}
      aria-label="Current step"
      aria-live="polite"
    >
      <div className="current-step-top">
        <span>
          {event ? <Sparkles size={14} /> : <CircleHelp size={14} />}{" "}
          {event ? "Current step" : "Start here"}
        </span>
        <span>
          {event
            ? `Step ${String(index + 1).padStart(2, "0")}`
            : "One event at a time"}
        </span>
      </div>
      <h3>{detail.title}</h3>
      <p>{detail.detail}</p>
      <div className="event-route">
        {detail.route.map((item, i) => (
          <span key={i}>
            {i > 0 && <ArrowRight size={12} />}
            <span
              className={
                i === detail.route.length - 1 ? "route-destination" : ""
              }
            >
              {item}
            </span>
          </span>
        ))}
      </div>
    </section>
  );
}
