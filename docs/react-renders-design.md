# Why a component rendered (R10)

Approved on 2026-09-24. React mode only.

## The problem this solves

A learner sees a component run again and cannot tell why. The visualizer
already knows: every render has a reason (`mount`, `state` or `parent`), but
the step only says "its state changed" or "its parent rendered", and nothing
counts renders. That leaves out the lesson that makes `React.memo`, `useMemo`
and `useCallback` mean anything: a child renders again whenever its parent
does, even when every prop is the same. Without seeing that, the three are
decoration.

So R10 shows, for every render, **what caused it**, **how many times** each
component has rendered, and then the three tools that avoid a render, each
with the difference visible.

## What the learner sees

### The reason, in the step

| Cause                     | Step title                                                                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| First time                | `Render Counter: call it like any function.` (as today)                                                                                              |
| Its own state             | `Render Counter again: setCount(1) asked for it (line 7).` With several requests in one handler: `…: setCount and setName asked for it.`             |
| Its reducer               | `Render Todos again: dispatch({type: "add"}) asked for it (line 12).`                                                                                |
| Its parent, props changed | `Render Row again: its parent List rendered, and label changed ("a" → "b").`                                                                         |
| Its parent, same props    | `Render Row again: its parent List rendered. Its props are the same as before.` The detail names the tool: `React.memo(Row) would skip this render.` |
| Skipped by memo           | `Row does not render: memo found the same props.` (a step of its own, see below)                                                                     |

### The count, in the Components card

Each component shows how many times it has rendered, `Row ×3`, and a short
reason chip for its latest render: `mount`, `state` (its own state or
reducer), `props` (its parent rendered and a prop changed), `parent` (its
parent rendered, same props) or `skipped` (memo kept it).
Components that rendered in the current commit flash once, the way React
DevTools highlights updates. A component skipped by `memo` shows its chip
as `skipped` and does not flash.

### The three tools

- **`React.memo(Row)`** (also `memo(Row)` after `import { memo }`): when the
  parent renders, Row renders only if some prop changed, compared one by one
  with `Object.is`. Its own state still renders it.
- **`useMemo(() => value, deps)`**: works the value out on the first render
  and again only when a dependency changed; otherwise the step says
  `useMemo #2: the dependencies are the same, so it keeps 16.` The function
  runs as a visible call when it runs.
- **`useCallback(fn, deps)`**: hands back the same function while the
  dependencies are the same. Together with `memo`, this is what lets a child
  receiving a callback be skipped: the example shows the child rendering
  every time without `useCallback`, and being skipped with it.

## The model

### A render records its cause

The `render` event's `reason` becomes a `cause`:

```ts
type RenderCause =
  | { kind: "mount" }
  | {
      kind: "state";
      asked: { hook: HookKind; index: number; line: number; call: string }[];
      /** Its parent rendered in the same flush: one render, both causes. */
      parent?: string;
    }
  | {
      kind: "parent";
      parent: string;
      changed: { name: string; before: string; after: string }[];
    }
  | { kind: "memo-skip"; parent: string };
```

- **state**: each setter and `dispatch` call appends to the instance's
  `asked` list (hook, index, line, the call as written: `setCount(1)`);
  `flushRenders` hands the list to the render and clears it.
- **parent**: before the instance's props are replaced, the old and new
  props are compared by name with `Object.is` (`sameValue`). `changed` lists
  the ones that differ, formatted for the step. An empty list means "same
  props".
- A component with its own state asked for _and_ a parent render renders
  once: the cause is `state`, with `parent` filled in, and the step mentions
  both.

### Counts and the commit round

`Instance` gains `renders: number` and `lastCause`. `TreeNode` (the
Components card's view) gains `renders`, `cause` (the chip text) and
`round`: the serial of the flush that last rendered it. The card flashes a
node whose `round` equals the latest round in the state.

### Stable setters (a fix this depends on)

Today `useState` makes a new setter on every render. React guarantees the
same function every time, and `memo` relies on it: a setter passed down as a
prop would otherwise count as a changed prop on every render. The setter is
made once, on the first render, and kept on the hook, as `dispatch` already
is.

### React.memo

`memo(Component)` returns a function value marked in the function table as a
memoized wrapper of `Component` (`{ memoOf: fnId }`). Rendering an element of
that type:

1. With an instance kept from the last render, not dirty, and every prop the
   same by `Object.is`: no render. The instance keeps its previous rendered
   output, a `render-skip` event is emitted with the `memo-skip` cause, and
   the Components card counts nothing.
2. Otherwise the wrapped function renders, as any component.

Identity: the wrapper is made once, where the program calls `memo`, so the
instance matching by function id keeps working.

### useMemo and useCallback

Two more hook kinds, `memo` and `callback`, in the same one-slot-per-call
order as the others. Each keeps `deps` and compares them item by item with
`Object.is`; no deps array means "every render", an empty one "only the
first". `useMemo` calls its function (a visible call) only when it must;
`useCallback` stores the function it was given only when it must, and hands
back the stored one otherwise. Their steps say which happened and why.

## Testing

- Interpreter tests for each cause, the counts, the chip text, stable
  setters, `memo` skipping and not skipping, `useMemo` recomputing and
  reusing, `useCallback` keeping identity.
- Parity with the real React: each program logs from inside its components;
  the interaction parity test already captures logs, and compares ours with
  React's after the same clicks. Render counts must match exactly.
- The Components card: a render test for the count, the chip and the flash.

## Phases

| Phase | Scope                                                                       | Done when                                                                                                        |
| ----- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| R10a  | Causes in the step, counts and chips in the Components card, stable setters | Every render step names its cause; counts match the real React's render logs on the existing examples            |
| R10b  | `React.memo` / `memo`                                                       | A memoized child with the same props is skipped with its own step, and renders when a prop changes; parity holds |
| R10c  | `useMemo`, `useCallback`                                                    | Both keep or recompute as React does, visibly; with `memo`, a callback prop stops forcing the child to render    |
| R10d  | An example, "Why it rendered", and the help text                            | The example shows a child rendering for nothing, then skipped with `memo` and `useCallback`                      |

## Left out

- Context as a cause: it arrives with R8 (`useContext`), which adds a fourth
  kind, `context`.
- Timings, the profiler, and `StrictMode`'s double render.
- The DOM card (decided the same day: a card of its own, below the Browser
  card) is a separate phase; it will mark what each commit touched.
