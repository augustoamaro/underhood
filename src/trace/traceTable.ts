import {
  formatValue,
  initialState,
  type ExecutionEvent,
  type HeapObject,
  type RuntimeState,
  type TraceStep,
} from "./events";

/** A variable, or a heap box, as a column of the table. */
export type TraceColumn = {
  /** "global:i", "add:a", or a box's id, "#1". */
  key: string;
  label: string;
  /** "global", "add()", or "heap". */
  group: string;
  kind: "variable" | "box";
};
/** What a row shows in one place, and the step that wrote it. */
export type TraceCell = { text: string; step: number };
/** One execution of one program line. */
export type TraceRow = {
  line: number;
  /** The stack frame the line ran in. */
  frame: string;
  /** The steps it spans: seeking to `last` shows the whole row. */
  first: number;
  last: number;
  check: TraceCell[];
  /** Every write a line makes to a column, in order: a row read partway
   * through shows the last one made by then. */
  cells: Record<string, TraceCell[]>;
  output: TraceCell[];
  /** Every column that holds a value when the row ends, and that value: a
   * row the line did not write still reads as the whole state. In a shared
   * column (recursion), the innermost call's. */
  live: Record<string, string>;
};
export type TraceTable = { columns: TraceColumn[]; rows: TraceRow[] };

/** Steps that only move between scopes, loop turns or calls. They open no
 * row: they fall on a closing brace, or change nothing a table would show.
 * A function's parameters are written on the line that called it. */
const STRUCTURAL = new Set<ExecutionEvent["type"]>([
  "function-declare",
  "function-enter",
  "loop-initialize",
  "loop-body-enter",
  "loop-update",
  "loop-back",
  "loop-exit",
  "function-exit",
  "scope-exit",
  // The event loop's work, not a line: picking up a callback, and a function
  // that stops at `await` (it has left the stack, so the step would be
  // credited to whatever runs next).
  "dequeued",
  "await",
  "complete",
  "error",
]);
/** A new loop turn, even within one line, closes a row that holds something. */
const turns = (event: ExecutionEvent) =>
  event.type === "loop-body-enter" ||
  event.type === "loop-update" ||
  (event.type === "condition" && !!event.loopId);
const holds = (row: TraceRow) =>
  row.check.length > 0 ||
  row.output.length > 0 ||
  Object.keys(row.cells).length > 0;

/**
 * The run as a dry run table: one row per line executed, one column per
 * variable and per heap box. Each step's state is compared with the one
 * before, so a value shows however it was written, and every cell keeps the
 * step that wrote it: the table can be read as of any step.
 */
