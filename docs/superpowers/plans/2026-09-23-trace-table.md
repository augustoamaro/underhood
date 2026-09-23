# Trace table Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Trace table" canvas card that fills in a dry run table (_teste de mesa_) as the program runs: one row per line executed, one column per variable and per heap box, with condition results and output.

**Architecture:** A pure function, `traceTable(steps)`, walks the recorded trace once. It compares each step's state with the one before, and every cell keeps the step that wrote it. A card then draws the table as of the current step. The card joins the canvas the way the Steps card does: a layout slot in the column left of the code, a toggle in the canvas's "…" menu, and no part in journeys. The interpreter does not change.

**Tech Stack:** TypeScript, React 19, Next.js 16, @xyflow/react (canvas), lucide-react (icons), Vitest (+ jsdom for component tests), Prettier, ESLint.

**Spec:** `docs/trace-table-design.md`

## Global Constraints

- The interpreter (`src/interpreter/**`) and the trace types (`src/trace/events.ts`) do not change.
- UI copy is English. Card and toggle name: `Trace table`. Empty text: `Each line the program runs becomes a row here.` Hidden rows note: `{n} earlier rows`.
- The card exists only in JS·TS mode (`mode === "js"`). It starts off, and its toggle is absent in React mode.
- Card size: width `CARD_WIDTH` (385 px), height `TABLE_HEIGHT = 400` px.
- The card draws at most 200 rows (`WINDOW = 200`): the last ones up to the current step.
- Left column order, top down: Steps (when on), Trace table (when on), Program input. Consecutive cards are `CARD_GAP` (44 px) apart.
- The card is never dimmed by Focus path, never a transfer's origin or destination, and never framed by Follow.
- Style follows the surrounding code: comments in the same voice (why, not what), names from the domain, Prettier formatting.
- Commits: Portuguese summary in the repo's style (`js-underhood: …`), ending with `Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>`.
- Commands: tests `npx vitest run <file>`, all tests `npm test`, types `npm run typecheck`, lint `npm run lint`, format `npx prettier --write <files>`.

## Review Focus

- **Stepping back into the middle of a line:** the row shows only the cells written up to that step, and the highlighted value in each column moves back too. Tested in Task 3, "draws only the rows reached…".
- **A long loop (400 turns, ~1200 rows):** the table is built in one pass; the card draws the last 200 rows and says how many are hidden. Tested in Task 1, "builds a long run's table in one pass", and Task 3, "keeps only the last 200 rows…".
- **A run that stops on a runtime error, or waits for a prompt:** the table ends at the last recorded step, without inventing rows. Tested in Task 1, "stops where a runtime error ends the run" and "keeps a row for a prompt still waiting".
- **Timers and the event loop:** the event loop picking up a callback is not a row; the callback's lines are. Tested in Task 1, "leaves the event loop out…".
- **Switching to React mode and back:** the card and its toggle disappear in React mode, and the table is rebuilt for the new program when you switch back. Checked in Task 5, step 3 (Chrome), since the canvas has no unit test harness.

---

## File Structure

- **Create** `src/trace/traceTable.ts`: the pure derivation (types plus `traceTable`). No React.
- **Create** `tests/trace-table.test.ts`: derivation tests on real traces from `interpret`.
- **Modify** `src/animation/canvasLayout.ts`:
  - a `"table"` card area and `TABLE_HEIGHT`;
  - the left column stacking in `arrangedPlain`;
  - a `hasTable` flag through `arranged`, `layoutBounds` and `layoutFor`.
- **Modify** `tests/canvas-layout.test.ts`: tests for the left column.
- **Create** `src/visualization/TraceTablePanel.tsx`: the card, drawing a `TraceTable` as of a step.
- **Create** `src/app/styles/17-trace-table.css`: the card's styles.
- **Modify** `src/app/globals.css`: import the new stylesheet.
- **Create** `tests/trace-table-panel.test.tsx`: component tests in jsdom.
- **Modify** `src/visualization/ExecutionCanvas.tsx`: the `tablePanel` prop, label, render case, exclusions, toggle, and state and layout wiring.
- **Modify** `src/App.tsx`: build the table once per trace in JS·TS mode, and pass the card.
- **Modify** `ROADMAP.md`, `README.md`: record the feature.

---

### Task 1: Derive the trace table from a trace

**Files:**

- Create: `src/trace/traceTable.ts`
- Test: `tests/trace-table.test.ts`

**Interfaces:**

- Consumes: `formatValue`, `initialState`, `ExecutionEvent`, `RuntimeState` and `TraceStep` from `src/trace/events.ts`, and `interpret(code, { inputs })` from `src/interpreter/interpreter.ts` (tests only).
- Produces:
  - `export type TraceColumn = { key: string; label: string; group: string; kind: "variable" | "box" }`
  - `export type TraceCell = { text: string; step: number }`
  - `export type TraceRow = { line: number; frame: string; first: number; last: number; check: TraceCell[]; cells: Record<string, TraceCell>; output: TraceCell[] }`
  - `export type TraceTable = { columns: TraceColumn[]; rows: TraceRow[] }`
  - `export function traceTable(steps: TraceStep[]): TraceTable`

Column keys are `"global:<name>"` for globals, `"<function name>:<name>"` for a function's parameters and locals, and the box id (`"#1"`) for heap boxes. Groups are `"global"`, `"<function name>()"`, and `"heap"`.

- [ ] **Step 1: Write the failing tests**

