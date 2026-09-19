"use client";
import { useEffect, useRef, useState } from "react";
import { CornerDownLeft } from "lucide-react";
import type { InputRequest } from "../trace/events";

/** The modeled prompt(): execution waits here, as it would in a browser. */
export function PromptDialog({
  request,
  open,
  onAnswer,
  onDismiss,
}: {
  request?: InputRequest;
  open: boolean;
  onAnswer: (value: string | null) => void;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return dialog.current?.close();
    dialog.current?.showModal();
    field.current?.select();
  }, [open, request?.id]);
  return (
    <dialog
      className="sheet-dialog prompt-dialog"
      ref={dialog}
      aria-labelledby="prompt-question"
      // Escape means what it means for window.prompt: cancel, which returns null.
      onCancel={(e) => {
        e.preventDefault();
        onAnswer(null);
      }}
    >
      {request && (
        <PromptForm
          key={request.id}
          request={request}
          field={field}
          onAnswer={onAnswer}
          onDismiss={onDismiss}
        />
      )}
    </dialog>
  );
}

function PromptForm({
  request,
  field,
  onAnswer,
  onDismiss,
}: {
  request: InputRequest;
  field: React.RefObject<HTMLInputElement | null>;
  onAnswer: (value: string | null) => void;
  onDismiss: () => void;
}) {
  const [value, setValue] = useState(request.defaultValue);
  return (
    <form
      className="prompt-form"
      onSubmit={(e) => {
        e.preventDefault();
        onAnswer(value);
      }}
    >
      <span className="prompt-origin">prompt() · line {request.line}</span>
      <h2 id="prompt-question">
        {request.message || "The program is asking for a value."}
      </h2>
      <input
        ref={field}
        aria-label="Your answer"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={4096}
        placeholder="Type a value…"
        autoComplete="off"
        spellCheck={false}
      />
      <p className="prompt-note">
        Whatever you type arrives as text. Cancel or Esc returns{" "}
        <code>null</code>.
      </p>
      <div className="prompt-actions">
        <button type="button" className="prompt-later" onClick={onDismiss}>
          Look around first
        </button>
        <button
          type="button"
          className="button prompt-cancel"
          onClick={() => onAnswer(null)}
        >
          Cancel
        </button>
        <button type="submit" className="button prompt-continue">
          Continue <CornerDownLeft size={14} />
        </button>
      </div>
    </form>
  );
}