export function traceTable(steps: TraceStep[]): TraceTable {
  // Insertion order is column order: globals first, then each function's
  // group as it is first entered.
  const groups = new Map<string, TraceColumn[]>([["global", []]]);
  const boxes: TraceColumn[] = [];
  // Each box's text as last written, and the snapshot object it came from.
  const shown = new Map<string, { object: HeapObject; text: string }>();
  const formatted = new WeakMap<HeapObject, string>();
  const textOf = (object: HeapObject, heap: HeapObject[]) => {
    let text = formatted.get(object);
    if (text === undefined) {
      text = formatValue({ kind: "ref", id: object.id }, heap);
      formatted.set(object, text);
    }
    return text;
  };
  const owner = new Map<string, TraceColumn>();
  const rows: TraceRow[] = [];
  let row: TraceRow | undefined;
  let closed = true;
  let before: RuntimeState = initialState;
  steps.forEach(({ event, state }, step) => {
    // A call already has its callee's frame on the stack; the line is the
    // caller's.
    const frame =
      state.stack.at(event.type === "function-call" ? -2 : -1) ??
      initialState.stack[0];
    // An implicit return, or a bare `return;`, says nothing worth a row, and
    // neither does the runtime's own work: the event loop calling what it
    // picked up, or a function at `await` scheduling its way back.
    const after = steps[step - 1]?.event.type;
    const silent =
      STRUCTURAL.has(event.type) ||
      (event.type === "return" && event.value === undefined) ||
      (event.type === "function-call" && after === "dequeued") ||
      (event.type === "queued" && after === "await");
    if (turns(event) && row && holds(row)) closed = true;
    // After the wait, nothing belongs to the row that scheduled the work: a
    // callback's parameters open a row in the callback's own frame.
    if (event.type === "dequeued") row = undefined;
    const open = () => {
      const opened: TraceRow = {
        line: event.line,
        frame: frame.id,
        first: step,
        last: step,
        check: [],
        cells: {},
        output: [],
        live: {},
      };
      rows.push(opened);
      row = opened;
      closed = false;
      return opened;
    };
    if (
      !silent &&
      (closed || !row || row.line !== event.line || row.frame !== frame.id)
    )
      open();
    // What a step writes belongs to the row it falls in, which then lasts
    // until that step.
    const into = () => {
      const current = row ?? open();
      current.last = Math.max(current.last, step);
      return current;
    };
    if (!silent) into();
    const write = (column: TraceColumn, text: string) => {
      const cells = into().cells;
      (cells[column.key] ??= []).push({ text, step });
    };
    // A variable's column is its function's, fixed where it first appears.
    const columnOf = (id: string, name: string) => {
      const known = owner.get(id);
      if (known) return known;
      const global = frame.id === "global";
      const group = global ? "global" : `${frame.name}()`;
      const key = `${global ? "global" : frame.name}:${name}`;
      const list = groups.get(group) ?? [];
      groups.set(group, list);
      let column = list.find((c) => c.key === key);
      if (!column) {
        column = { key, label: name, group, kind: "variable" };
        list.push(column);
      }
      owner.set(id, column);
      return column;
    };
    // An assignment writes its value even when it is the same one, as it
    // would be written on paper.
    const touched =
      event.type === "assign" || event.type === "declare"
        ? event.variableId
        : undefined;
    const was = new Map(
      before.contexts.flatMap((context) =>
        context.variables.map((v) => [v.id, formatValue(v.value)] as const),
      ),
    );
    for (const context of state.contexts)
      for (const variable of context.variables) {
        if (variable.kind === "function") continue;
        const text = formatValue(variable.value);
        if (was.get(variable.id) === text && variable.id !== touched) continue;
        write(columnOf(variable.id, variable.name), text);
      }
    // A box shows its contents one level deep: a change inside a nested box
    // is that box's, not its holder's. A box that did not change is the same
    // snapshot object as a step before, so it is not formatted again.
    if (state.heap !== before.heap)
      for (const object of state.heap) {
        const known = shown.get(object.id);
        if (known?.object === object) continue;
        const text = textOf(object, state.heap);
        shown.set(object.id, { object, text });
        if (known?.text === text) continue;
        let column = boxes.find((c) => c.key === object.id);
        if (!column) {
          column = {
            key: object.id,
            label: object.id,
            group: "heap",
            kind: "box",
          };
          boxes.push(column);
        }
        write(column, text);
      }
    // As the Console card prints it: strings bare, objects as they were.
    const printed = new Set(before.console.map((entry) => entry.id));
    for (const entry of state.console)
      if (!printed.has(entry.id))
        into().output.push({
          text: entry.values
            .map((value, i) =>
              typeof value === "string"
                ? value
                : (entry.previews?.[i] ?? formatValue(value)),
            )
            .join(" "),
          step,
        });
    if (event.type === "condition")
      into().check.push({
        // `while (true)` needs no arrow: the test is its own answer.
        text:
          event.expression === String(event.result)
            ? event.expression
            : `${event.expression} → ${event.result}`,
        step,
      });
    if (event.type === "return" && !silent)
      into().check.push({ text: `← ${formatValue(event.value)}`, step });
    before = state;
  });
  // Only the final state of a row is displayed. Building it at every
  // intermediate step repeated the same full snapshot and allocations.
  // Contexts run outer to inner: the innermost recursive call wins.
  for (const row of rows) {
    const state = steps[row.last].state;
    for (const context of state.contexts)
      for (const variable of context.variables) {
        const column = owner.get(variable.id);
        if (column) row.live[column.key] = formatValue(variable.value);
      }
    for (const object of state.heap)
      row.live[object.id] = textOf(object, state.heap);
  }
  return { columns: [...[...groups.values()].flat(), ...boxes], rows };
}
