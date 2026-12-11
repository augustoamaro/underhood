"use client";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import type { TraceStep } from "../trace/events";
import { tracePhases } from "../trace/phases";
import { commitHistory, historyAt } from "../trace/commitHistory";
import { ideaSteps, ideasAt } from "../trace/reactIdeas";

/** How tall the tallest bar of the history is, in pixels. */
const BAR = 18;

/**
 * Under the stage: every commit so far as a bar, as tall as the components
 * React called (blue with something new, amber without), and the React
 * ideas the program shows, each lit from the step it first happens.
 */
export function ReactRecap({
  steps,
  index,
  onSeek,
}: {
  steps: TraceStep[];
  index: number;
  onSeek: (index: number) => void;
}) {
  const phases = useMemo(() => tracePhases(steps), [steps]);
  const bars = useMemo(() => commitHistory(steps, phases), [steps, phases]);
  const first = useMemo(() => ideaSteps(steps), [steps]);
  // One scale for the whole trace, so a bar keeps its height as more come.
  const most = Math.max(1, ...bars.map((b) => b.fresh + b.same));
  const history = historyAt(bars, index, steps, phases);
  const ideas = ideasAt(first, index);
  // The idea that just lit stays in view, and so does the latest commit.
  const row = useRef<HTMLUListElement>(null);
  const strip = useRef<HTMLOListElement>(null);
  const reduced = useReducedMotion();
  const latest = ideas.latest?.id;
  useLayoutEffect(() => {
    const list = row.current;
    const chip = list?.querySelector<HTMLElement>("[data-latest]");
    if (!list || !chip) return;
    // The row is the chips' offset parent.
    const left = chip.offsetLeft;
    if (
      left < list.scrollLeft ||
      left + chip.offsetWidth > list.scrollLeft + list.clientWidth
    )
      list.scrollTo({
        left: Math.max(0, left - 24),
        behavior: reduced ? "instant" : "smooth",
      });
  }, [latest, reduced]);
  const reached = history.reached.length;
  useLayoutEffect(() => {
    const list = strip.current;
    if (list) list.scrollLeft = list.scrollWidth;
  }, [reached]);
  // Phones fold both under one toggle, as they do the step's details.
  const [open, setOpen] = useState(false);
  const height = (n: number) => (n ? Math.max(2, (BAR * n) / most) : 0);
  return (
    <section
      className="stage-recap"
      aria-label="History and ideas"
      data-open={open}
    >
      <button
        type="button"
        className="recap-toggle"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        <span>
          {history.reached.length} commits · {ideas.lit} of {ideas.shown.length}{" "}
          ideas
        </span>
        <ChevronDown size={16} aria-hidden />
      </button>
      <div className="recap-history">
        <span className="recap-title">History</span>
        <ol className="history-bars" aria-label="Commits" ref={strip}>
          {history.reached.map((bar, i) => (
            <li key={bar.start}>
              <button
                type="button"
                className="history-bar"
                data-current={i === history.current || undefined}
                aria-label={`Commit ${i + 1}: ${bar.fresh} with something new, ${bar.same} with nothing new. Go to its render.`}
                title={`Commit ${i + 1}: ${bar.fresh} new · ${bar.same} nothing new`}
                onClick={() => onSeek(bar.start)}
                style={
                  {
                    "--fresh": `${height(bar.fresh)}px`,
                    "--same": `${height(bar.same)}px`,
                  } as CSSProperties
                }
              >
                <span className="bar-same" />
                <span className="bar-fresh" />
              </button>
            </li>
          ))}
        </ol>
        <span className="history-summary">{history.summary}</span>
      </div>
      <div className="recap-ideas">
        <span className="recap-title">What you just saw</span>
        {/* One dot per idea the program shows, lit from its first step. */}
        <ul className="idea-row" ref={row} aria-label="React ideas">
          {ideas.shown.map(({ idea, lit }) => (
            <li
              key={idea.id}
              className="idea"
              data-lit={lit || undefined}
              data-latest={ideas.latest === idea || undefined}
              title={`${idea.name}${lit ? "" : " (not yet)"}: ${idea.definition}`}
            >
              <span className="visually-hidden">
                {idea.name}
                {lit ? "" : ", not yet"}
              </span>
            </li>
          ))}
        </ul>
        <span className="idea-count">
          {ideas.lit} of {ideas.shown.length}
        </span>
        <p className="idea-definition" key={ideas.latest?.id ?? "none"}>
          {ideas.latest ? (
            <>
              <b>{ideas.latest.name}.</b> {ideas.latest.definition}
            </>
          ) : (
            "Each idea lights up the moment you watch it happen."
          )}
        </p>
      </div>
    </section>
  );
}
