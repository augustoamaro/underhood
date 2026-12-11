"use client";
import { useId, useState, type ReactNode } from "react";

/**
 * What a card is for, kept out of the card's body: a "?" in its heading that
 * opens the sentence on hover, focus or click. The body stays for the
 * program, and an empty card says only that it is empty.
 */
export function CardHelp({
  card,
  children,
}: {
  card: string;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span className="card-help nodrag nopan" data-open={open}>
      <button
        type="button"
        className="card-help-button"
        aria-label={`About ${card}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((was) => !was)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
      >
        ?
      </button>
      <span role="note" id={id} className="card-help-text">
        {children}
      </span>
    </span>
  );
}