Create `tests/trace-table.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { traceTable } from "../src/trace/traceTable";

const table = (code: string, inputs?: string[]) =>
  traceTable(interpret(code, { inputs }).steps);
/** Rows as a teacher would read them: the line, what it decided, what it
 * wrote, what it printed. */
const rows = (code: string, inputs?: string[]) =>
  table(code, inputs).rows.map((row) => ({
    line: row.line,
    check: row.check.map((cell) => cell.text),
    cells: Object.fromEntries(
      Object.entries(row.cells).map(([key, cell]) => [key, cell.text]),
    ),
    output: row.output.map((cell) => cell.text),
  }));
const row = (
  line: number,
  cells: Record<string, string> = {},
  check: string[] = [],
  output: string[] = [],
) => ({ line, check, cells, output });

const WHILE =
  "let i = 0, s = 0;\nwhile (i < 3) {\n  s += i;\n  i++;\n}\nconsole.log(s);";
const ADD =
  "function add(a, b) {\n  return a + b;\n}\nconst r = add(1, 2);\nconst q = add(r, 4);";
const REFERENCE =
  "const list = [1, 2];\nconst same = list;\nsame[2] = 3;\nconsole.log(list);";
const COUNTER =
  "let count = 0;\nfunction inc() {\n  count++;\n}\ninc();\ninc();";
const FACTORIAL =
  "function fat(n) {\n  if (n <= 1) return 1;\n  return n * fat(n - 1);\n}\nconst r = fat(3);";
const LONG = "let s = 0;\nfor (let i = 0; i < 400; i++) {\n  s += i;\n}";

describe("trace table rows", () => {
  it("writes a while loop line by line, the condition on every turn", () => {
    expect(rows(WHILE)).toEqual([
      row(1, { "global:i": "0", "global:s": "0" }),
      row(2, {}, ["i < 3 → true"]),
      // s += i with s = 0 and i = 0 still writes 0, as on paper.
      row(3, { "global:s": "0" }),
      row(4, { "global:i": "1" }),
      row(2, {}, ["i < 3 → true"]),
      row(3, { "global:s": "1" }),
      row(4, { "global:i": "2" }),
      row(2, {}, ["i < 3 → true"]),
      row(3, { "global:s": "3" }),
      row(4, { "global:i": "3" }),
      row(2, {}, ["i < 3 → false"]),
      row(6, {}, [], ["3"]),
    ]);
  });

  it("gives each turn of a one-line for loop its own rows", () => {
    expect(rows("let s = 0;\nfor (let i = 0; i < 2; i++) s += i;")).toEqual([
      row(1, { "global:s": "0" }),
      row(2, { "global:i": "0" }),
      row(2, {}, ["i < 2 → true"]),
      row(2, { "global:s": "0" }),
      row(2, { "global:i": "1" }),
      row(2, {}, ["i < 2 → true"]),
      row(2, { "global:s": "1" }),
      row(2, { "global:i": "2" }),
      row(2, {}, ["i < 2 → false"]),
    ]);
  });

  it("puts arguments on the call's line and returns in Check", () => {
    expect(rows(ADD)).toEqual([
      row(4, { "add:a": "1", "add:b": "2" }),
      row(2, {}, ["← 3"]),
      row(4, { "global:r": "3" }),
      row(5, { "add:a": "3", "add:b": "4" }),
      row(2, {}, ["← 7"]),
      row(5, { "global:q": "7" }),
    ]);
  });

  it("follows recursion in one column per variable, returns as they come back", () => {
    expect(rows(FACTORIAL)).toEqual([
      row(5, { "fat:n": "3" }),
      row(2, {}, ["n <= 1 → false"]),
      row(3, { "fat:n": "2" }),
      row(2, {}, ["n <= 1 → false"]),
      row(3, { "fat:n": "1" }),
      row(2, {}, ["n <= 1 → true", "← 1"]),
      row(3, {}, ["← 2"]),
      row(3, {}, ["← 6"]),
      row(5, { "global:r": "6" }),
    ]);
  });

  it("shows a reference as the way to a box, and the box's contents in its own column", () => {
    expect(rows(REFERENCE)).toEqual([
      row(1, { "#1": "[1, 2]", "global:list": "→ #1" }),
      row(2, { "global:same": "→ #1" }),
      // Writing through `same` changes the box, not either name.
      row(3, { "#1": "[1, 2, 3]" }),
      row(4, {}, [], ["[1, 2, 3]"]),
    ]);
  });

  it("writes a global changed inside a function in the global column", () => {
    expect(rows(COUNTER)).toEqual([
      row(1, { "global:count": "0" }),
      row(5),
      row(3, { "global:count": "1" }),
      row(6),
      row(3, { "global:count": "2" }),
    ]);
  });

  it("reads `while (true)` without an arrow", () => {
    expect(
      rows(
        "let i = 0;\nwhile (true) {\n  if (i === 2) break;\n  i++;\n}",
      ).slice(0, 3),
    ).toEqual([
      row(1, { "global:i": "0" }),
      row(2, {}, ["true"]),
      row(3, {}, ["i === 2 → false"]),
    ]);
  });

  it("prints output as the Console card does: strings bare", () => {
    expect(
      rows(
        'const n = 5;\nif (n > 3) {\n  console.log("big");\n} else {\n  console.log("small");\n}',
      ),
    ).toEqual([
      row(1, { "global:n": "5" }),
      row(2, {}, ["n > 3 → true"]),
      row(3, {}, [], ["big"]),
    ]);
    expect(
      rows('const name = prompt("Name?");\nconsole.log("Hi", name);', ["Ana"]),
    ).toEqual([row(1, { "global:name": '"Ana"' }), row(2, {}, [], ["Hi Ana"])]);
  });

  it("keeps a row for a prompt still waiting for its answer", () => {
    expect(
      rows('const name = prompt("Name?");\nconsole.log("Hi", name);'),
    ).toEqual([row(1)]);
  });

  it("stops where a runtime error ends the run", () => {
    expect(rows("let a = 1;\na.b.c = 2;\nlet z = 3;")).toEqual([
      row(1, { "global:a": "1" }),
      row(2),
    ]);
  });

  it("leaves the event loop out: a callback's lines are rows, its pickup is not", () => {
    expect(
      rows(
        "console.log(1);\nsetTimeout(() => {\n  console.log(3);\n}, 0);\nconsole.log(2);",
      ),
    ).toEqual([
      row(1, {}, [], ["1"]),
      row(2),
      row(5, {}, [], ["2"]),
      row(2),
      row(3, {}, [], ["3"]),
    ]);
  });

  it("builds a long run's table in one pass", () => {
    const long = table(LONG).rows;
    // One row for s, one for i = 0, then condition, s and i on every turn,
    // and the last condition.
    expect(long).toHaveLength(1203);
    expect(long.at(-1)!.check.map((cell) => cell.text)).toEqual([
      "i < 400 → false",
    ]);
  });

  it("keeps every cell inside its row's steps, so seeking to the row's end shows it all", () => {
    for (const code of [WHILE, ADD, REFERENCE, COUNTER, FACTORIAL])
      for (const r of table(code).rows)
        for (const cell of [
          ...Object.values(r.cells),
          ...r.check,
          ...r.output,
        ]) {
          expect(cell.step).toBeGreaterThanOrEqual(r.first);
          expect(cell.step).toBeLessThanOrEqual(r.last);
        }
  });
});

describe("trace table columns", () => {
  it("lists globals, then each function's group in call order, then boxes", () => {
    expect(
      table(ADD).columns.map(({ key, group, kind }) => [key, group, kind]),
    ).toEqual([
      ["global:r", "global", "variable"],
      ["global:q", "global", "variable"],
      ["add:a", "add()", "variable"],
      ["add:b", "add()", "variable"],
    ]);
    expect(
      table(REFERENCE).columns.map(({ key, group, kind }) => [
        key,
        group,
        kind,
      ]),
    ).toEqual([
      ["global:list", "global", "variable"],
      ["global:same", "global", "variable"],
      ["#1", "heap", "box"],
    ]);
  });

  it("gives a declared function no column", () => {
    expect(table(COUNTER).columns.map((column) => column.key)).toEqual([
      "global:count",
    ]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run tests/trace-table.test.ts`
