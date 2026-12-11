"use client";
import { Arrowed } from "../components/Arrowed";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, Code2, Pencil, X } from "lucide-react";
import type { ExecutionEvent } from "../trace/events";
import {
  lineSubstitutions,
  type LineSubstitution,
} from "../trace/substitution";
import type { TraceStep } from "../trace/events";
import { useJourney } from "../animation/useJourney";
import { hookSlots, type HookSlot } from "../trace/hookSlots";
import { tracePhases } from "../trace/phases";
import { useStageLens } from "./stageFocus";

/** A line that calls a hook: a slot note sits under it. */
const HOOK_CALL = /\buse(State|Reducer|Memo|Callback|Effect|Ref)\s*\(/;
/** The height of a slot note, under its line of 32. */
const SLOT = 24;

// `from` is where this piece starts in its line: a line rewritten with values
// is highlighted piece by piece, and the keys must stay unique across pieces.
function highlight(line: string, from = 0): ReactNode[] {
  const pattern =
    /(\/\/.*$|`(?:[^`\\]|\\.)*`|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:let|const|var|function|return|if|else|while|for|do|break|continue|switch|case|default|try|catch|finally|throw|true|false|null|undefined|number|string|boolean)\b|\b\d+(?:\.\d+)?\b|\bconsole\b|\b[a-zA-Z_$][\w$]*(?=\s*\()|[+\-*/<>=!]+)/g;
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of line.matchAll(pattern)) {
    const index = match.index!;
    if (index > last) parts.push(line.slice(last, index));
    const value = match[0];
    const className = value.startsWith("//")
      ? "syntax-comment"
      : /^["'`]/.test(value)
        ? "syntax-string"
        : /^\d/.test(value)
          ? "syntax-number"
          : /^(let|const|var|function|return|if|else|while|for|do|break|continue|switch|case|default|try|catch|finally|throw)$/.test(
                value,
              )
            ? "syntax-keyword"
            : /^(true|false|null|undefined|number|string|boolean)$/.test(value)
              ? "syntax-literal"
              : value === "console"
                ? "syntax-object"
                : /^[a-zA-Z_$]/.test(value)
                  ? "syntax-function"
                  : "syntax-operator";
    parts.push(
      <span key={from + index} className={className}>
        {value}
      </span>,
    );
    last = index + value.length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts;
}
/**
 * The active line as its statement has rewritten it so far: every part already
 * worked out shows its value (`2 + 3 * 2`, then `2 + 6`, then `8`), and the
 * code the current step is about is marked.
 */
function FocusedLine({
  line,
  focus,
  substitutions,
}: {
  line: string;
  focus?: { start: number; end: number };
  substitutions: LineSubstitution[];
}) {
  // Columns only line up with characters when the line has no tabs.
  if (line.includes("\t")) return <>{highlight(line) || " "}</>;
  const range = (from: number, to: number) => {
    const parts: ReactNode[] = [];
    let at = from;
    for (const s of substitutions) {
      if (s.start < from || s.end > to) continue;
      parts.push(...highlight(line.slice(at, s.start), at));
      if (s.keep) {
        // The name stays as written; the box it reaches is a mark beside it.
        parts.push(
          ...highlight(line.slice(s.start, s.end), s.start),
          <mark
            key={`r${s.start}`}
            className="code-reaches"
            title={`${line.slice(s.start, s.end)} leads to ${s.text}`}
          >
            {s.text}
          </mark>,
        );
        at = s.end;
        continue;
      }
      parts.push(
        <mark
          key={`s${s.start}`}
          className="code-became"
          title={`${line.slice(s.start, s.end)} became ${s.text}`}
        >
          <Arrowed>{s.text}</Arrowed>
        </mark>,
      );
      at = s.end;
    }
    return [...parts, ...highlight(line.slice(at, to), at)];
  };
  if (!focus) return <>{range(0, line.length)}</>;
  return (
    <>
      {range(0, focus.start)}
      <mark className="code-focus">{range(focus.start, focus.end)}</mark>
      {range(focus.end, line.length)}
    </>
  );
}
/**
 * Under a hook call, its slot: the number React knows it by, what it holds,
 * and what happened to it in this step.
 */
