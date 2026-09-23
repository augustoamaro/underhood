# Trace table

A dry run table (_teste de mesa_) that fills itself in as the program runs.
Roadmap item 6.

## Why

Before visualizers, students learned to follow a program on paper: one column
per variable, one row per line executed, each new value written under the last.
The canvas shows the same run as motion. The trace table puts the two side by
side, so the paper exercise and the animation read as one thing: what the
teacher would write on the board, line by line, in step with the canvas.

It is a reference to watch, not an exercise. The learner does not fill it in;
that could come later, with Predict.

## What the learner sees

A **Trace table** card on the canvas, switched on from the canvas's "…" menu,
right under "Steps card". It starts off, and it exists only in JS·TS mode: in
React mode, `useState` values live outside the variables and every render makes
new ones, so a table would mislead.

```
 Line  Check           i   s   Output
 1                     0   0
 2     i < 3 → true
 3                         0
 4                     1
 2     i < 3 → true
 3                         1
 4                     2
 ...
 2     i < 3 → false
 6                             3
```

### Columns

From left to right:

- **Line**: the program line that ran.
- **Check**: what that line decided, such as `i < 3 → true`, or what it
  returned, such as `← 3`. A test that is its own answer reads as it is:
  `while (true)` shows `true`. An implicit return, or a bare `return;`, shows
  nothing.
- **One column per variable**, grouped under the scope it was declared in:
  `global` first, then one group per function (`add()`), holding its
  parameters and locals. Every call of a function shares that function's
  columns, and two loops with `let i` in one function share one `i`. The same
  name in two functions is two columns. A variable changed from elsewhere, as
  when `inc()` updates a global `count`, is written in the column of the scope
  it was declared in. Declared functions (`function add`) get no column; a
  `let`/`const` holding a function does.
- **One column per heap box** (`#1`), showing its contents one level deep:
  `[1, 2, 3]`, `{list: → #1}`. A variable that holds an array or object shows
  only its reference (`→ #1`). So `same[2] = 3` changes the `#1` column, not
  `list` or `same`: two names, one box, as on the canvas.
- **Output**: what `console.log` printed on that line, as the Console card shows
  it: strings bare, objects as they looked when printed.

In order:

1. Line and Check
2. The `global` variables
3. Each function's group, in the order the functions are first entered
4. The boxes
5. Output

Within a group, columns appear in the order their variables or boxes first
appear.

### Rows

A row is one execution of one program line, as on paper:

- A new row starts when the line changes, or when the running function (the top
  of the call stack) changes. Moving between block scopes does not start one.
- Inside a single line, loop turns still read as separate rows. A loop
  condition, entering a loop's body and a `for` update each close the current
  row when it already holds something; the next step starts a new one. So
  `for (let i = 0; i < 2; i++) s += i;` reads as rows `i 0`, `i < 2 → true`,
  `s 0`, `i 1`, `i < 2 → true`, and so on.
- Structural steps never open a row by themselves. These are entering a loop
  body, looping back, leaving a loop, entering or leaving a function, the event
  loop picking up a callback, and completion. They fall on the closing `}`, only
  change the block, or are the runtime's work rather than a line.
- A call's arguments are written on the line that made the call, under the
  function's group, as a teacher writes them. The function's own lines follow
  as rows of their own.
- A line that ran but changed nothing (a bare call) keeps its row, with empty
  cells.

### Cells

- A row shows only what changed on it, as on paper. An assignment always
  writes its value, even when it is the same one: `s += i` with both at 0 still
  writes `s 0`.
- In each column, the value that is current at the step being shown stands out.
  The older values above it are dimmed, the screen's version of crossing them
  out.
- If the current step is partway through a line, that row shows only what has
  happened so far.

### Behaviour

- **Growing with the run:** rows appear as the run advances. The current row is
  highlighted and kept in view by scrolling, as the Steps card does.
- **Seeking:** clicking a row seeks to its last step.
- **Card roles:** the card is never dimmed by Focus path, never the origin or
  destination of a transfer, and never framed by Follow. It is listed in the
  "Show card" menu.
- **Long runs:** only the last ~200 rows up to the current step are drawn, with a
  note saying how many earlier rows are not shown.
- **Before the first step:** the card reads "Each line the program runs becomes a
  row here."

### Placement

The card goes in the column left of the code, stacked in this order:

