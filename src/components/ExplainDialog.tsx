"use client";
import { Arrowed } from "./Arrowed";
import { Rich } from "./Rich";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { describeEvent } from "../trace/describeEvent";
import { formatValue, type TraceStep, type Value } from "../trace/events";

/** Where a value came from: the steps behind it, latest first. */
export function ExplainDialog({
  subject,
  steps,
  chain,
  onSeek,
  onClose,
}: {
  subject?: { name: string; value: Value };
  steps: TraceStep[];
  chain: number[];
  onSeek: (index: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (subject) dialog.current?.showModal();
    else dialog.current?.close();
  }, [subject]);
  return (
    <dialog
      className="sheet-dialog explain-dialog"
      ref={dialog}
      aria-labelledby="explain-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {subject && (
        <div className="shortcuts-sheet">
          <header>
            <h2 id="explain-title">
              Why is <code>{subject.name}</code>{" "}
              <code>
                <Arrowed>{formatValue(subject.value)}</Arrowed>
              </code>
              ?
            </h2>
            <button
              className="icon-button"
              aria-label="Close"
              onClick={onClose}
            >
              <X size={17} />
            </button>
          </header>
          <p className="shortcuts-note explain-lead">
            The steps that produced it, latest first. Pick one to go there.
          </p>
          <ol className="explain-steps">
            {chain.map((at) => {
              const event = steps[at].event;
              const detail = describeEvent(event);
              return (
                <li key={at}>
                  <button
                    type="button"
                    className={`tone-${detail.tone}`}
                    onClick={() => {
                      onSeek(at);
                      onClose();
                    }}
                  >
                    <span className="explain-step">Step {at + 1}</span>
                    <span className="explain-what">
                      <Rich>{detail.title}</Rich>
                    </span>
                    <span className="explain-line">line {event.line}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </dialog>
  );
}
