"use client";
import { Arrowed } from "../components/Arrowed";
import { useLayoutEffect, useRef, useState } from "react";
import { Dust, turnToDust } from "./Dust";
import { useJourney } from "../animation/useJourney";
import { notifyLayout } from "../animation/canvasLayout";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Box, Braces, Database, Link2, LockKeyhole } from "lucide-react";
import {
  isReference,
  formatValue,
  valueLabel,
  valueType,
  type ExecutionEvent,
  type RuntimeState,
} from "../trace/events";

export function MemoryPanel({
  state,
  event,
  speed,
  onExplain,
}: {
  state: RuntimeState;
  event?: ExecutionEvent;
  speed: number;
  onExplain: (variableId: string) => void;
}) {
  const [linked, setLinked] = useState<string>();
  const reduced = useReducedMotion();
  const journey = useJourney();
  const scroll = useRef<HTMLDivElement>(null);
  const total = state.contexts.reduce((n, c) => n + c.variables.length, 0);
  const activeId =
    event && "variableId" in event ? event.variableId : undefined;
  useLayoutEffect(() => {
    const container = scroll.current;
    if (!container || !event) return;
    const target =
      event.type === "function-enter"
        ? [...container.querySelectorAll<HTMLElement>(".function-context")].at(
            -1,
          )
        : activeId
          ? [...container.querySelectorAll<HTMLElement>("[data-anchor]")].find(
              (element) => element.dataset.anchor === `memory-${activeId}`,
            )
          : undefined;
    if (!target) return;
    const box = target.getBoundingClientRect(),
      view = container.getBoundingClientRect();
    // Keep the destination visible before the flight overlay measures its position.
    if (box.bottom > view.bottom - 12)
      container.scrollTop += box.bottom - view.bottom + 12;
    else if (box.top < view.top + 12)
      container.scrollTop -= view.top - box.top + 12;
  }, [event, activeId]);
  // A stored function and the finished scope it keeps alive share a number,
  // and light up together, so the link is seen rather than read.
  const scopeNumber = new Map(
    state.contexts
      .filter((c) => c.kind === "closure")
      .map((c, i) => [c.id, i + 1]),
  );
  return (
    <section
      className="panel memory-panel"
      aria-label="Execution contexts and memory"
      data-testid="memory-panel"
    >
      <div className="panel-heading">
        <h2>
          <Database size={15} /> Execution context{" "}
          <span className="heading-muted">/ memory</span>
        </h2>
        <span className="count-badge">{total}</span>
      </div>
      <div className="memory-scroll" ref={scroll}>
        <AnimatePresence initial={false}>
          {state.contexts.map((context) => (
            <motion.div
              layout={!reduced}
              key={context.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduced ? { opacity: 0 } : turnToDust}
              transition={{ duration: reduced ? 0 : 0.3 / speed }}
              className={`context-card ${context.kind === "function" ? "function-context" : ""} ${context.kind === "closure" ? "closure-context" : ""}`}
              data-linked={linked !== undefined && linked === context.id}
              onPointerEnter={() =>
                scopeNumber.has(context.id) && setLinked(context.id)
              }
              onPointerLeave={() => setLinked(undefined)}
            >
              <Dust />
              <div className="context-title">
                <span>
                  {context.kind === "closure" ? (
                    <Link2 size={13} />
                  ) : context.kind === "function" ? (
                    <Braces size={13} />
                  ) : (
                    <Box size={13} />
                  )}{" "}
                  {context.name}
                  {scopeNumber.has(context.id) && (
                    <span className="scope-link">
                      scope {scopeNumber.get(context.id)}
                    </span>
                  )}
                </span>
                <span className="context-kind">
                  {context.kind === "global"
                    ? "Global scope"
                    : context.kind === "function"
                      ? "Function scope"
                      : context.kind === "closure"
                        ? context.keptAliveBy?.length
                          ? `Finished, kept alive by ${context.keptAliveBy.join(", ")}`
                          : "Finished, still remembered"
                        : "Block scope"}
                </span>
              </div>
              {context.variables.length === 0 ? (
                <div className="memory-empty">
                  <div className="empty-memory-slot">
                    <span>name</span>
                    <span className="empty-value">value</span>
                  </div>
                  <p>Variables will find a home here.</p>
                </div>
              ) : (
                <div className="variables">
                  {/* A row that arrives, moves or leaves carries its arrow
                    to the heap with it: the arrows have to be told. */}
                  <AnimatePresence
                    initial={false}
                    onExitComplete={notifyLayout}
                  >
                    {context.variables.map((variable) => {
                      const changed = activeId === variable.id;
                      const updating = event?.type === "assign" && changed;
                      const arrived = journey.received(`memory-${variable.id}`);
                      const shownValue = arrived
                        ? variable.value
                        : updating
                          ? event.previousValue
                          : undefined;
                      return (
                        <motion.div
                          layout={!reduced}
                          className={`variable-row ${changed ? "variable-active" : ""}`}
                          key={variable.id}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={reduced ? { opacity: 0 } : turnToDust}
                          transition={{ duration: reduced ? 0 : 0.35 / speed }}
                          onAnimationComplete={notifyLayout}
                          onLayoutAnimationComplete={notifyLayout}
                        >
                          <Dust />
                          <span className="variable-kind" title={variable.kind}>
                            {variable.kind === "const" ? (
                              <LockKeyhole size={12} />
                            ) : variable.kind === "function" ? (
                              "ƒ"
                            ) : variable.kind === "parameter" ? (
                              "arg"
                            ) : variable.kind === "var" ? (
                              "var"
                            ) : (
                              "let"
                            )}
                          </span>
                          <code className="variable-name">{variable.name}</code>
                          <span className="variable-connector" />
                          {updating && arrived && (
                            <motion.span
                              className="previous-value"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                            >
                              <Arrowed>
                                {formatValue(event.previousValue)}
                              </Arrowed>{" "}
                              <Arrowed>→</Arrowed>
                            </motion.span>
                          )}
                          <motion.div
                            className={`value-chip value-${variable.kind === "function" ? "function" : valueType(variable.value, state.heap)} ${!arrived ? "value-awaiting" : ""}`}
                            data-anchor={`memory-${variable.id}`}
                            data-ref-to={
                              isReference(variable.value)
                                ? variable.value.id
                                : undefined
                            }
                            role="button"
                            tabIndex={0}
                            title="Where did this value come from?"
                            onClick={() => onExplain(variable.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") onExplain(variable.id);
                            }}
                            animate={
                              changed && arrived && !reduced
                                ? { scale: [1, 1, 1.12, 1] }
                                : { scale: 1 }
                            }
                            transition={{
                              duration: 0.9 / speed,
                              times: [0, 0.5, 0.8, 1],
                            }}
                            key={`${variable.id}-${arrived}-$<Arrowed>{formatValue(variable.value)}</Arrowed>`}
                            data-delivered={arrived}
                          >
                            <span>
                              {!arrived && !updating ? (
                                <span className="empty-slot">···</span>
                              ) : (
                                <Arrowed>{formatValue(shownValue)}</Arrowed>
                              )}
                            </span>
                          </motion.div>
                          {variable.scopeId &&
                          scopeNumber.has(variable.scopeId) ? (
                            <span
                              className="variable-type scope-link"
                              data-linked={linked === variable.scopeId}
                              title="This function remembers that scope"
                              onPointerEnter={() => setLinked(variable.scopeId)}
                              onPointerLeave={() => setLinked(undefined)}
                            >
                              scope {scopeNumber.get(variable.scopeId)}
                            </span>
                          ) : (
                            <span className="variable-type">
                              {variable.kind === "function"
                                ? "function"
                                : valueLabel(variable.value, state.heap)}
                            </span>
                          )}
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="panel-note">
        <span className="mini-dot violet-dot" /> A name stays put. Its value can
        change.
      </div>
    </section>
  );
}
