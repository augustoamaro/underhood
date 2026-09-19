"use client";
import { Fragment } from "react";
import { ArrowDown } from "lucide-react";
import { useJourney } from "../animation/useJourney";
import { formatValue, type ExecutionEvent } from "../trace/events";

export function TemplateAssembly({
  event,
}: {
  event: Extract<ExecutionEvent, { type: "interpolate" }>;
}) {
  const journey = useJourney();
  return (
    <>
      <span className="expression-source">
        Template string · insert values into text
      </span>
      <div className="template-assembly">
        <span className="template-fixed">{event.segments[0]}</span>
        {event.operands.map((operand, i) => (
          <Fragment key={i}>
            <span className="template-insertion">
              <span className="operand-label">{operand.label}</span>
              <code
                className={`operand-token ${journey.received(`operand-${i}`) ? "" : "value-awaiting"}`}
                data-anchor={`operand-${i}`}
                data-delivered={journey.received(`operand-${i}`)}
              >
                {journey.received(`operand-${i}`)
                  ? String(operand.value)
                  : "···"}
              </code>
            </span>
            <span className="template-fixed">{event.segments[i + 1]}</span>
          </Fragment>
        ))}
      </div>
      <ArrowDown className="evaluation-arrow" size={18} />
      <div className="evaluation-result template-result tone-green">
        {journey.settled ? (
          formatValue(event.value)
        ) : (
          <span className="pending-result">Waiting for inserted values…</span>
        )}
      </div>
      <span className="evaluation-hint">
        The result is one string, ready to use.
      </span>
    </>
  );
}
