import {
  formatValue,
  isClassValue,
  isFunctionValue,
  isReference,
  type ExecutionEvent,
  type TraceStep,
} from "./events";

/**
 * What the marked code turns into once this step is done: a name becomes its
 * value, a test becomes its answer, a call becomes what it returned. Reading
 * code is, to a large extent, doing this in your head.
 */
export function substitution(event?: ExecutionEvent): string | undefined {
  switch (event?.type) {
    case "read":
    case "evaluate":
    case "interpolate":
    case "function-exit":
    case "property-read":
    case "heap-allocate":
      return formatValue(event.value);
    case "condition":
      return String(event.result);
    default:
      return;
  }
}

/**
 * What a name the learner wrote becomes on the line. A value takes its place;
 * a function keeps it (`setN(1)`, never `ƒ setState(value)(1)`); a name that
 * reaches a box keeps it too, with the box's id beside it (`same` #1), so the
 * line still reads as written while it says where the name leads.
 */
function rewrite(
  event: ExecutionEvent,
): { text: string; keep?: true } | undefined {
  if (event.type === "read" || event.type === "property-read") {
    const value = event.value;
    if (isFunctionValue(value) || isClassValue(value)) return undefined;
    if (isReference(value)) return { text: value.id, keep: true };
  }
  const text = substitution(event);
  return text === undefined ? undefined : { text };
}

export type LineSubstitution = {
  start: number;
  end: number;
  text: string;
  /** The code stays as written, and `text` is a mark beside it. */
  keep?: true;
};

/**
 * Everything the current visit to a line has worked out so far, as
 * replacements in the line's own columns. A statement is evaluated inside
 * out, so a later, wider replacement absorbs the narrower ones within it:
 * `a + b * 2` becomes `2 + 3 * 2`, then `2 + 6`, then `8`.
 */
export function lineSubstitutions(
  steps: TraceStep[],
  index: number,
  settled: boolean,
): LineSubstitution[] {
  const current = steps[index];
  if (!current) return [];
  const line = current.event.line;
  const depth = current.state.stack.length;
  // The visit reaches back while execution stays on this line, or is away
  // inside a call this line made.
  let first = index;
  while (first > 0) {
    const previous = steps[first - 1];
    const away = previous.state.stack.length > depth;
    if (!away && previous.event.line !== line) break;
    if (previous.state.stack.length < depth) break;
    first--;
  }
  let active: LineSubstitution[] = [];
  for (let i = first; i <= index; i++) {
    const { event, state } = steps[i];
    if (state.stack.length !== depth || event.line !== line || !event.span)
      continue;
    const span = event.span;
    if (event.type === "assign" || event.type === "declare") {
      // The name being written is a place, not a value: `i++` never reads as
      // `4++`. Whatever was substituted at its very start is put back.
      active = active.filter((s) => s.start !== span.start);
      continue;
    }
    const rewritten = i < index || settled ? rewrite(event) : undefined;
    if (rewritten === undefined) continue;
    if (
      active.some(
        (s) =>
          s.start < span.end &&
          span.start < s.end &&
          !(span.start <= s.start && s.end <= span.end),
      )
    )
      continue; // partial overlap: leave the line as it is
    active = active.filter(
      (s) => !(span.start <= s.start && s.end <= span.end),
    );
    active.push({ ...span, ...rewritten });
  }
  return active.sort((a, b) => a.start - b.start);
}
export function applySubstitutions(
  line: string,
  substitutions: LineSubstitution[],
): string {
  let out = "",
    at = 0;
  for (const s of substitutions) {
    out +=
      line.slice(at, s.start) + (s.keep ? line.slice(s.start, s.end) : s.text);
    at = s.end;
  }
  return out + line.slice(at);
}
