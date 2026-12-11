"use client";
import { CardHelp } from "../components/CardHelp";
import { Arrowed } from "../components/Arrowed";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Boxes } from "lucide-react";
import { Dust, turnToDust } from "./Dust";
import { useJourney } from "../animation/useJourney";
import { notifyLayout } from "../animation/canvasLayout";
import {
  formatValue,
  isCollection,
  isReference,
  valueType,
  type HeapObject,
  type Value,
} from "../trace/events";

/** Arrays and objects: the boxes that references point to. */
export function HeapPanel({
  heap,
  cited,
}: {
  heap: HeapObject[];
  /** The boxes the step's words cite. */
  cited?: Set<string>;
}) {
  const journey = useJourney();
  const reduced = useReducedMotion();
  /** Where this step's values land: those keep their box; the rest read as
   * text, so the one that just changed is the one that stands out. */
  const landing = new Set(journey.transfers.map((t) => t.to));
  const lands = (anchor: string) =>
    landing.has(anchor) ? "value-landing" : "";
  /** A value in a box: shown once it has arrived, with the arrow it holds. */
  const chip = (anchor: string, value: Value) => {
    const arrived = journey.received(anchor);
    return (
      <div
        className={`value-chip value-${valueType(value)} ${arrived ? "" : "value-awaiting"} ${lands(anchor)}`}
        data-anchor={anchor}
        data-ref-to={isReference(value) ? value.id : undefined}
      >
        {arrived ? (
          <Arrowed>{formatValue(value)}</Arrowed>
        ) : (
          <span className="empty-slot">···</span>
        )}
      </div>
    );
  };
  return (
    <section className="panel heap-panel" aria-label="Heap">
      <div className="panel-heading">
        <h2>
          <Boxes size={15} /> Heap
        </h2>
        <CardHelp card="Heap">
          Arrays and objects live here. Variables only hold the way to them.
        </CardHelp>
        <span className="count-badge">{heap.length}</span>
      </div>
      <div className="heap-body">
        {heap.length === 0 && <p className="card-empty">empty</p>}
        {/* A box that leaves, or grows, moves the ones below it without
          resizing the card: the arrows into them have to be told. */}
        <AnimatePresence initial={false} onExitComplete={notifyLayout}>
          {heap.map((object) => {
            const born = journey.received(`heap-${object.id}`);
            return (
              <motion.div
                layout={!reduced}
                onLayoutAnimationComplete={notifyLayout}
                exit={reduced ? { opacity: 0 } : turnToDust}
                className={`heap-object ${born ? "" : "value-awaiting"}`}
                key={object.id}
                data-anchor={`heap-${object.id}`}
                data-heap-box={object.id}
                data-cited={cited?.has(object.id) || undefined}
              >
                <Dust />
                <div className="heap-object-title">
                  <code>{object.id}</code>
                  <span>
                    {object.className ?? object.type}
                    {object.type === "array" && (
                      <span
                        className="heap-length"
                        data-anchor={`heap-${object.id}:length`}
                      >
                        length {object.entries.length}
                      </span>
                    )}
                    {isCollection(object.type) && (
                      <span
                        className="heap-length"
                        data-anchor={`heap-${object.id}:size`}
                      >
                        size {object.entries.length}
                      </span>
                    )}
                  </span>
                </div>
                {/* A map is a list of key ⇒ value rows, a set a handful of
                  values with no index: neither has positions. */}
                {object.type === "map" && (
                  <div className="heap-map-rows">
                    {object.entries.map((entry) => (
                      <div className="heap-map-row" key={entry.key}>
                        {chip(
                          `heap-${object.id}:${entry.key}:key`,
                          entry.entryKey,
                        )}
                        <span className="heap-map-arrow">=&gt;</span>
                        {chip(`heap-${object.id}:${entry.key}`, entry.value)}
                      </div>
                    ))}
                    {object.entries.length === 0 && (
                      <span className="heap-none">empty</span>
                    )}
                  </div>
                )}
                {object.type === "set" && (
                  <div className="heap-set-cells">
                    {object.entries.map((entry) => (
                      <div className="heap-entry" key={entry.key}>
                        {chip(`heap-${object.id}:${entry.key}`, entry.value)}
                      </div>
                    ))}
                    {object.entries.length === 0 && (
                      <span className="heap-none">empty</span>
                    )}
                  </div>
                )}
                {/* An array is a row of numbered cells, read left to right; an
                  object is a list of named entries. The shapes differ because
                  the ideas do. */}
                {!isCollection(object.type) && (
                  <div
                    className={
                      object.type === "array" ? "heap-cells" : "heap-entries"
                    }
                  >
                    {object.entries.map((entry) => {
                      const anchor = `heap-${object.id}:${entry.key}`;
                      const arrived = journey.received(anchor);
                      return (
                        <div className="heap-entry" key={entry.key}>
                          <code className="heap-key">{entry.key}</code>
                          {object.type === "object" && (
                            <span className="variable-connector" />
                          )}
                          <div
                            className={`value-chip value-${valueType(entry.value)} ${arrived ? "" : "value-awaiting"} ${lands(anchor)}`}
                            data-anchor={anchor}
                            data-ref-to={
                              isReference(entry.value)
                                ? entry.value.id
                                : undefined
                            }
                          >
                            {arrived ? (
                              <Arrowed>{formatValue(entry.value)}</Arrowed>
                            ) : (
                              <span className="empty-slot">···</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {object.type === "array" && object.entries.length === 0 && (
                      <span className="heap-none">empty</span>
                    )}
                  </div>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </section>
  );
}