1. Trace table
2. Steps (when on)
3. Program input (when the program prompts)

The table only shows when the learner asks for it, so it takes the top, level
with the code, where the camera keeps it. Below the Steps card it would fall
under the fold on an ordinary desktop, since Steps is on by default on wide
screens. Settling already pushes the cards below down when one grows.

Width and scrolling:

- The card has the standard width (385 px) and the Steps card's height (400 px).
- The table scrolls both ways inside it, with the header rows (group, then name)
  and the Line column fixed.
- On a phone the card takes the screen's width, like every other card.

## How it works

### `src/trace/traceTable.ts`

A pure function with no React:

```ts
type TraceColumn = {
  key: string; // "global:i", "add:a", "#1"
  label: string; // "i", "a", "#1"
  group: string; // "global", "add()", "heap"
  kind: "variable" | "box";
};
type TraceCell = { text: string; step: number };
type TraceRow = {
  line: number;
  frame: string; // the stack frame's id when the row began
  first: number; // step indices the row spans
  last: number;
  check: TraceCell[];
  cells: Record<string, TraceCell>;
  output: TraceCell[];
};
type TraceTable = { columns: TraceColumn[]; rows: TraceRow[] };

function traceTable(steps: TraceStep[]): TraceTable;
```

It walks the steps once. Each step's state is compared with the step before:

- Variables are compared by id. A variable's value is formatted without the heap,
  so a reference reads `→ #1`. The variable's column key is fixed where the
  variable first appears: the function on top of the stack at that step, or
  `global`. A `function`-kind binding is skipped.
- Heap boxes are compared by their formatted contents (`formatValue(ref, heap)`).
  A change inside a nested box shows only in that box's column.
- Console entries are compared by id. The text is taken from the entry's
  `previews`, falling back to `formatValue`.

Events add what state comparison cannot see:

- `condition` → Check `expression → result`
- `return` → Check `← value`

Every cell remembers the step that wrote it, so the card can cut the table at
any step, partway through a row included, without recomputing.

### `src/visualization/TraceTablePanel.tsx`

The card. It takes `{ table, index, onSeek }` and draws:

- the rows with `first ≤ index`;
- in them, the cells with `step ≤ index`.

It highlights the current row and the current value in each column, and calls
`onSeek(row.last)` on click. It follows `StepsPanel`: the same scrolling to the
current row and the same kind of window over a long run.

### Canvas

The card is added the way the Steps card is:

- `canvasLayout.ts`: `CardArea` gains `"table"`, with a position in both
  arrangements, a height, and a `hasTable` flag through `arranged`, `layoutBounds`
  and `layoutFor`.
- `ExecutionCanvas.tsx`: a `tablePanel` prop, the "Trace table" label, the menu
  toggle, the render case, and the same exclusions the Steps card has (dimming,
  transfer targets).

### `App.tsx`

`traceTable(trace.steps)` is memoized once per trace. The card is passed only in
JS·TS mode. Seeking, stepping back and breakpoints change only `index`.

### Edge cases

- **Runtime errors:** a program that stops on an error has a table up to its last
  step.
- **Long runs:** the 5000-event limit keeps the table linear to build, and the card
  draws at most ~200 rows.

## Testing

### `tests/trace-table.test.ts`

Uses `interpret(code)`, as the other trace tests do. It covers:

- a `while` loop: rows by line, the condition turn by turn, cells only where
  something changed;
- a one-line `for` loop: one row per condition, body and update;
- value and reference: `list` and `same` hold `→ #1`, and `same[2] = 3` writes
  only the `#1` column;
- a function: arguments on the call's line under `add()`, `← 3` in Check, the
  result declared under `global`, and a second call reusing `add()`'s columns;
- recursion, with one column for `n` across calls;
- a runtime error, a pending prompt, and a timer callback;
- a closure updating a global, written in the global column;
- output;
- no column for a declared function.

### Component test (jsdom)

- Only rows up to the index are drawn, and a partial row shows only its cells so
  far.
- The current row and current values are marked.
- A click seeks to the row's last step.

### Layout tests

Steps, Trace table and Program input stack in the left column without overlap,
in both arrangements and with Steps off.

### In Chrome

The "While loop", "Value vs reference" and "Functions" examples, on desktop and
on a phone.

## Later

- Predict on the table: the learner fills in the next row before stepping.
- React mode, once hook state has a place in it.
