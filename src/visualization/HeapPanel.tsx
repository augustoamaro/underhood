"use client";
import { Boxes } from "lucide-react";
import { useJourney } from "../animation/useJourney";
import {
  formatValue,
  isReference,
  valueType,
  type HeapObject,
} from "../trace/events";

/** Arrays and objects: the boxes that references point to. */
export function HeapPanel({ heap }: { heap: HeapObject[] }) {
  const journey = useJourney();
  return (
    <section className="panel heap-panel" aria-label="Heap">
      <div className="panel-heading">
        <h2>
          <Boxes size={15} /> Heap
        </h2>
        <span className="count-badge">{heap.length}</span>
      </div>
      <div className="heap-body">
        {heap.length === 0 && (
          <p className="heap-empty">
            Arrays and objects live here. Variables only hold the way to them.
          </p>
        )}
        {heap.map((object) => {
          const born = journey.received(`heap-${object.id}`);
          return (
            <div
              className={`heap-object ${born ? "" : "value-awaiting"}`}
              key={object.id}
              data-anchor={`heap-${object.id}`}
              data-heap-box={object.id}
            >
              <div className="heap-object-title">
                <code>{object.id}</code>
                <span>
                  {object.type}
                  {object.type === "array" && (
                    <span
                      className="heap-length"
                      data-anchor={`heap-${object.id}:length`}
                    >
                      length {object.entries.length}
                    </span>
                  )}
                </span>
              </div>
              {/* An array is a row of numbered cells, read left to right; an
                  object is a list of named entries. The shapes differ because
                  the ideas do. */}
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
                        className={`value-chip value-${valueType(entry.value)} ${arrived ? "" : "value-awaiting"}`}
                        data-anchor={anchor}
                        data-ref-to={
                          isReference(entry.value) ? entry.value.id : undefined
                        }
                      >
                        {arrived ? (
                          formatValue(entry.value)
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
            </div>
          );
        })}
      </div>
    </section>
  );
}
