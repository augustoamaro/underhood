"use client";
import { CardHelp } from "../components/CardHelp";
import { Rich } from "../components/Rich";
import { useEffect, useRef } from "react";
import { ListChecks } from "lucide-react";
import { describeEvent } from "../trace/describeEvent";
import type { TraceStep } from "../trace/events";

/** How many finished steps stay listed; a long run would bury the recent ones. */
const WINDOW = 60;

/** The run so far, in words: what each finished step did, newest at the bottom. */
export function StepsPanel({
  steps,
  index,
  onSeek,
}: {
  steps: TraceStep[];
  index: number;
  onSeek: (index: number) => void;
}) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [index]);
  const first = Math.max(0, index - WINDOW + 1);
  const shown = index < 0 ? [] : steps.slice(first, index + 1);
  return (
    <section className="panel steps-panel" aria-label="Steps so far">
      <div className="panel-heading">
        <h2>
          <ListChecks size={15} /> Steps
        </h2>
        <CardHelp card="Steps">
          Each step you run is written down here, in order.
        </CardHelp>
        <span className="count-badge">{index + 1}</span>
      </div>
      {shown.length === 0 ? (
        <p className="card-empty">no steps yet</p>
      ) : (
        <ol className="steps-list" ref={list}>
          {first > 0 && (
            <li className="steps-earlier">{first} earlier steps</li>
          )}
          {shown.map((step, i) => {
            const at = first + i;
            const detail = describeEvent(step.event);
            return (
              <li key={step.event.id}>
                <button
                  type="button"
                  className={`tone-${detail.tone}`}
                  aria-current={at === index ? "step" : undefined}
                  onClick={() => onSeek(at)}
                  title={`Go to step ${at + 1}`}
                >
                  <span className="steps-number">{at + 1}</span>
                  <span className="steps-what">
                    <Rich>{detail.title}</Rich>
                  </span>
                  <span className="steps-line">{step.event.line}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
