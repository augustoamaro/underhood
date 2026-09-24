"use client";
import { Arrowed } from "../components/Arrowed";
import { useJourney } from "../animation/useJourney";
import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ChevronRight,
  CircleX,
  Info,
  Terminal,
  TriangleAlert,
} from "lucide-react";

// The browser's own marks: an error, a warning, a note.
const levelIcons = { error: CircleX, warn: TriangleAlert, info: Info };
import { formatValue, type ConsoleEntry } from "../trace/events";
export function ConsolePanel({
  entries,
  speed,
}: {
  entries: ConsoleEntry[];
  speed: number;
}) {
  const reduced = useReducedMotion();
  const journey = useJourney();
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    content.current?.scrollTo({
      top: content.current.scrollHeight,
      behavior: reduced ? "instant" : "smooth",
    });
  }, [entries.length, reduced]);
  return (
    <section
      className="panel console-panel"
      aria-label="Console output"
      data-testid="console-panel"
    >
      <div className="panel-heading">
        <h2>
          <Terminal size={15} /> Console
        </h2>
        <span className="count-badge">{entries.length}</span>
      </div>
      <div
        className="console-content"
        ref={content}
        role="log"
        aria-live="polite"
      >
        {entries.length === 0 && (
          <div className="console-empty">
            <Terminal size={26} strokeWidth={1.3} />
            <p>Quiet, for now.</p>
            <span>Logs will appear here.</span>
          </div>
        )}
        <AnimatePresence initial={false}>
          {entries.map((entry, i) => (
            <motion.div
              className="console-entry"
              key={entry.id}
              data-entry={entry.id}
              data-level={entry.level}
              layout={!reduced}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ x: 25, opacity: 0 }}
              transition={{ duration: reduced ? 0 : 0.4 / speed }}
            >
              <span className="console-index">{i + 1}</span>
              {entry.level ? (
                (() => {
                  const Icon = levelIcons[entry.level];
                  return <Icon size={13} aria-label={entry.level} />;
                })()
              ) : (
                <ChevronRight size={13} />
              )}
              <code>
                {entry.values.map((value, index) => (
                  <span
                    className={`console-output-value ${!journey.received(`console-${entry.id}-${index}`) ? "value-awaiting" : ""}`}
                    data-anchor={`console-${entry.id}-${index}`}
                    data-delivered={journey.received(
                      `console-${entry.id}-${index}`,
                    )}
                    key={index}
                  >
                    {journey.received(`console-${entry.id}-${index}`) ? (
                      typeof value === "string" ? (
                        value
                      ) : (
                        <Arrowed>
                          {entry.previews?.[index] ?? formatValue(value)}
                        </Arrowed>
                      )
                    ) : (
                      "···"
                    )}{" "}
                  </span>
                ))}
              </code>
              <span className="console-line">L{entry.line}</span>
            </motion.div>
          ))}
        </AnimatePresence>
        {entries.length > 0 && (
          <div className="console-prompt">
            <ChevronRight size={13} />
            <span />
          </div>
        )}
      </div>
      <div className="panel-note">Output stays until you go back or reset.</div>
    </section>
  );
}
