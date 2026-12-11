import { useId, useLayoutEffect, useRef, useState } from "react";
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
  skipped,
  onShowSkipped,
}: {
  event?: ExecutionEvent;
  /** The program's own line, as the code card shows it. */
  source?: string;
  /** What this step changed, shown once its values have arrived. */
  changes: Change[];
  interactionLimitReached?: boolean;
  /** React steps: how many JavaScript steps Step went past to arrive here. */
  skipped?: number;
  onShowSkipped?: () => void;
}) {
  const detail = interactionLimitReached
    ? {
        ...describeEvent(event),
        title: "This run reached its interaction limit.",
        detail:
          "Reset to record more interactions. Back and the timeline still let you explore this run.",
        route: ["Browser", "Reset"],
      }
    : describeEvent(event);
  const journey = useJourney();
  const shown = journey.settled ? changes : [];
  const line = event?.line && source !== undefined ? source.trim() : undefined;
  // Two lines keep the canvas still; the rest opens over it, upwards, and
  // closes by itself when the step changes.
  const text = `${detail.title} ${detail.detail}`;
  const words = useRef<HTMLParagraphElement>(null);
  const [clipped, setClipped] = useState(false);
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = clipped && openFor === text;
  const wholeId = useId();
  // Measured before paint, so the button is there with the words; a resize
  // that changes the fit measures again.
  useLayoutEffect(() => {
    const paragraph = words.current;
    if (!paragraph) return;
    const measure = () =>
      setClipped(paragraph.scrollHeight > paragraph.clientHeight + 1);
    measure();
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(measure);
    observer?.observe(paragraph);
    return () => observer?.disconnect();
  }, [text]);
  const said = (
    <>
      <b>
        <Rich>{detail.title}</Rich>
      </b>{" "}
      <Rich>{detail.detail}</Rich>
    </>
  );
  return (
    <section
      className={`current-step tone-${detail.tone}`}
      aria-label="Current step"
      aria-live="polite"
    >
      <div className="step-head">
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
        {!!skipped && (
          <span className="step-skipped">
            {skipped === 1
              ? "1 JavaScript step"
              : `${skipped} JavaScript steps`}
            <span className="step-skipped-where"> before this one</span>
            <button type="button" onClick={onShowSkipped}>
              Show
            </button>
          </span>
        )}
      </div>
      {/* One paragraph: the title opens it, the explanation follows. */}
      <div
        className="step-words-box"
        data-open={open}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            setOpenFor(null);
          }
        }}
      >
        <p className="step-words" ref={words}>
          {said}
        </p>
        <div className="step-words-whole" id={wholeId} hidden={!open}>
          <p>{said}</p>
        </div>
        {clipped && (
          <button
            type="button"
            className="step-words-more"
            aria-expanded={open}
            aria-controls={wholeId}
            onClick={() => setOpenFor(open ? null : text)}
          >
            {open ? "Less" : "More"}
          </button>
        )}
      </div>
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
