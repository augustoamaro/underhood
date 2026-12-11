"use client";
import { useEffect, useRef } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, X } from "lucide-react";

// Arrow keys are drawn, like every other arrow here, not typed.
const arrowIcons: Record<string, React.ReactNode> = {
  "→": <ArrowRight size={12} />,
  "←": <ArrowLeft size={12} />,
  "↑": <ArrowUp size={12} />,
  "↓": <ArrowDown size={12} />,
};
const arrowNames: Record<string, string> = {
  "→": "Right arrow",
  "←": "Left arrow",
  "↑": "Up arrow",
  "↓": "Down arrow",
};
const groups: { title: string; keys: [string[], string][] }[] = [
  {
    title: "Playback",
    keys: [
      [["Space"], "Play or pause"],
      [["→"], "Next step"],
      [["Shift", "→"], "Line: the rest of this line"],
      [["←"], "Back one step"],
      [["R"], "Reset"],
      [["Click a line number"], "Set or remove a breakpoint"],
    ],
  },
  {
    title: "Canvas",
    keys: [
      [["Scroll"], "Zoom"],
      [["Drag"], "Pan the background, or a card by its title"],
      [["Tab", "Enter", "↑", "↓", "←", "→"], "Pick a card and move it"],
    ],
  },
  {
    title: "Editor",
    keys: [
      [["Tab"], "Indent"],
      [["Ctrl / ⌘", "Enter"], "Apply code"],
    ],
  },
  {
    title: "When the program, or Predict, asks for a value",
    keys: [
      [["Enter"], "Continue"],
      [["Esc"], "Cancel, which returns null"],
    ],
  },
];

export function ShortcutsDialog({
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
      className="sheet-dialog shortcuts-dialog"
      ref={dialog}
      aria-labelledby="shortcuts-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="shortcuts-sheet">
        <header>
          <h2 id="shortcuts-title">Keyboard shortcuts</h2>
          <button
            className="icon-button"
            aria-label="Close shortcuts"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </header>
        {groups.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <dl>
              {group.keys.map(([keys, action]) => (
                <div key={action}>
                  <dt>
                    {keys.map((key) => (
                      <kbd key={key} aria-label={arrowNames[key]}>
                        {arrowIcons[key] ?? key}
                      </kbd>
                    ))}
                  </dt>
                  <dd>{action}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="shortcuts-note">
          Press <kbd>?</kbd> anytime to see this list.
        </p>
      </div>
    </dialog>
  );
}
