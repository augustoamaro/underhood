"use client";
import { Arrowed } from "../components/Arrowed";
import type { CSSProperties } from "react";
import { useJourney } from "../animation/useJourney";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowDown,
  ArrowRight,
  CornerUpLeft,
  GitBranch,
  OctagonX,
  RotateCcw,
  Workflow,
} from "lucide-react";
import {
  entryLabel,
  formatValue,
  type ExecutionEvent,
  type LoopKind,
} from "../trace/events";
import { describeEvent } from "../trace/describeEvent";
import { TemplateAssembly } from "./TemplateAssembly";

type LoopEvent = Extract<
  ExecutionEvent,
  {
    type:
      | "loop-initialize"
      | "loop-body-enter"
      | "loop-update"
      | "loop-back"
      | "loop-break"
      | "loop-continue"
      | "loop-exit";
  }
>;
export function ExecutionFlow({
  event,
  loop,
  loopKind,
  speed,
}: {
  event?: ExecutionEvent;
  loop?: ExecutionEvent;
  loopKind?: LoopKind;
  speed: number;
}) {
  const reduced = useReducedMotion();
  const journey = useJourney();
  const description = describeEvent(event);
  const isExpression =
    event?.type === "condition" || event?.type === "evaluate";
  const isUpdate =
    event?.type === "assign" &&
    (event.operator === "++" || event.operator === "--");
  const registers = journey.transfers.filter(
    (t) => t.fromArea === "evaluation" && t.from !== "evaluation-after",
  );
  const value =
    event &&
    ("value" in event
      ? event.value
      : event.type === "condition"
        ? event.result
        : undefined);
  const loopStage =
    loop?.type === "condition" || loop?.type === "loop-back"
      ? "Condition"
      : loop?.type === "loop-body-enter" ||
          loop?.type === "loop-break" ||
          loop?.type === "loop-continue"
        ? "Body"
        : loop?.type === "loop-update"
          ? "Update"
          : loop?.type === "loop-initialize"
            ? "Initialize"
            : loop?.type === "loop-exit"
              ? "Exit"
              : "";
  const goingBack = loop?.type === "loop-back";
  const cycleStart = loopKind === "for" ? 1 : 0;
  const iteration =
    loop && "iteration" in loop && loop.iteration > 0
      ? loop.iteration
      : undefined;
  const stageList =
    loopKind === "for"
      ? ["Initialize", "Condition", "Body", "Update"]
      : loopKind === "for-of"
        ? ["Next entry", "Body", "Repeat"]
        : loopKind === "for-in"
          ? ["Next key", "Body", "Repeat"]
          : loopKind === "do-while"
            ? ["Body", "Condition", "Repeat"]
            : ["Condition", "Body", "Repeat"];
  return (
    <section
      className="panel evaluation-panel"
      aria-label="Expression evaluator"
    >
      <div className="panel-heading">
        <h2>
          <Workflow size={15} /> Expression lab
        </h2>
        <span className="subtle-label">Live evaluation</span>
      </div>
      {registers.length > 0 && (
        <div className="value-registers">
          <span className="register-heading">
            Values ready to use <span>saved copies</span>
          </span>
          <div className="register-cells">
            {registers.map((t) => (
              <div className="register-cell" key={t.from}>
                <span>{t.fromLabel}</span>
                <code data-anchor={t.from}>
                  <Arrowed>{formatValue(t.value)}</Arrowed>
                </code>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="evaluation-stage">
        <motion.div
          key={event?.id ?? "ready"}
          className="evaluation-content"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 / speed }}
        >
          {!event ? (
            <>
              <div className="waiting-expression">
                <span className="operand-placeholder">a</span>
                <span className="operator-placeholder">+</span>
                <span className="operand-placeholder">b</span>
                <ArrowRight size={19} />
                <span className="result-placeholder">?</span>
              </div>
              <p>See expressions come together.</p>
              <span className="evaluation-hint">
                Values in. Understanding out.
              </span>
            </>
          ) : event.type === "interpolate" ? (
            <TemplateAssembly event={event} />
          ) : event.type === "input-response" ? (
            <>
              <span className="expression-source">
                prompt() returns {event.value === null ? "null" : "a string"}
              </span>
              <code
                className="big-value tone-blue"
                data-anchor="evaluation-input"
              >
                {journey.received("evaluation-input")
                  ? formatValue(event.value)
                  : "···"}
              </code>
              <span className="evaluation-hint">
                {event.value === null
                  ? "Cancel returns null."
                  : "Digits are still text until converted with Number()."}
              </span>
            </>
          ) : isExpression ? (
            <>
              <div className="expression-source">{event.expression}</div>
              <div className="operands">
                {event.operands.map((operand, i) => (
                  <div className="operand-group" key={i}>
                    <span className="operand-label">{operand.label}</span>
                    <motion.span
                      data-anchor={`operand-${i}`}
                      className={`operand-token ${!journey.received(`operand-${i}`) ? "value-awaiting" : ""}`}
                      data-delivered={journey.received(`operand-${i}`)}
                      initial={{ scale: reduced ? 1 : 0.85 }}
                      animate={{ scale: 1 }}
                    >
                      {journey.received(`operand-${i}`)
                        ? formatValue(operand.value)
                        : "···"}
                    </motion.span>
                  </div>
                ))}
              </div>
              <div className="resolved-expression">
                {journey.delivered === journey.transfers.length
                  ? event.resolved
                  : "Collecting operands…"}
              </div>
              <ArrowDown size={17} className="evaluation-arrow" />
              <motion.div
                className={`evaluation-result tone-${event.type === "condition" ? (event.result ? "green" : "rose") : "blue"}`}
                initial={{ scale: reduced ? 1 : 0.8 }}
                animate={{ scale: 1 }}
                transition={{ delay: reduced ? 0 : 0.3 / speed }}
              >
                {journey.settled ? (
                  event.type === "condition" ? (
                    String(event.result)
                  ) : (
                    formatValue(event.value)
                  )
                ) : (
                  <span className="pending-result">
                    {journey.phase === "resolve"
                      ? "Evaluating…"
                      : "Waiting for values"}
                  </span>
                )}
              </motion.div>
            </>
          ) : event.type === "read" ||
            event.type === "property-read" ||
            event.type === "lookup" ? (
            <>
              <span className="expression-source">
                {event.type === "read"
                  ? "Reading from memory"
                  : event.type === "lookup"
                    ? "Looking up by key"
                    : "Reading from the heap"}
              </span>
              <div className="read-expression">
                <span className="read-name">
                  {event.type === "read"
                    ? event.name
                    : event.type === "lookup"
                      ? `${event.objectId}.${event.method}(${formatValue(event.entryKey)})`
                      : entryLabel(event.objectId, event.key, event.collection)}
                </span>
                <ArrowRight size={23} />
                <span
                  data-anchor="evaluation-read"
                  className={`big-value tone-blue ${!journey.received("evaluation-read") ? "value-awaiting" : ""}`}
                >
                  {journey.received("evaluation-read")
                    ? formatValue(event.value)
                    : "···"}
                </span>
              </div>
              <span className="evaluation-hint">
                A copy of the value is ready to use.
              </span>
            </>
          ) : event.type === "assign" ? (
            <>
              <span className="expression-source">
                {event.name}{" "}
                {isUpdate
                  ? event.operator === "++"
                    ? "+ 1"
                    : "− 1"
                  : "← new value"}
              </span>
              <div className="update-expression">
                <span className="old-big-value" data-anchor="evaluation-before">
                  {journey.received("evaluation-before")
                    ? formatValue(event.previousValue)
                    : "···"}
                </span>
                <ArrowRight size={26} />
                <span
                  className="big-value tone-amber"
                  data-anchor={isUpdate ? "evaluation-after" : undefined}
                >
                  {(
                    isUpdate
                      ? journey.delivered > 0
                      : journey.received(`memory-${event.variableId}`)
                  )
                    ? formatValue(event.value)
                    : "···"}
                </span>
              </div>
              <span className="evaluation-hint">Same variable. New value.</span>
            </>
          ) : event.type === "function-enter" ? (
            <>
              <span className="expression-source">
                {event.name}() parameters
              </span>
              <div className="parameter-preview">
                {event.params.map((p) => (
                  <span key={p.name}>
                    <code>{p.name}</code>
                    <ArrowDown size={14} />
                    <b>
                      <Arrowed>{formatValue(p.value)}</Arrowed>
                    </b>
                  </span>
                ))}
              </div>
              <span className="evaluation-hint">
                Each argument becomes a local parameter.
              </span>
            </>
          ) : event.type === "function-call" ? (
            <>
              <span className="expression-source">Calling a function</span>
              <div className="call-expression">
                {event.name}
                <span>
                  ({event.args.map((v) => formatValue(v)).join(", ")})
                </span>
              </div>
              <span className="evaluation-hint">
                The caller waits. A new context begins.
              </span>
            </>
          ) : event.type === "return" ? (
            <>
              <span className="expression-source">
                <Arrowed>{`${event.functionName}() → caller`}</Arrowed>
              </span>
              <div className="return-expression">
                <CornerUpLeft size={25} />
                <span className="big-value tone-amber">
                  <Arrowed>{formatValue(event.value)}</Arrowed>
                </span>
              </div>
              <span className="evaluation-hint">
                This value travels back to the call site.
              </span>
            </>
          ) : event.type === "declare" ? (
            <>
              <span className="expression-source">
                Create a {event.kind === "const" ? "constant" : "variable"}
              </span>
              <div className="declaration-expression">
                <span>{event.name}</span>
                <span className="equals">=</span>
                <span className="big-value tone-violet">
                  <Arrowed>{formatValue(value)}</Arrowed>
                </span>
              </div>
              <span className="evaluation-hint">
                A name gives this value a home.
              </span>
            </>
          ) : event.type === "console" ? (
            <>
              <span className="expression-source">console.log</span>
              <div className="output-expression">
                {event.values.map((v) => formatValue(v)).join(" ") ||
                  "empty line"}
                <ArrowRight size={22} />
              </div>
              <span className="evaluation-hint">
                The value becomes visible output.
              </span>
            </>
          ) : (
            <>
              <div className={`semantic-icon tone-${description.tone}`}>
                {event.type === "loop-back" ? (
                  <RotateCcw size={29} />
                ) : event.type === "branch" ? (
                  <GitBranch size={29} />
                ) : event.type === "complete" ? (
                  <span>✓</span>
                ) : event.type === "error" ? (
                  <OctagonX size={29} />
                ) : (
                  <Workflow size={29} />
                )}
              </div>
              <div className="semantic-label">{description.label}</div>
              <span className="evaluation-hint">
                {event.type === "loop-body-enter" ? (
                  `Iteration ${(event as LoopEvent).iteration}`
                ) : event.type === "complete" ? (
                  "Every value accounted for."
                ) : event.type === "error" ? (
                  "Nothing after this line runs."
                ) : (
                  <Arrowed>{description.route.join(" → ")}</Arrowed>
                )}
              </span>
            </>
          )}
        </motion.div>
      </div>
      {loopKind && (
        <div
          className={`loop-flow ${loopStage === "Exit" ? "loop-finished" : ""} ${goingBack ? "loop-returning" : ""}`}
          style={{ "--loop-speed": speed } as CSSProperties}
          aria-label={`${loopKind} loop stages`}
        >
          {iteration !== undefined && (
            <span className="loop-count" key={iteration}>
              iteration {iteration}
            </span>
          )}
          <div className="loop-stages">
            {/* What runs once stays outside the cycle, as Exit does: a for
                loop comes back to its condition, never to its initializer. */}
            {stageList.slice(0, cycleStart).map((stage) => (
              <div className="loop-stage-pair loop-lead" key={stage}>
                <span
                  className={`loop-stage ${loopStage === stage && !goingBack ? "stage-active" : "stage-done"}`}
                >
                  {stage}
                </span>
                <ArrowRight size={12} />
              </div>
            ))}
            <div className="loop-cycle">
              {stageList.slice(cycleStart).map((stage, i, cycle) => {
                const index = cycleStart + i;
                return (
                  <div className="loop-stage-pair" key={stage}>
                    <span
                      className={`loop-stage ${(loopStage === stage && !goingBack) || (stage === "Repeat" && goingBack) ? "stage-active" : ""} ${goingBack || index < stageList.indexOf(loopStage) ? "stage-done" : ""}`}
                    >
                      {stage}
                    </span>
                    {i < cycle.length - 1 && <ArrowRight size={12} />}
                  </div>
                );
              })}
              {/* The way back is drawn, not described: an arc from the last
                  stage round to the first, carrying light when the loop
                  repeats. */}
              <svg
                className="loop-arc"
                viewBox="0 0 100 14"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  className="loop-arc-track"
                  d="M 100 0 V 6 Q 100 13 96 13 H 4 Q 0 13 0 6 V 2"
                  pathLength={100}
                />
                <path
                  className="loop-arc-light"
                  d="M 100 0 V 6 Q 100 13 96 13 H 4 Q 0 13 0 6 V 2"
                  pathLength={100}
                />
              </svg>
              <span className="loop-arc-head" aria-hidden="true" />
            </div>
            <span className="loop-exit-mark" aria-hidden="true">
              <ArrowRight size={12} />
            </span>
            <span
              className={`loop-stage loop-exit-stage ${loopStage === "Exit" ? "stage-active" : ""}`}
            >
              Exit
            </span>
          </div>
          {loopStage === "Exit" && (
            <p className="loop-verdict">
              {loop?.type === "loop-exit" && loop.reason === "break"
                ? "break ended the loop"
                : loopKind === "for-of"
                  ? "no entries left"
                  : loopKind === "for-in"
                    ? "no keys left"
                    : "the condition is false"}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
