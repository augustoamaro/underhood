"use client";
import { CardHelp } from "../components/CardHelp";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Timer } from "lucide-react";
import { notifyLayout } from "../animation/canvasLayout";
import type { RuntimeState } from "../trace/events";

/**
 * What is waiting, and who goes first. Microtasks always run before timers,
 * and the clock only moves when there is nothing left to run.
 */
export function EventLoopPanel({ clock }: { clock: RuntimeState["clock"] }) {
  const reduced = useReducedMotion();
  const waiting = clock.microtasks.length + clock.timers.length;
  const queue = (
    kind: "microtask" | "timer",
    title: string,
    items: RuntimeState["clock"]["microtasks"],
    empty: string,
  ) => (
    <div className="loop-queue" data-queue={kind}>
      <div className="loop-queue-title">
        <span>{title}</span>
        <span className="count-badge">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="loop-queue-empty">{empty}</p>
      ) : (
        <ul>
          <AnimatePresence initial={false} onExitComplete={notifyLayout}>
            {items.map((item, i) => (
              <motion.li
                key={item.id}
                layout={!reduced}
                onLayoutAnimationComplete={notifyLayout}
                initial={reduced ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, x: 14 }}
                data-next={i === 0}
              >
                <code>{item.label}</code>
                {item.due !== undefined && (
                  <span className="loop-due">at {item.due} ms</span>
                )}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
  return (
    <section className="panel loop-panel" aria-label="Event loop">
      <div className="panel-heading">
        <h2>
          <Timer size={15} /> Event loop
        </h2>
        <CardHelp card="Event loop">
          What a settled promise lines up waits in Microtasks; what setTimeout
          leaves for later waits in Timers.
        </CardHelp>
        <span className="loop-clock">
          <b>{clock.now}</b> ms
        </span>
      </div>
      <div className="loop-body">
        {queue("microtask", "Microtasks", clock.microtasks, "empty")}
        {queue("timer", "Timers", clock.timers, "empty")}
      </div>
      <p className="panel-note">
        {waiting === 0
          ? "Nothing is waiting. The clock stays where it is."
          : "Microtasks leave in the order they came, all before the first timer."}
      </p>
    </section>
  );
}