Expected: FAIL. The import of `../src/trace/traceTable` cannot be resolved.

- [ ] **Step 3: Write the implementation**

Create `src/trace/traceTable.ts`:

```ts
import {
  formatValue,
  initialState,
  type ExecutionEvent,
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
  cells: Record<string, TraceCell>;
  output: TraceCell[];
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
  "dequeued",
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
    // An implicit return, or a bare `return;`, says nothing worth a row.
    const silent =
      STRUCTURAL.has(event.type) ||
      (event.type === "return" && event.value === undefined);
    if (turns(event) && row && holds(row)) closed = true;
    const open = () => {
      const opened: TraceRow = {
        line: event.line,
        frame: frame.id,
        first: step,
        last: step,
        check: [],
        cells: {},
        output: [],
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
        into().cells[columnOf(variable.id, variable.name).key] = {
          text,
          step,
        };
      }
    // A box shows its contents one level deep: a change inside a nested box
    // is that box's, not its holder's.
    const had = new Map(
      before.heap.map((object) => [
        object.id,
        formatValue({ kind: "ref", id: object.id }, before.heap),
      ]),
    );
    for (const object of state.heap) {
      const text = formatValue({ kind: "ref", id: object.id }, state.heap);
      if (had.get(object.id) === text) continue;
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
      into().cells[column.key] = { text, step };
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
  return { columns: [...[...groups.values()].flat(), ...boxes], rows };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run tests/trace-table.test.ts`
Expected: PASS, 15 tests.

If a row expectation differs, compare it with the trace's events before changing the code. Print them with `interpret(code).steps.map((s) => [s.event.line, s.event.type, s.state.stack.at(-1)?.id])`. The expectations above were produced by this exact algorithm against the current interpreter.

- [ ] **Step 5: Type-check, format and commit**

```bash
npx prettier --write src/trace/traceTable.ts tests/trace-table.test.ts
npm run typecheck
git add src/trace/traceTable.ts tests/trace-table.test.ts
git commit -m "js-underhood: deriva a tabela de teste de mesa do trace" -m "Uma linha por linha executada, uma coluna por variável e por caixa do heap, condições e retornos em Check e a saída como o Console mostra. Cada célula guarda o passo que a escreveu." -m "Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>"
```

---

### Task 2: Make room for the table in the canvas layout

**Files:**

- Modify: `src/animation/canvasLayout.ts` (the `CardArea` union, `layouts`, the constants, `cardHeights`, `arranged`, `arrangedPlain`, `layoutBounds`, `layoutFor`)
- Test: `tests/canvas-layout.test.ts`

**Interfaces:**

- Consumes: the existing `CARD_GAP`, `STEPS_HEIGHT` and `INPUT_HEIGHT` in the same file.
- Produces:
  - `CardArea` includes `"table"`
  - `export const TABLE_HEIGHT = 400`
  - `arranged(kind, hasHeap, hasSteps = true, hasLoop = false, hasReact = false, hasTable = false): Layout`
  - `layoutBounds(layout, hasInput = false, hasHeap = false, hasSteps = true, hasLoop = false, hasTable = false)`
  - `layoutFor(width, height, hasInput = false, hasHeap = false, hasSteps = true, hasTable = false): LayoutKind`

Existing callers keep working: every new parameter is last and defaults to `false`.

- [ ] **Step 1: Write the failing tests**

In `tests/canvas-layout.test.ts`, extend the import from `../src/animation/canvasLayout` with `STEPS_HEIGHT` and `TABLE_HEIGHT`. The import already has `arranged`, `CARD_GAP`, `layoutBounds` and `layouts`:

