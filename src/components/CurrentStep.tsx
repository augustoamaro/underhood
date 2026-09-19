import { Arrowed } from "./Arrowed";
import { ArrowRight, CircleHelp, Sparkles } from "lucide-react";
import type { ExecutionEvent } from "../trace/events";
import { describeEvent } from "../trace/describeEvent";
import type { Change } from "../trace/changes";
import { useJourney } from "../animation/useJourney";
export function CurrentStep({
  event,
  index,
  changes,
}: {
  event?: ExecutionEvent;
  index: number;
  /** What this step changed, shown once its values have arrived. */
  changes: Change[];
}) {
  const detail = describeEvent(event);
  const journey = useJourney();
  const shown = journey.settled ? changes : [];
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
      <h3 title={detail.title}>
        <Arrowed>{detail.title}</Arrowed>
      </h3>
      <p>
        <Arrowed>{detail.detail}</Arrowed>
      </p>
      {/* Always there, even empty: on a phone it holds its row, so the
        panel keeps one height and the canvas above it never jumps. */}
      <ul
        className="step-changes"
        aria-label="What changed in this step"
        aria-hidden={shown.length === 0}
      >
        {shown.map((change) => (
          <li key={change.text} data-kind={change.kind}>
            <Arrowed>{change.text}</Arrowed>
          </li>
        ))}
      </ul>
      <div className="event-route" hidden={shown.length > 0}>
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
