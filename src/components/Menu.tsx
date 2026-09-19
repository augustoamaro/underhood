"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";

export type MenuOption<T> = { value: T; label: string; hint?: string };

/**
 * A button and a listbox. The platform's select popup cannot be styled, and
 * looks like a different application; this one belongs to the interface and
 * keeps the keyboard: arrows, Home, End, Enter, Escape.
 */
export function Menu<T extends string | number>({
  label,
  value,
  options,
  onChange,
  icon,
  className = "",
  showLabel = true,
}: {
  label: string;
  value: T;
  options: MenuOption<T>[];
  onChange: (value: T) => void;
  icon?: ReactNode;
  className?: string;
  showLabel?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value);
  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    list.current
      ?.querySelector('[data-active="true"]')
      ?.scrollIntoView({ block: "nearest" });
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);
  function toggle() {
    setActive(
      Math.max(
        0,
        options.findIndex((o) => o.value === value),
      ),
    );
    setOpen((o) => !o);
  }
  function choose(index: number) {
    onChange(options[index].value);
    setOpen(false);
    root.current?.querySelector("button")?.focus();
  }
  return (
    // Arrow keys belong to the list while it is open, not to playback.
    <div className={`menu ${className}`} ref={root} data-owns-keys>
      <span id={`${id}-label`} className={showLabel ? "" : "visually-hidden"}>
        {label}
      </span>
      <button
        type="button"
        className="menu-button"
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
        {icon}
        <span id={`${id}-value`}>{current?.label ?? String(value)}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <ul
          ref={list}
          className="menu-list"
          role="listbox"
          tabIndex={-1}
          aria-labelledby={`${id}-label`}
          aria-activedescendant={`${id}-${active}`}
          onKeyDown={(e) => {
            const last = options.length - 1;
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
              document
                .getElementById(`${id}-${to}`)
                ?.scrollIntoView({ block: "nearest" });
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
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${id}-${index}`}
              role="option"
              data-value={option.value}
              aria-selected={option.value === value}
              data-active={index === active}
              onPointerEnter={() => setActive(index)}
              onClick={() => choose(index)}
            >
              <span className="menu-text">
                <span>{option.label}</span>
                {option.hint && <small>{option.hint}</small>}
              </span>
              {option.value === value && <Check size={13} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