```ts
import {
  arranged,
  CARD_GAP,
  canvasFrame,
  canvasCardSize,
  followCanvasTarget,
  followCameraDuration,
  layoutBounds,
  layoutFor,
  layouts,
  settle,
  STEPS_HEIGHT,
  TABLE_HEIGHT,
} from "../src/animation/canvasLayout";
```

Then add this `describe` block after the first `describe("canvas layout", …)` block:

```ts
describe("the column left of the code", () => {
  it.each(["grid", "row"] as const)(
    "stacks the steps, the trace table and the program's input in %s",
    (kind) => {
      const { positions } = arranged(kind, false, true, false, false, true);
      expect(positions.table.x).toBe(positions.steps.x);
      expect(positions.input.x).toBe(positions.steps.x);
      expect(positions.table.y).toBe(
        positions.steps.y + STEPS_HEIGHT + CARD_GAP,
      );
      expect(positions.input.y).toBe(
        positions.table.y + TABLE_HEIGHT + CARD_GAP,
      );
      const boxes = layoutBounds(
        arranged(kind, true, true, false, false, true),
        true,
        true,
        true,
        false,
        true,
      ).boxes;
      for (const a of boxes)
        for (const b of boxes)
          if (a !== b)
            expect(
              a.x + a.width <= b.x ||
                b.x + b.width <= a.x ||
                a.y + a.height <= b.y ||
                b.y + b.height <= a.y,
            ).toBe(true);
    },
  );

  it("moves the trace table to the top when the steps card is off", () => {
    const { positions } = arranged("grid", false, false, false, false, true);
    expect(positions.table).toEqual(layouts.grid.positions.steps);
    expect(positions.input.y).toBe(positions.table.y + TABLE_HEIGHT + CARD_GAP);
  });

  it("leaves every arrangement as it was while the trace table is off", () => {
    for (const kind of ["grid", "row"] as const) {
      expect(arranged(kind, false, true).positions.input).toEqual(
        layouts[kind].positions.input,
      );
      expect(arranged(kind, false, false).positions.input).toEqual(
        layouts[kind].positions.steps,
      );
    }
  });

  it("counts the trace table in the scene only while it is on", () => {
    const off = layoutBounds(arranged("grid", false, true), true);
    const on = layoutBounds(
      arranged("grid", false, true, false, false, true),
      true,
      false,
      true,
      false,
      true,
    );
    expect(on.boxes).toHaveLength(off.boxes.length + 1);
    expect(on.height).toBeGreaterThan(off.height);
    expect(on.width).toBe(off.width);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run tests/canvas-layout.test.ts`
Expected: FAIL. `TABLE_HEIGHT` is not exported, and `positions.table` is undefined.

- [ ] **Step 3: Implement**

In `src/animation/canvasLayout.ts`:

(a) Add `"table"` to the union:

```ts
export type CardArea =
  | "steps"
  | "table"
  | "input"
  | "code"
  | "memory"
  | "evaluation"
  | "stack"
  | "console"
  | "heap"
  | "loop"
  | "components"
  | "browser";
```

(b) In both `layouts.grid.positions` and `layouts.row.positions`, add the table's default slot as the **last** entry, after `browser`. Some tests map boxes to ids by key order, so it must stay last:

```ts
      // Under the steps, above what the program asks; placed by `arranged`.
      table: { x: -415, y: 479 },
```

(c) Next to `STEPS_HEIGHT`, add:

```ts
export const TABLE_HEIGHT = 400;
```

and add to `cardHeights`:

```ts
  table: TABLE_HEIGHT,
```

(d) Replace the start of `arrangedPlain`, the signature and the `base` computation, with the column stacking. Keep the rest (`withLoop`, heap shift) as it is:

```ts
function arrangedPlain(
  kind: LayoutKind,
  hasHeap: boolean,
  hasSteps = true,
  hasLoop = false,
  hasTable = false,
): Layout {
  // Left of the code, top down: the steps, the trace table, then what the
  // program asks. A card that is off leaves its place to the ones below.
  const top = layouts[kind].positions.steps;
  const positions = { ...layouts[kind].positions };
  let y = top.y;
  for (const [area, on, height] of [
    ["steps", hasSteps, STEPS_HEIGHT],
    ["table", hasTable, TABLE_HEIGHT],
    ["input", true, INPUT_HEIGHT],
  ] as const) {
    positions[area] = { x: top.x, y };
    if (on) y += height + CARD_GAP;
  }
  const base: Layout = { ...layouts[kind], positions };
```

The old `// Without the steps card, what the program asks takes its place.` block is covered: with Steps and the table off, input lands at `top.y`.

(e) Thread the flag through `arranged`:

```ts
export function arranged(
  kind: LayoutKind,
  hasHeap: boolean,
  hasSteps = true,
  hasLoop = false,
  hasReact = false,
  hasTable = false,
): Layout {
  const plain = arrangedPlain(kind, hasHeap, hasSteps, hasLoop, hasTable);
```

(The rest of `arranged` is unchanged.)

(f) `layoutBounds`: add the parameter and the filter:

```ts
export function layoutBounds(
  layout: Layout,
  hasInput = false,
  hasHeap = false,
  hasSteps = true,
  hasLoop = false,
  hasTable = false,
) {
  const areas = (Object.keys(layout.positions) as CardArea[]).filter(
    (area) =>
      (hasInput || area !== "input") &&
      (hasHeap || area !== "heap") &&
      (hasLoop || area !== "loop") &&
      (hasTable || area !== "table") &&
      area !== "components" &&
      area !== "browser" &&
      (hasSteps || area !== "steps"),
  );
```

(g) `layoutFor`: add the parameter and pass it on:

