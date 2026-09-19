"use client";
import { useEffect, useRef } from "react";
import { ArrowRight, BookOpen, X } from "lucide-react";
export function HelpDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog
      className="help-dialog"
      ref={dialog}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="help-content">
        <div className="help-heading">
          <BookOpen size={22} />
          <button
            className="icon-button"
            aria-label="Close guide"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </div>
        <h2>Follow the values.</h2>
        <p>
          JavaScript does more than move from line to line. This playground
          slows it down into actions you can see.
        </p>
        <ol>
          <li>
            <b>Pick an example, or edit the code.</b>
            <span>
              Use the pencil in the editor. JavaScript and basic TypeScript
              annotations work.
            </span>
          </li>
          <li>
            <b>Press Step.</b>
            <span>
              Each click performs exactly one action. The source lights up, a
              value travels along its rail, and the destination receives it.
            </span>
          </li>
          <li>
            <b>Look at the whole picture.</b>
            <span>
              The From → To strip names both ends. Focus path dims unrelated
              panels. Values arrive one at a time, before the result appears.
            </span>
          </li>
          <li>
            <b>Arrange your workspace.</b>
            <span>
              Everything lives on one canvas, the source code included. Scroll
              or pinch to zoom, drag the background to pan, and drag cards by
              their titles. Over a long program or console the wheel scrolls
              that card instead. Fit all cards shows everything, Focus active
              cards frames the origin and destination, and Reset card positions
              restores the layout without changing execution. Your code runs
              locally in this browser tab.
            </span>
          </li>
          <li>
            <b>Go back and experiment.</b>
            <span>
              Replay step repeats the same journey. Previous restores the entire
              earlier state instantly. Play waits for each delivery; Pause also
              freezes the moving value.
            </span>
          </li>
          <li>
            <b>Answer prompts inside the playground.</b>
            <span>
              Program input waits for your response. Send returns text; Cancel
              returns null. Previous and Replay use recorded answers. Reset or
              Change inputs starts a fresh run.
            </span>
          </li>
        </ol>
        <div className="keyboard-guide">
          <span>
            <kbd>Space</kbd> Play / pause
          </span>
          <span>
            <kbd>→</kbd> Next
          </span>
          <span>
            <kbd>←</kbd> Previous
          </span>
          <span>
            <kbd>R</kbd> Reset
          </span>
        </div>
        <div className="supported-note">
          <b>Supported in this MVP</b>
          <p>
            let, const, primitive values, arithmetic, comparisons, assignments,
            if / else, while, for, named functions, parameters, returns, and
            console.log, Number(), prompt(), and template strings with ${"{"}…
            {"}"}.
          </p>
          <p>
            Arrays, objects, arrow functions, other browser APIs, and async code
            aren’t supported yet. TypeScript annotations are ignored at runtime;
            this tool does not type-check your code.
          </p>
        </div>
        <button className="button play-button help-done" onClick={onClose}>
          Let’s explore <ArrowRight size={15} />
        </button>
      </div>
    </dialog>
  );
}
