"use client";
import { useJourney } from "../animation/useJourney";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowDown, Layers } from "lucide-react";
import type { StackFrame } from "../trace/events";
export function CallStack({
  frames,
  speed,
}: {
  frames: StackFrame[];
  speed: number;
}) {
  const reduced = useReducedMotion();
  const journey = useJourney();
  return (
    <section
      className="panel stack-panel"
      aria-label="Call stack"
      data-testid="call-stack"
    >
      <div className="panel-heading">
        <h2>
          <Layers size={15} /> Call stack
        </h2>
        <span className="count-badge">{frames.length}</span>
      </div>
      <div className="stack-body">
        <div className="stack-direction">
          <ArrowDown size={12} />
          <span>Last in, first out</span>
        </div>
        <div className="stack-frames">
          <AnimatePresence initial={false}>
            {[...frames].reverse().map((frame, index) => (
              <motion.div
                className={`stack-frame ${index === 0 ? "stack-top" : ""} ${frame.id === "global" ? "global-frame" : ""}`}
                data-anchor={`stack-${frame.id}`}
                key={frame.id}
                layout={!reduced}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ x: 90, opacity: 0, height: 0, marginBottom: 0 }}
                transition={{ duration: reduced ? 0 : 0.45 / speed }}
              >
                <span className="frame-glyph">
                  {frame.id === "global" ? "◇" : "ƒ"}
                </span>
                <code data-delivered={journey.received(`stack-${frame.id}`)}>
                  {journey.received(`stack-${frame.id}`)
                    ? frame.label
                    : "Frame reserved…"}
                </code>
                {index === 0 && <span className="frame-active">active</span>}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <div className="stack-floor" />
      </div>
      <div className="panel-note">
        {frames.length > 1
          ? "The caller waits below."
          : "The starting point of your program."}
      </div>
    </section>
  );
}
