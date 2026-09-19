import { formatValue, type ExecutionEvent, type TraceStep } from "./events";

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

export type LineSubstitution = { start: number; end: number; text: string };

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
    const text = i < index || settled ? substitution(event) : undefined;
    if (text === undefined) continue;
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
    active.push({ ...span, text });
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
    out += line.slice(at, s.start) + s.text;
    at = s.end;
  }
  return out + line.slice(at);
}
