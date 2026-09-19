"use client";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, Code2, Pencil, X } from "lucide-react";
import type { ExecutionEvent } from "../trace/events";

function highlight(line: string): ReactNode[] {
  const pattern =
    /(\/\/.*$|`(?:[^`\\]|\\.)*`|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:let|const|function|return|if|else|while|for|do|break|continue|true|false|null|undefined|number|string|boolean)\b|\b\d+(?:\.\d+)?\b|\bconsole\b|\b[a-zA-Z_$][\w$]*(?=\s*\()|[+\-*/<>=!]+)/g;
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
          : /^(let|const|function|return|if|else|while|for|do|break|continue)$/.test(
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
      <span key={index} className={className}>
        {value}
      </span>,
    );
    last = index + value.length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts;
}
type Props = {
  code: string;
  draft: string;
  filename: string;
  editing: boolean;
  event?: ExecutionEvent;
  speed: number;
  errorLine?: number;
  onEdit: () => void;
  onDraft: (code: string) => void;
  onApply: () => void;
  onCancel: () => void;
};
export function CodePanel(p: Props) {
  const scroll = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const reduced = useReducedMotion();
  const activeLine =
    p.event?.type === "loop-back" ? p.event.conditionLine : p.event?.line;
  const lines = p.code.split("\n");
  useEffect(() => {
    if (!activeLine || !scroll.current || p.editing) return;
    const y = (activeLine - 1) * 32;
    if (
      y < scroll.current.scrollTop ||
      y + 64 > scroll.current.scrollTop + scroll.current.clientHeight
    )
      scroll.current.scrollTo({
        top: Math.max(0, y - 80),
        behavior: reduced ? "instant" : "smooth",
      });
  }, [activeLine, p.editing, reduced]);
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
          <textarea
            ref={textarea}
            className="nodrag nopan"
            aria-label="Code editor"
            spellCheck={false}
            value={p.draft}
            onChange={(e) => p.onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Tab" && !e.shiftKey) {
                e.preventDefault();
                const start = e.currentTarget.selectionStart;
                const end = e.currentTarget.selectionEnd;
                p.onDraft(p.draft.slice(0, start) + "  " + p.draft.slice(end));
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
                minHeight: Math.max(lines.length, 7) * 32 + 32,
                "--line-digits": String(lines.length).length,
              } as CSSProperties
            }
          >
            {activeLine && (
              <motion.div
                className="active-line"
                initial={false}
                animate={{ top: (activeLine - 1) * 32 + 16 }}
                transition={{ duration: reduced ? 0 : 0.28 / p.speed }}
              />
            )}
            {activeLine && (
              <motion.div
                className="execution-arrow"
                key={p.event?.id}
                initial={
                  p.event?.type === "loop-back" && !reduced
                    ? { top: (p.event.line - 1) * 32 + 24, x: 0 }
                    : false
                }
                animate={
                  p.event?.type === "loop-back" && !reduced
                    ? {
                        top: [
                          (p.event.line - 1) * 32 + 24,
                          (p.event.line - 1) * 32 + 24,
                          (activeLine - 1) * 32 + 24,
                          (activeLine - 1) * 32 + 24,
                        ],
                        x: [0, -10, -10, 0],
                      }
                    : { top: (activeLine - 1) * 32 + 24, x: 0 }
                }
                transition={{ duration: 0.85 / p.speed }}
              >
                <ArrowRight size={16} />
              </motion.div>
            )}
            {lines.map((line, index) => (
              <div
                className={`code-line ${activeLine === index + 1 ? "is-active" : ""} ${p.errorLine === index + 1 ? "has-error" : ""}`}
                key={index}
                data-line={index + 1}
              >
                <span className="line-number">{index + 1}</span>
                <code data-anchor={`code-${index + 1}`}>
                  {highlight(line) || " "}
                </code>
                {p.event?.type === "return" &&
                  p.event.callerLine === index + 1 && (
                    <span className="return-indicator">↵ return</span>
                  )}
              </div>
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
          {p.code.split("\n").length} lines
        </span>
      </div>
    </section>
  );
}
