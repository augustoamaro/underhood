"use client";
import { Arrowed } from "./Arrowed";
import { useEffect, useRef, useState } from "react";
import { Check, CornerDownLeft, X } from "lucide-react";
import { formatValue } from "../trace/events";
import { checkPrediction, type Prediction } from "../trace/prediction";

/** Guess first, then watch it happen: the step only runs after an answer. */
export function PredictDialog({
  prediction,
  stepKey,
  onDone,
}: {
  prediction?: Prediction;
  /** Changes with every question, so each one starts blank. */
  stepKey: string;
  onDone: (outcome: "right" | "wrong" | "skipped") => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!prediction) return d?.close();
    d?.showModal();
    // Typing starts in the field. A choice starts on the question, so Enter
    // never answers for the learner.
    (d?.querySelector("input") ?? d?.querySelector("h2"))?.focus();
  }, [prediction, stepKey]);
  return (
    <dialog
      className="sheet-dialog predict-dialog"
      ref={dialog}
      aria-labelledby="predict-question"
      onCancel={(e) => {
        e.preventDefault();
        onDone("skipped");
      }}
    >
      {prediction && (
        <Question key={stepKey} prediction={prediction} onDone={onDone} />
      )}
    </dialog>
  );
}

function Question({
  prediction,
  onDone,
}: {
  prediction: Prediction;
  onDone: (outcome: "right" | "wrong" | "skipped") => void;
}) {
  const [typed, setTyped] = useState("");
  const [verdict, setVerdict] = useState<"right" | "wrong">();
  const proceed = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (verdict) proceed.current?.focus();
  }, [verdict]);
  const answer = (text: string) =>
    setVerdict(checkPrediction(prediction.answer, text) ? "right" : "wrong");
  return (
    <form
      className="prompt-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (verdict) onDone(verdict);
        else answer(typed);
      }}
    >
      <span className="prompt-origin">Predict the next step</span>
      <h2 id="predict-question" tabIndex={-1}>
        What will <code>{prediction.expression}</code> be?
      </h2>
      {verdict ? (
        <p className={`predict-verdict predict-${verdict}`} role="status">
          {verdict === "right" ? <Check size={15} /> : <X size={15} />}
          {verdict === "right" ? "Right: " : "Not quite. It is "}
          <code>
            <Arrowed>{formatValue(prediction.answer)}</Arrowed>
          </code>
        </p>
      ) : prediction.kind === "boolean" ? (
        <div className="predict-choices">
          {["true", "false"].map((choice) => (
            <button
              key={choice}
              type="button"
              className="button"
              onClick={() => answer(choice)}
            >
              {choice}
            </button>
          ))}
        </div>
      ) : (
        <input
          aria-label="Your prediction"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Type the value…"
          autoComplete="off"
          spellCheck={false}
        />
      )}
      <div className="prompt-actions predict-actions">
        {!verdict && (
          <button
            type="button"
            className="prompt-later"
            onClick={() => onDone("skipped")}
          >
            Skip this one
          </button>
        )}
        {(verdict || prediction.kind === "value") && (
          <button
            ref={proceed}
            type="submit"
            className="button prompt-continue"
            disabled={!verdict && !typed.trim()}
          >
            {verdict ? "Watch it happen" : "Check"} <CornerDownLeft size={14} />
          </button>
        )}
      </div>
    </form>
  );
}
