"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export const speeds = [0.25, 0.5, 1, 1.5, 2, 3] as const;

/** A listbox, because a native select's popup cannot be styled to match. */
export function SpeedMenu({
  speed,
  onSpeed,
}: {
  speed: number;
  onSpeed: (speed: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);
  function toggle() {
    setActive(Math.max(0, speeds.indexOf(speed as (typeof speeds)[number])));
    setOpen((o) => !o);
  }
  function choose(index: number) {
    onSpeed(speeds[index]);
    setOpen(false);
    root.current?.querySelector("button")?.focus();
  }
  return (
    // Arrow keys belong to the list while it is open, not to playback.
    <div className="speed-menu" ref={root} data-owns-keys>
      <span id={`${id}-label`}>Speed</span>
      <button
        type="button"
        className="speed-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) toggle();
          }
        }}
      >
        <span id={`${id}-value`}>{speed}×</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <ul
          ref={list}
          className="speed-list"
          role="listbox"
          tabIndex={-1}
          aria-labelledby={`${id}-label`}
          aria-activedescendant={`${id}-${active}`}
          onKeyDown={(e) => {
            const last = speeds.length - 1;
            const to =
              e.key === "ArrowDown"
                ? Math.min(last, active + 1)
                : e.key === "ArrowUp"
                  ? Math.max(0, active - 1)
                  : e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? last
                      : -1;
            if (to >= 0) {
              e.preventDefault();
              setActive(to);
            } else if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              choose(active);
            } else if (e.key === "Escape" || e.key === "Tab") {
              e.preventDefault();
              setOpen(false);
              root.current?.querySelector("button")?.focus();
            }
          }}
        >
          {speeds.map((option, index) => (
            <li
              key={option}
              id={`${id}-${index}`}
              role="option"
              aria-selected={option === speed}
              data-active={index === active}
              onPointerEnter={() => setActive(index)}
              onClick={() => choose(index)}
            >
              <span>{option}×</span>
              {option === speed && <Check size={13} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