```ts
export function layoutFor(
  width: number,
  height: number,
  hasInput = false,
  hasHeap = false,
  hasSteps = true,
  hasTable = false,
): LayoutKind {
  if (width <= 0 || height <= 0) return "grid";
  const fit = (kind: LayoutKind) => {
    const bounds = layoutBounds(
      arranged(kind, hasHeap, hasSteps, false, false, hasTable),
      hasInput,
      hasHeap,
      hasSteps,
      false,
      hasTable,
    );
    return Math.min(width / bounds.width, height / bounds.height);
  };
  return fit("row") > fit("grid") ? "row" : "grid";
}
```

`CARD_GAP` is declared further down the file. That is fine: `arrangedPlain` only reads it when called, after the module has loaded.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run tests/canvas-layout.test.ts`
Expected: PASS, all existing tests plus the 5 new ones.

Also run `npm run typecheck`. `ExecutionCanvas.tsx` builds `cardLabels: Record<CardArea, string>`, so it now fails with "Property 'table' is missing". Add `table: "Trace table",` to `cardLabels` in `src/visualization/ExecutionCanvas.tsx`, right after `steps: "Steps",`, and re-run. Expected: no errors.

- [ ] **Step 5: Format and commit**

```bash
npx prettier --write src/animation/canvasLayout.ts tests/canvas-layout.test.ts src/visualization/ExecutionCanvas.tsx
git add src/animation/canvasLayout.ts tests/canvas-layout.test.ts src/visualization/ExecutionCanvas.tsx
git commit -m "js-underhood: abre espaço para o Trace table na coluna do código" -m "Steps, Trace table e entrada do programa se empilham à esquerda do código; um card desligado cede o lugar aos de baixo." -m "Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>"
```

---

### Task 3: The Trace table card

**Files:**

- Create: `src/visualization/TraceTablePanel.tsx`
- Create: `src/app/styles/17-trace-table.css`
- Modify: `src/app/globals.css` (add the import after `16-steps.css`)
- Test: `tests/trace-table-panel.test.tsx`

**Interfaces:**

- Consumes: `TraceTable`, `TraceRow` and `TraceCell` from `src/trace/traceTable.ts` (Task 1).
- Produces: `export function TraceTablePanel(props: { table: TraceTable; index: number; onSeek: (index: number) => void }): JSX.Element`

- [ ] **Step 1: Write the failing tests**

Create `tests/trace-table-panel.test.tsx`:

```tsx
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { traceTable, type TraceTable } from "../src/trace/traceTable";
import { TraceTablePanel } from "../src/visualization/TraceTablePanel";

const tableOf = (code: string) => traceTable(interpret(code).steps);
const loop = tableOf(
  "let i = 0, s = 0;\nwhile (i < 3) {\n  s += i;\n  i++;\n}\nconsole.log(s);",
);

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function render(
  index: number,
  table: TraceTable = loop,
  onSeek = vi.fn(),
) {
  await act(async () =>
    root.render(createElement(TraceTablePanel, { table, index, onSeek })),
  );
  return onSeek;
}
const bodyRows = () => [...host.querySelectorAll("tbody tr")];
const texts = (row: Element) =>
  [...row.children].map((cell) => cell.textContent);
const names = () =>
  [...host.querySelectorAll("thead tr:last-child th")].map(
    (th) => th.textContent,
  );

