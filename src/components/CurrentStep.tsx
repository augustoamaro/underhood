import { Rich } from "./Rich";
import type { ExecutionEvent } from "../trace/events";
import { describeEvent } from "../trace/describeEvent";
import type { Change } from "../trace/changes";
import { useJourney } from "../animation/useJourney";

/** The current step: the line that ran, then what happened, in one breath. */
export function CurrentStep({
  event,
  source,
  changes,
  interactionLimitReached = false,
}: {
  event?: ExecutionEvent;
  /** The program's own line, as the code card shows it. */
  source?: string;
  /** What this step changed, shown once its values have arrived. */
  changes: Change[];
  interactionLimitReached?: boolean;
}) {
  const detail = interactionLimitReached
    ? {
        ...describeEvent(event),
        title: "This run reached its interaction limit.",
        detail:
          "Reset to record more interactions. Previous and the timeline still let you explore this run.",
        route: ["Browser", "Reset"],
      }
    : describeEvent(event);
  const journey = useJourney();
  const shown = journey.settled ? changes : [];
  const line = event?.line && source !== undefined ? source.trim() : undefined;
  return (
    <section
      className={`current-step tone-${detail.tone}`}
      aria-label="Current step"
      aria-live="polite"
    >
      {/* The line the step is about, numbered as the code card numbers it. */}
      <code className="step-source">
        <span className="step-source-number">
          {line ? event!.line : event ? "–" : "?"}
        </span>
        {line ? (
          <Rich>{`\`${line}\``}</Rich>
        ) : (
          <span className="step-source-none">
            {event ? "end of program" : "not started"}
          </span>
        )}
      </code>
      {/* One paragraph: the title opens it, the explanation follows. */}
      <p className="step-words">
        <b>
          <Rich>{detail.title}</Rich>
        </b>{" "}
        <Rich>{detail.detail}</Rich>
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
            <Rich>{change.text}</Rich>
          </li>
        ))}
      </ul>
      <div className="event-route" hidden={shown.length > 0}>
        <Rich>{detail.route.join(" → ")}</Rich>
      </div>
    </section>
  );
}
