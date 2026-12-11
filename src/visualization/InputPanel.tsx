"use client";
import { CardHelp } from "../components/CardHelp";
import { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, MessageSquare, RotateCcw } from "lucide-react";
import { useJourney } from "../animation/useJourney";
import {
  formatValue,
  type InputEntry,
  type InputRequest,
} from "../trace/events";

function InputForm({
  request,
  disabled,
  onAnswer,
}: {
  request: InputRequest;
  disabled: boolean;
  onAnswer: (value: string | null) => void;
}) {
  const [value, setValue] = useState(request.defaultValue);
  const kind = request.kind ?? "prompt";
  return (
    <form
      className="program-input-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled) onAnswer(kind === "prompt" ? value : "");
      }}
    >
      <label htmlFor="program-response">
        Your response{" "}
        <span>
          {kind === "prompt"
            ? "prompt returns text"
            : kind === "confirm"
              ? "confirm returns true or false"
              : "alert returns undefined"}
        </span>
      </label>
      <div className="input-form-controls">
        {kind === "prompt" && (
          <input
            id="program-response"
            aria-label="Program response"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={4096}
            disabled={disabled}
            placeholder="Type a value…"
            autoComplete="off"
          />
        )}
        <button type="submit" className="button input-send" disabled={disabled}>
          {kind === "prompt" ? "Send" : "OK"} <ArrowRight size={14} />
        </button>
        {kind !== "alert" && (
          <button
            type="button"
            className="button input-cancel"
            disabled={disabled}
            onClick={() => onAnswer(null)}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

export function InputPanel({
  entries,
  pending,
  hasRecorded,
  editing,
  onAnswer,
  onClear,
}: {
  entries: InputEntry[];
  pending?: InputRequest;
  hasRecorded: boolean;
  editing: boolean;
  onAnswer: (value: string | null) => void;
  onClear: () => void;
}) {
  const journey = useJourney();
  const history = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (history.current)
      history.current.scrollTop = history.current.scrollHeight;
  }, [entries]);
  return (
    <section className="panel input-panel" aria-label="Program input">
      <div className="panel-heading">
        <h2>
          <MessageSquare size={15} /> Program input
        </h2>
        <CardHelp card="Program input">
          Questions appear here when prompt(), confirm() or alert() is reached.
        </CardHelp>
        {hasRecorded && (
          <button className="input-clear" disabled={editing} onClick={onClear}>
            <RotateCcw size={12} /> Change inputs
          </button>
        )}
      </div>
      <div className="input-history" ref={history}>
        {entries.length ? (
          entries.map((entry) => (
            <div className="input-entry" key={entry.id}>
              <span className="input-index">{entry.index + 1}</span>
              <span
                className="input-question"
                data-anchor={`input-request-${entry.id}`}
                title={entry.message}
              >
                {journey.received(`input-request-${entry.id}`)
                  ? entry.message || "Enter a value"
                  : "Receiving question…"}
              </span>
              <code
                data-anchor={`input-value-${entry.id}`}
                className={`input-answer ${entry.value === undefined ? "value-awaiting" : ""}`}
              >
                {entry.value === undefined
                  ? "···"
                  : entry.kind === "confirm"
                    ? String(entry.value !== null)
                    : entry.kind === "alert"
                      ? "OK"
                      : formatValue(entry.value)}
              </code>
            </div>
          ))
        ) : (
          <p className="card-empty">no questions yet</p>
        )}
      </div>
      {pending && (
        <InputForm
          key={pending.id}
          request={pending}
          disabled={editing || !journey.received(`input-request-${pending.id}`)}
          onAnswer={onAnswer}
        />
      )}
      {!pending && entries.length > 0 && (
        <p className="input-footnote">
          Responses are recorded. Previous and Replay reuse the same inputs.
        </p>
      )}
    </section>
  );
}