function SlotNote({ slot, indent }: { slot?: HookSlot; indent: number }) {
  return (
    <div
      className="slot-note"
      data-status={slot?.status ?? "absent"}
      data-now={slot?.now || undefined}
      style={{ "--indent": `${indent}ch` } as CSSProperties}
    >
      <span className="line-number" aria-hidden="true" />
      {slot ? (
        <span className="slot-body">
          <span className="slot-number" title="Its place in the list of hooks">
            {slot.number}
          </span>
          {slot.who && <span className="slot-who">{slot.who}</span>}
          {slot.name && <span className="slot-name">{slot.name}</span>}
          <span className="slot-value">{slot.value}</span>
          {slot.note && <span className="slot-status">{slot.note}</span>}
        </span>
      ) : (
        <span className="slot-body slot-absent">not on the page</span>
      )}
    </div>
  );
}
type Props = {
  code: string;
  draft: string;
  filename: string;
  editing: boolean;
  event?: ExecutionEvent;
  speed: number;
  errorLine?: number;
  breakpoints: ReadonlySet<number>;
  /** The trace and the cursor: the active line shows what it has become. */
  steps: TraceStep[];
  index: number;
  /** React mode: under each hook call, what its slot holds. */
  react?: boolean;
  onToggleBreakpoint: (line: number) => void;
  onEdit: () => void;
  onDraft: (code: string) => void;
  onApply: () => void;
  onCancel: () => void;
};
export function CodePanel(p: Props) {
  const scroll = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const editScroll = useRef<HTMLDivElement>(null);
  // The editor is the same lines as the view, with a caret: the text you
  // type sits exactly over the highlighted copy, right of the numbers.
  const [gutter, setGutter] = useState(0);
  const draftLines = p.draft.split("\n");
  useLayoutEffect(() => {
    if (!p.editing) return;
    const number =
      editScroll.current?.querySelector<HTMLElement>(".line-number");
    if (number) setGutter(number.offsetWidth);
  }, [p.editing, draftLines.length]);
  // The textarea grows with its text, so the card scrolls, not the field:
  // keep the line with the caret in view.
  function revealCaret(field: HTMLTextAreaElement) {
    const box = editScroll.current;
    if (!box) return;
    const line = field.value.slice(0, field.selectionStart).split("\n").length;
    const y = 16 + (line - 1) * 32;
    if (y < box.scrollTop) box.scrollTop = y - 16;
    else if (y + 48 > box.scrollTop + box.clientHeight)
      box.scrollTop = y + 48 - box.clientHeight;
  }
  const reduced = useReducedMotion();
  const journey = useJourney();
  const activeLine =
    p.event?.type === "loop-back" ? p.event.conditionLine : p.event?.line;
  const lines = p.code.split("\n");
  // The slot notes: one row under each line that calls a hook, always there
  // in React mode, so the code never moves from one step to the next.
  const lens = useStageLens();
  const phases = useMemo(
    () => (p.react ? tracePhases(p.steps) : []),
    [p.react, p.steps],
  );
  const slots = useMemo(
    () =>
      p.react && !p.editing
        ? hookSlots(p.steps, phases, p.index, lens)
        : new Map<number, HookSlot>(),
    [p.react, p.editing, p.steps, phases, p.index, lens],
  );
  const slotLines =
    p.react && !p.editing
      ? lines.flatMap((line, i) => (HOOK_CALL.test(line) ? [i + 1] : []))
      : [];
  /** Where a line starts, below the slot notes above it. */
  const y = (line: number) =>
    (line - 1) * 32 + slotLines.filter((l) => l < line).length * SLOT;
  const activeTop = activeLine ? y(activeLine) : 0;
  useEffect(() => {
    if (!activeLine || !scroll.current || p.editing) return;
    const top = activeTop;
    const { scrollTop, clientHeight } = scroll.current;
    // Some room above the line, less when the card is short (the stage gives
    // a large app's map most of the column), so the line stays in view.
    const above = Math.min(80, Math.max(0, (clientHeight - 32) / 2));
    if (
      top < scrollTop ||
      top + 32 + Math.min(32, above) > scrollTop + clientHeight
    )
      scroll.current.scrollTo({
        top: Math.max(0, top - above),
        behavior: reduced ? "instant" : "smooth",
      });
  }, [activeLine, activeTop, p.editing, reduced]);
  return (
    <section className="panel code-panel" aria-label="Source code">
      <div className="panel-heading code-heading">
        <div className="file-tab">
          <span className="js-icon">
            {p.filename.endsWith(".ts") ? "TS" : "JS"}
          </span>
          <span>{p.filename}</span>
          <span className="file-dot" />
        </div>
        <button
          className="icon-button"
          aria-label={p.editing ? "Cancel editing" : "Edit code"}
          title={p.editing ? "Cancel editing" : "Edit code"}
          onClick={p.editing ? p.onCancel : p.onEdit}
        >
          {p.editing ? <X size={15} /> : <Pencil size={14} />}
        </button>
      </div>
      {p.editing ? (
        <div className="edit-area">
          <div className="code-scroll edit-scroll" ref={editScroll}>
            <div
              className="code-lines"
              style={
                {
                  minHeight: Math.max(draftLines.length, 7) * 32 + 32,
                  "--line-digits": String(draftLines.length).length,
                } as CSSProperties
              }
            >
              {draftLines.map((line, index) => (
                <div className="code-line" key={index} aria-hidden="true">
                  <span className="line-number">{index + 1}</span>
                  <code>{highlight(line) || " "}</code>
                </div>
              ))}
              <textarea
                ref={textarea}
                className="edit-input nodrag nopan"
                style={{ left: gutter }}
                aria-label="Code editor"
                spellCheck={false}
                wrap="off"
                value={p.draft}
                onChange={(e) => {
                  p.onDraft(e.target.value);
                  revealCaret(e.currentTarget);
                }}
                onSelect={(e) => revealCaret(e.currentTarget)}
                onKeyDown={(e) => {
                  if (e.key === "Tab" && !e.shiftKey) {
                    e.preventDefault();
                    const start = e.currentTarget.selectionStart;
                    const end = e.currentTarget.selectionEnd;
                    p.onDraft(
                      p.draft.slice(0, start) + "  " + p.draft.slice(end),
                    );
                    requestAnimationFrame(() => {
                      textarea.current?.setSelectionRange(start + 2, start + 2);
                    });
                  }
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    p.onApply();
                  }
                }}
              />
            </div>
          </div>
          <div className="edit-actions">
            <span>JavaScript & TypeScript</span>
            <button className="button apply-button" onClick={p.onApply}>
              <Check size={14} /> Apply code
            </button>
          </div>
        </div>
      ) : (
        <div className="code-scroll" ref={scroll}>
          <div
            className="code-lines"
            style={
              {
                minHeight:
                  Math.max(lines.length, 7) * 32 + 32 + slotLines.length * SLOT,
                "--line-digits": String(lines.length).length,
              } as CSSProperties
            }
          >
            {activeLine && (
              <motion.div
                className="active-line"
                initial={false}
                animate={{ top: y(activeLine) + 16 }}
                transition={{ duration: reduced ? 0 : 0.28 / p.speed }}
              />
            )}
            {p.event?.type === "loop-back" && activeLine && (
              // The way back up: a thin bracket in the gutter, drawn from the
              // closing brace to the line execution returns to.
              <motion.div
                className="loop-rail"
                key={`rail-${p.event.id}`}
                style={{
                  top: y(activeLine) + 32,
                  height: y(p.event.line) - y(activeLine),
                }}
                initial={
                  reduced
                    ? false
                    : { clipPath: "inset(100% 0 0 0)", opacity: 1 }
                }
                animate={{
                  clipPath: "inset(0% 0 0 0)",
                  opacity: [1, 1, 0.35],
                }}
                transition={{
                  duration: 1.1 / p.speed,
                  times: [0, 0.7, 1],
                }}
              />
            )}
            {activeLine && (
              <motion.div
                className="execution-arrow"
                key={p.event?.id}
                initial={
                  p.event?.type === "loop-back" && !reduced
                    ? { top: y(p.event.line) + 24, x: 0 }
                    : false
                }
                animate={
                  p.event?.type === "loop-back" && !reduced
                    ? {
                        top: [
                          y(p.event.line) + 24,
                          y(p.event.line) + 24,
                          y(activeLine) + 24,
                          y(activeLine) + 24,
                        ],
                        x: [0, -10, -10, 0],
                      }
                    : { top: y(activeLine) + 24, x: 0 }
                }
                transition={{ duration: 0.85 / p.speed }}
              >
                <ArrowRight size={16} />
              </motion.div>
            )}
            {lines.map((line, index) => (
              <Fragment key={index}>
                <div
                  className={`code-line ${activeLine === index + 1 ? "is-active" : ""} ${p.errorLine === index + 1 ? "has-error" : ""}`}
                  data-line={index + 1}
                >
                  <button
                    type="button"
                    className="line-number"
                    aria-pressed={p.breakpoints.has(index + 1)}
                    aria-label={`${p.breakpoints.has(index + 1) ? "Remove" : "Set"} breakpoint on line ${index + 1}`}
                    title="Pause here"
                    onClick={() => p.onToggleBreakpoint(index + 1)}
                  >
                    {index + 1}
                  </button>
                  <code data-anchor={`code-${index + 1}`}>
                    {p.event && p.event.line === index + 1 ? (
                      <FocusedLine
                        line={line}
                        focus={p.event.span}
                        substitutions={lineSubstitutions(
                          p.steps,
                          p.index,
                          journey.settled,
                        )}
                      />
                    ) : (
                      highlight(line) || " "
                    )}
                  </code>
                  {p.event?.type === "return" &&
                    p.event.callerLine === index + 1 && (
                      <span className="return-indicator">↵ return</span>
                    )}
                </div>
                {slotLines.includes(index + 1) && (
                  <SlotNote
                    slot={slots.get(index + 1)}
                    indent={line.length - line.trimStart().length}
                  />
                )}
              </Fragment>
            ))}
          </div>
        </div>
      )}
      <div className="code-footer">
        <span>
          <Code2 size={13} /> {p.editing ? "Editing" : "Editable source"}
        </span>
        <span>
          UTF-8 <span className="footer-separator">/</span>{" "}
          {(p.editing ? p.draft : p.code).split("\n").length} lines
        </span>
      </div>
    </section>
  );
}