describe("Trace table card", () => {
  it("says what it will hold before the first step", async () => {
    await render(-1);
    expect(host.textContent).toContain(
      "Each line the program runs becomes a row here.",
    );
    expect(bodyRows()).toHaveLength(0);
  });

  it("draws only the rows reached, and a column once something is written in it", async () => {
    // Step 0 declares i; s follows at step 1, on the same line.
    await render(0);
    expect(bodyRows()).toHaveLength(1);
    expect(names()).toEqual(["Line", "Check", "i", "Output"]);
    expect(texts(bodyRows()[0])).toEqual(["1", "", "0", ""]);
    await render(1);
    expect(names()).toEqual(["Line", "Check", "i", "s", "Output"]);
    expect(texts(bodyRows()[0])).toEqual(["1", "", "0", "0", ""]);
    // Back at step 0, the row is again only as far as that step.
    await render(0);
    expect(texts(bodyRows()[0])).toEqual(["1", "", "0", ""]);
  });

  it("marks the current row and the current value in each column", async () => {
    // The fourth row is `i++` on the first turn: i becomes 1.
    await render(loop.rows[3].last);
    const drawn = bodyRows();
    expect(drawn).toHaveLength(4);
    expect(drawn[3].getAttribute("aria-current")).toBe("step");
    expect(drawn[0].hasAttribute("aria-current")).toBe(false);
    // Columns: Line, Check, i, s, Output.
    const i = (row: Element) => row.children[2];
    expect(i(drawn[3]).hasAttribute("data-current")).toBe(true);
    expect(i(drawn[0]).textContent).toBe("0");
    expect(i(drawn[0]).hasAttribute("data-current")).toBe(false);
  });

  it("seeks to a row's last step from its line, or from anywhere on it", async () => {
    const onSeek = await render(loop.rows.at(-1)!.last);
    act(() => bodyRows()[2].querySelector("button")!.click());
    expect(onSeek).toHaveBeenLastCalledWith(loop.rows[2].last);
    act(() => (bodyRows()[4].children[3] as HTMLElement).click());
    expect(onSeek).toHaveBeenLastCalledWith(loop.rows[4].last);
    expect(onSeek).toHaveBeenCalledTimes(2);
  });

  it("groups columns under the scope they belong to", async () => {
    const add = tableOf(
      "function add(a, b) {\n  return a + b;\n}\nconst r = add(1, 2);\nconst q = add(r, 4);",
    );
    await render(add.rows.at(-1)!.last, add);
    expect(
      [...host.querySelectorAll("thead tr:first-child th")].map((th) => [
        th.textContent,
        th.getAttribute("colspan"),
      ]),
    ).toEqual([
      ["", "2"],
      ["global", "2"],
      ["add()", "2"],
      ["", null],
    ]);
    expect(names()).toEqual(["Line", "Check", "r", "q", "a", "b", "Output"]);
  });

  it("keeps only the last 200 rows of a long run, and says how many are hidden", async () => {
    const long = tableOf(
      "let s = 0;\nfor (let i = 0; i < 400; i++) {\n  s += i;\n}",
    );
    await render(long.rows.at(-1)!.last, long);
    expect(bodyRows()).toHaveLength(200);
    expect(host.textContent).toContain("1003 earlier rows");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run tests/trace-table-panel.test.tsx`
Expected: FAIL. `../src/visualization/TraceTablePanel` cannot be resolved.

- [ ] **Step 3: Implement the card**

Create `src/visualization/TraceTablePanel.tsx`:

```tsx
"use client";
import { useEffect, useMemo, useRef } from "react";
import { Table2 } from "lucide-react";
import type { TraceCell, TraceTable } from "../trace/traceTable";

/** How many rows stay drawn: a long loop would bury the recent ones. */
const WINDOW = 200;

/**
 * The run as a dry run table: one row per line executed, one column per
 * variable and per box, filled in as far as the step being shown. Each
 * column's latest value stands out; the ones above it are spent.
 */
export function TraceTablePanel({
  table,
  index,
  onSeek,
}: {
  table: TraceTable;
  index: number;
  onSeek: (index: number) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // Rows that have begun by this step; the last of them is the one running.
  const reached = useMemo(() => {
    let end = 0;
    while (end < table.rows.length && table.rows[end].first <= index) end++;
    return end;
  }, [table, index]);
  // Each column's latest write so far: its step marks the current value, and
  // a column with none yet is not drawn.
  const latest = useMemo(() => {
    const at = new Map<string, number>();
    for (const row of table.rows.slice(0, reached))
      for (const [key, cell] of Object.entries(row.cells))
        if (cell.step <= index) at.set(key, cell.step);
    return at;
  }, [table, index, reached]);
  const columns = table.columns.filter((column) => latest.has(column.key));
  const groups = columns.reduce<{ label: string; span: number }[]>(
    (all, column) => {
      const last = all.at(-1);
      if (last?.label === column.group) last.span++;
      else all.push({ label: column.group, span: 1 });
      return all;
    },
    [],
  );
  const first = Math.max(0, reached - WINDOW);
  const rows = table.rows.slice(first, reached);
  const seen = (cells: TraceCell[]) => cells.filter((c) => c.step <= index);
  useEffect(() => {
    const box = scroller.current;
    const row = box?.querySelector<HTMLElement>('tr[aria-current="step"]');
    const grid = row?.closest("table");
    if (!box || !row || !grid) return;
    // Offsets, not screen boxes: the canvas around the card may be zoomed.
    const head = grid.tHead?.offsetHeight ?? 0;
    const top = grid.offsetTop + row.offsetTop;
    if (top - head < box.scrollTop) box.scrollTop = top - head;
    else if (top + row.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = top + row.offsetHeight - box.clientHeight;
  }, [index, reached]);
  return (
    <section className="panel table-panel" aria-label="Trace table">
      <div className="panel-heading">
        <h2>
          <Table2 size={15} /> Trace table
        </h2>
        <span className="count-badge">{reached}</span>
      </div>
      {reached === 0 ? (
        <p className="table-empty">
          Each line the program runs becomes a row here.
        </p>
      ) : (
        <div className="table-scroll" ref={scroller}>
          {first > 0 && <p className="table-earlier">{first} earlier rows</p>}
          <table className="trace-table">
            <thead>
              <tr className="table-groups">
                <th colSpan={2} />
                {groups.map((group, i) => (
                  <th key={i} colSpan={group.span}>
                    {group.label}
                  </th>
                ))}
                <th />
              </tr>
              <tr>
                <th scope="col">Line</th>
                <th scope="col">Check</th>
                {columns.map((column) => (
                  <th
                    scope="col"
                    key={column.key}
                    className={column.kind === "box" ? "table-box" : undefined}
                  >
                    {column.label}
                  </th>
                ))}
                <th scope="col">Output</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr
                  key={row.first}
                  aria-current={first + i === reached - 1 ? "step" : undefined}
                  onClick={() => onSeek(row.last)}
                >
                  <th scope="row">
                    <button
                      type="button"
                      title={`Go to line ${row.line}, step ${row.last + 1}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSeek(row.last);
                      }}
                    >
                      {row.line}
                    </button>
                  </th>
                  <td className="table-check">
                    {seen(row.check).map((cell) => (
                      <div key={cell.step}>{cell.text}</div>
                    ))}
                  </td>
                  {columns.map((column) => {
                    const cell = row.cells[column.key];
                    const shown = cell && cell.step <= index;
                    return (
                      <td
                        key={column.key}
                        className="table-value"
                        data-current={
                          shown && latest.get(column.key) === cell.step
                            ? true
                            : undefined
                        }
                      >
                        {shown ? cell.text : ""}
                      </td>
                    );
                  })}
                  <td className="table-output">
                    {seen(row.output).map((cell) => (
                      <div key={cell.step}>{cell.text}</div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
```

`key={cell.step}` is unique within a Check or Output cell: one step writes at most one condition, one return and one console entry to a row. A condition and a return never come from the same step.

Create `src/app/styles/17-trace-table.css`:

```css
/* Trace table card: the run as a dry run table. */
.execution-canvas .table-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
}
.runtime-card[data-card="table"] {
  height: 100%;
}
.table-empty {
  margin: auto;
  max-width: 26ch;
  text-align: center;
  font-size: 11px;
  color: var(--muted);
}
.table-scroll {
  /* The table's offsets are measured from here when following the run. */
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-width: thin;
}
.table-earlier {
  margin: 0;
  padding: 6px 12px;
  font-size: 11px;
  color: var(--muted);
}
.trace-table {
  border-collapse: separate;
  border-spacing: 0;
  font: 11px var(--mono);
  color: #b9bccb;
  white-space: nowrap;
}
.trace-table th,
.trace-table td {
  padding: 4px 10px;
  text-align: left;
  font-weight: 400;
  border-bottom: 1px solid #262a35;
}
/* The names stay above the rows, and the line numbers beside them. */
.trace-table thead {
  position: sticky;
  top: 0;
  z-index: 2;
}
.trace-table thead th {
  background: #18191f;
  font: 11px var(--sans);
  color: var(--muted);
}
.trace-table thead tr:last-child th {
  color: #d6d1e7;
  font-family: var(--mono);
}
.trace-table .table-groups th {
  padding-bottom: 0;
  border-bottom: 0;
  font-size: 10px;
}
.trace-table .table-box {
  color: #9fb4d8;
}
.trace-table th:first-child {
  position: sticky;
  left: 0;
  z-index: 1;
  background: #18191f;
}
.trace-table thead th:first-child {
  z-index: 3;
}
.trace-table tbody th button {
  padding: 0;
  border: 0;
  background: none;
  font: 11px var(--sans);
  color: var(--muted);
  cursor: pointer;
}
.trace-table tbody tr {
  cursor: pointer;
}
.trace-table tbody tr:hover > * {
  background: #232631;
}
.trace-table tbody tr[aria-current="step"] > * {
  background: #a596fa14;
}
.trace-table tbody tr[aria-current="step"] th {
  box-shadow: inset 2px 0 var(--violet);
}
.trace-table tbody tr[aria-current="step"] th button {
  color: var(--text);
}
/* Spent values are the screen's version of crossing them out. */
.trace-table .table-value {
  color: #6f7384;
}
.trace-table .table-value[data-current] {
  color: var(--text);
}
.trace-table .table-check {
  color: #c9c3e6;
}
.trace-table .table-output {
  color: var(--green);
}
```

In `src/app/globals.css`, after `@import "./styles/16-steps.css";`, add:

```css
@import "./styles/17-trace-table.css";
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run tests/trace-table-panel.test.tsx`
Expected: PASS, 6 tests.

- [ ] **Step 5: Format, lint and commit**

```bash
npx prettier --write src/visualization/TraceTablePanel.tsx src/app/styles/17-trace-table.css src/app/globals.css tests/trace-table-panel.test.tsx
npm run typecheck && npm run lint
git add src/visualization/TraceTablePanel.tsx src/app/styles/17-trace-table.css src/app/globals.css tests/trace-table-panel.test.tsx
git commit -m "js-underhood: card do Trace table" -m "Desenha a tabela até o passo atual, com a linha em andamento parcial, o valor atual de cada coluna em destaque, colunas agrupadas por escopo e só as 200 linhas mais recentes." -m "Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>"
```

---

### Task 4: Put the card on the canvas

**Files:**

- Modify: `src/visualization/ExecutionCanvas.tsx`
- Modify: `src/App.tsx`

**Interfaces:**

- Consumes:
  - `TABLE_HEIGHT` and the `hasTable` parameters of `arranged` and `layoutFor` (Task 2);
  - `TraceTablePanel` (Task 3);
  - `traceTable` (Task 1).
- Produces: the `ExecutionCanvas` prop `tablePanel?: ReactNode`, present only in JS·TS mode.

- [ ] **Step 1: Wire the canvas**

In `src/visualization/ExecutionCanvas.tsx`:

(a) Add `Table2` to the `lucide-react` import (keep alphabetical order: after `RotateCcw`), and add `TABLE_HEIGHT` to the `../animation/canvasLayout` import (after `STEPS_HEIGHT`).

(b) In `Props`, after `stepsPanel`:

```ts
  /** JS·TS only: the run as a dry run table, one row per line executed. */
  tablePanel?: ReactNode;
```

(c) In `RuntimeCard`, replace the dimming rule and its comment:

```ts
// The steps and the trace table are records, never part of a journey:
// they stay readable.
const dimmed =
  p.focus &&
  !!transfer &&
  !source &&
  !destination &&
  data.area !== "steps" &&
  data.area !== "table";
```

and in the render chain, right after the `steps` case:

```tsx
      ) : data.area === "table" ? (
        p.tablePanel
```

(d) In `CanvasTools`:

- add props `table: boolean;` and `onTable?: () => void;` to both the destructuring and the type;
- change the `active` filter's type guard to `Exclude<CardArea, "steps" | "table">`, and its comment to "Every area a value can travel to is a card; the steps and the table are not.";
- after the "Steps card" button, add:

```tsx
{
  onTable && (
    <button
      aria-label="Trace table"
      aria-pressed={table}
      title="Fill in a dry run table as the program runs"
      onClick={onTable}
    >
      <Table2 size={15} />
      <span>Trace table</span>
    </button>
  );
}
```

(e) In `CanvasScene`, next to the steps state (`stepsChoice`, `showSteps`, `hasSteps`):

```ts
// Off until asked for, and only where there is a table to show.
const [tableChoice, setTableChoice] = useState(false);
const showTable = tableChoice && !!p.tablePanel;
const hasTable = useRef(false);
```

In `arrange()`, pass the flag:

```ts
      ? layoutFor(
          box.width,
          box.height,
          hasInput.current,
          hasHeap.current,
          hasSteps.current,
          hasTable.current,
        )
```

```ts
        position: arranged(
          kind,
          hasHeap.current,
          hasSteps.current,
          hasLoop.current,
          hasReact.current,
          hasTable.current,
        ).positions[n.data.area],
```

In the effect that sets the refs and re-arranges, add `hasTable.current = showTable;` and add `showTable` to its dependency list:

```ts
useEffect(() => {
  hasInput.current = showInput;
  hasHeap.current = showHeap;
  hasLoop.current = showLoop;
  hasReact.current = showReact;
  hasSteps.current = showSteps;
  hasTable.current = showTable;
  arrangeLatest.current();
}, [showInput, showHeap, showSteps, showLoop, showReact, showTable]);
```

In the `shown` memo, add a case after the `steps` one:

```ts
              : n.id === "table"
                ? {
                    ...n,
                    hidden: !showTable,
                    style: cardSize(CARD_WIDTH, TABLE_HEIGHT),
                  }
```

and add `showTable` to that memo's dependency list, after `showSteps`.

In the `<CanvasTools … />` element, after `onSteps={…}`:

```tsx
          table={showTable}
          onTable={
            p.tablePanel ? () => setTableChoice(!showTable) : undefined
          }
```

- [ ] **Step 2: Wire the app**

In `src/App.tsx`:

- change the React import to `import { useEffect, useMemo, useState, useSyncExternalStore } from "react";`
- add `import { traceTable } from "./trace/traceTable";` after the `./trace/describeEvent` import;
- add `import { TraceTablePanel } from "./visualization/TraceTablePanel";` after the `StepsPanel` import.

Right after the `useExecutionSession(…)` call's closing `);`, add:

```ts
// One pass over the whole run; stepping only changes how much of it shows.
const table = useMemo(
  () => (mode === "js" ? traceTable(trace.steps) : undefined),
  [mode, trace.steps],
);
```

and in the `<ExecutionCanvas …>` props, after `stepsPanel={…}`:

```tsx
              tablePanel={
                table ? (
                  <TraceTablePanel table={table} index={index} onSeek={seek} />
                ) : undefined
              }
```

- [ ] **Step 3: Check types, lint and the whole suite**

Run: `npm run typecheck && npm run lint && npm test`
Expected: no type errors, no lint errors, and every test passing (the suite had 449 tests before this plan; it gains the tests from Tasks 1 to 3).

- [ ] **Step 4: Format and commit**

```bash
npx prettier --write src/visualization/ExecutionCanvas.tsx src/App.tsx
git add src/visualization/ExecutionCanvas.tsx src/App.tsx
git commit -m "js-underhood: liga o Trace table ao canvas" -m "Um botão no menu … liga o card no modo JS·TS; ele fica à esquerda do código, nunca é esmaecido nem destino de uma viagem, e a tabela é calculada uma vez por programa." -m "Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>"
```

---

### Task 5: Verify in Chrome and record it

**Files:**

- Modify: `ROADMAP.md` (the "6. Dry run table" section)
- Modify: `README.md` (the feature list, if it lists the cards)

- [ ] **Step 1: Start the app**

```bash
npx next dev --port 3123
```

Open `http://localhost:3123` in Chrome, through browser-harness as in `CLAUDE.md`.

- [ ] **Step 2: Check the examples on desktop (2560×937 and 1440×900)**

For each check, turn on "Trace table" in the canvas's "…" menu:

1. **"While loop" example:** step through.
   - Rows appear line by line, with the condition in Check on every turn and the current row highlighted.
   - Each column's current value stands out and the older ones are dimmed.
   - Step back: the rows and highlights follow.
   - Click a row: the run seeks to it.
2. **"Value vs reference" example:** `list` and `same` show `→ #1`, and the `#1` column changes on `same[2] = 3`.
3. **"Functions" example:** arguments appear on the call's line under the function's group, and returns appear in Check.
4. **Layout:**
   - With Steps on, the table sits under it in the column left of the code. With Steps off, it moves to the top.
   - Nothing overlaps.
   - Focus path never dims it, and Follow never frames it.
   - "Show card" lists "Trace table" while it is on, and choosing it frames the card.

- [ ] **Step 3: Check React mode and back**

Switch to React. The "Trace table" toggle is absent, and so is the card.

Switch back to JS·TS and load another example. The table shows that program, not the previous one.

- [ ] **Step 4: Check a phone (390×844, emulated)**

The card takes the screen's width, and the table scrolls sideways with the Line column fixed.

- [ ] **Step 5: Record it**

In `ROADMAP.md`, retitle `### 6. Dry run table (idea, not started)` to `### 6. Trace table (done)`. Replace its "To decide before building" list with one paragraph:

```markdown
A Trace table card (the "…" menu, JS·TS mode) fills in a dry run table as the
program runs: one row per line executed, with conditions and returns in Check,
one column per variable grouped by scope, one per heap box, and the output. The
design is in `docs/trace-table-design.md`. Left for later: filling in the next
row as a Predict exercise, and React mode.
```

In `README.md`:

- In the paragraph that begins "The canvas opens on a readable view…", change "holds Follow, Steps, Focus and Reset positions." to "holds Follow, Steps, Trace table, Focus and Reset positions." Right after that sentence, add: "**Trace table** (JS·TS) fills in a dry run table as the program runs: one row per line executed, conditions and returns, one column per variable and per heap box, and the output. Clicking a row goes to it."
- In the file list, after the `src/visualization/StepsPanel.tsx` entry, add: "- `src/trace/traceTable.ts`, `src/visualization/TraceTablePanel.tsx`: the run as a dry run table, derived once from the trace and drawn as of the current step."

- [ ] **Step 6: Run everything and commit**

```bash
npm run typecheck && npm run lint && npm test
npx prettier --write ROADMAP.md README.md
git add ROADMAP.md README.md
git commit -m "docs: registra o Trace table no roadmap" -m "Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>"
```
