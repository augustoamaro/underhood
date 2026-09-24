# Why it rendered (R10) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every render step in React mode names its cause, the Components card counts renders and shows a cause chip, and `React.memo`, `useMemo` and `useCallback` work as React's do, each with the difference visible.

**Architecture:** The interpreter already renders with a reason (`mount`, `state`, `parent`). The reason becomes a `RenderCause`, built in `renderInstance`. It is built from what the instance's setters asked for (`Instance.asked`) and from comparing the old and new props. Counts, the chip and the commit round live on the `TreeNode`, which the snapshot already clones. `memo` is a native wrapper function whose table entry points at the component. `renderList` skips a kept, clean, same-props instance and reuses its old `Rendered` output. `patch` learns to treat an already-placed node as kept. `useMemo` and `useCallback` are two more hook kinds that share `useEffect`'s dependency comparison.

**Tech Stack:** TypeScript, React 19, Next.js 16, Babel parser, Vitest (+ jsdom), live React for parity tests.

**Spec:** `docs/react-renders-design.md`

## Global Constraints

- React mode only; JS·TS mode traces do not change (existing JS tests stay green unchanged).
- Step titles, word for word:
  - First time: `Render Counter: call it like any function.`
  - Its own state: `Render Counter again: setCount(1) asked for it (line 7).`
  - Several requests in one handler: `Render Counter again: setCount and setName asked for it.`
  - Parent, props changed: `Render Row again: its parent List rendered, and label changed ("a" → "b").`
  - Parent, same props: `Render Row again: its parent List rendered. Its props are the same as before.`
  - Skipped: `Row does not render: memo found the same props.`
- The parent-same-props detail names the tool: `React.memo(Row) would skip this render.`
- The chip texts are exactly `mount`, `state`, `props`, `parent`, `skipped`. The count is shown as `×N`.
- Props are compared one by one with `Object.is` semantics (`sameValue`: references, functions and elements by id).
- For `useMemo` and `useCallback`, no deps array means every render, and `[]` means the first render only.
- The kept `useMemo` step reads: `useMemo #2: the dependencies are the same, so it keeps 16.`
- Setters from `useState` are the same function on every render, as `dispatch` already is.
- Render counts match live React's render logs (no StrictMode) in the interaction parity tests.
- UI copy is English. Commits: Portuguese summary in the repo's style (`js-underhood: …`), ending with `Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>`. Commit only when `npm test` has no failures.
- Commands:
  - tests: `npx vitest run <file>`
  - all tests: `npm test`
  - types: `npm run typecheck`
  - lint: `npm run lint`
  - format: `npx prettier --write <files>`

## Review Focus

- **A setter passed down to a `memo` child:** the child is skipped when the parent renders, because the setter is the same function. Tested in Task 3, "skips a memo child given a setter".
- **An inline arrow or object passed to a `memo` child:** the child renders every time, and the step says which prop changed. Tested in Task 3, "renders a memo child whose inline function is new".
- **A `memo` child whose own state was set:** it renders even with the same props, once, with cause `state`. Tested in Task 3, "renders a memo child whose own state changed".
- **A keyed list of `memo` rows reordered:** skipped rows keep their DOM nodes and move to their new places. Tested in Task 3, "moves skipped keyed rows on the page".
- **Stepping back in the timeline:** the count and chip are those of that step, not the latest. Tested in Task 2, "shows the count as of each step".

---

## File Structure

- **Modify** `src/trace/events.ts`:
  - `HookKind` gains `memo` and `callback`.
  - New types `RenderAsk`, `RenderCause` and `RenderChip`, and a `chipOf` helper.
  - `TreeNode` gains `renders`, `cause` and `round`.
  - The `render` event carries `cause`.
  - New `render-skip` event.
  - `hook-state` gains `kept` and `everyRender`.
  - The react snapshot gains `round`.
- **Modify** `src/interpreter/interpreter.ts`: the Instance fields, the causes, the stable setter, the round, `memo`, `useMemo`/`useCallback`, and the patch reuse.
- **Modify** `src/parser/parseCode.ts`: admit `memo`, `useMemo` and `useCallback` in React mode.
- **Modify** `src/trace/describeEvent.ts`: the render titles, `render-skip`, and the memo and callback hook steps.
- **Modify** `src/visualization/ComponentsPanel.tsx` and `src/App.tsx`: the count, the chip, and the flash.
- **Modify** `src/app/styles/15-heap.css`: the count, the chip, and the flash styles.
- **Modify** `src/examples/examples.ts`, `src/components/HelpDialog.tsx` and `ROADMAP.md`: the example, the help text, and the R10 status.
- **Create** `tests/react-r10.test.ts`: interpreter tests.
- **Create** `tests/components-panel.test.tsx`: card tests.
- **Modify** `tests/react-interaction-parity.test.ts` and `tests/react-parity.test.ts`: render-count parity, plus passing `memo`, `useMemo` and `useCallback` to the live React.
- **Modify** `tests/react-r2.test.ts`: `reason` becomes `cause`.

---

### Task 1: Render causes and stable setters (R10a, interpreter)

**Files:**
- Modify: `src/trace/events.ts:22-31` (HookKind, TreeNode), `:273-279` (render event)
- Modify: `src/interpreter/interpreter.ts:86-102` (Instance), `:935-1036` (renderList), `:1038-1131` (renderInstance), `:1145-1217` (useState), `:1225-1300` (useReducer), `:1306-1324` (flushRenders)
- Modify: `src/trace/describeEvent.ts:596-609`
- Modify: `tests/react-r2.test.ts:54,82`
- Test: `tests/react-r10.test.ts`, `tests/react-interaction-parity.test.ts`

**Interfaces:**
- Produces (events.ts):
  ```ts
  export type RenderAsk = { hook: HookKind; index: number; line: number; call: string; name: string };
  export type RenderCause =
    | { kind: "mount" }
    | { kind: "state"; asked: RenderAsk[]; parent?: string }
    | { kind: "parent"; parent: string; changed: { name: string; before: string; after: string }[] }
    | { kind: "memo-skip"; parent: string };
  // render event: { type: "render"; instanceId: string; name: string; cause: RenderCause }
  ```
- Produces (interpreter): `Instance.asked: RenderAsk[]`; `renderList(children, tree, old, parent?: string, shared?)`; `renderInstance(kept, record, tree, parent?: string)`; `private changedProps(before: {name: string; value: Value}[], after: [string, Value][])`; `private propsOf(record): [string, Value][]` (props plus `children`, as `renderInstance` builds them today). The root has no parent. A root component rendered again by a second `render()` call gets the parent `"render()"`.

- [ ] **Step 1: Write the failing tests** in `tests/react-r10.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { describeEvent } from "../src/trace/describeEvent";
import type { DomNode, Interaction } from "../src/trace/events";

const react = (code: string, interactions: Interaction[] = []) =>
  interpret(code, { mode: "react", interactions });
const all = (nodes: DomNode[], tag: string): DomNode[] =>
  nodes.flatMap((n) => [...(n.tag === tag ? [n] : []), ...all(n.children, tag)]);
/** Click the nth button of the page as it stands, one click after another. */
const clicking = (code: string, buttons: number[]) => {
  const done: Interaction[] = [];
  for (const n of buttons) {
    const page = react(code, done).steps.at(-1)!.state.react!.dom;
    done.push({ kind: "click", target: all(page, "button")[n].id });
  }
  const trace = react(code, done);
  expect(trace.error).toBeUndefined();
  return trace;
};
/** The render steps after the last click, as the learner reads them. */
const lastRenders = (trace: ReturnType<typeof react>) => {
  const from = trace.steps.findLastIndex((s) => s.event.type === "interaction");
  return trace.steps
    .slice(from)
    .filter((s) => s.event.type === "render" || s.event.type === "render-skip")
    .map((s) => describeEvent(s.event).title);
};

const list = `function Row({ label }) {
  return <li>{label}</li>;
}
function List() {
  const [n, setN] = useState(0);
  return (
    <div>
      <button onClick={() => setN(n + 1)}>More</button>
      <ul>
        <Row label="a" />
        <Row label={"n" + n} />
      </ul>
    </div>
  );
}
render(<List />);`;

describe("why a component rendered", () => {
  it("names the setter call, and the line it is on", () => {
    expect(lastRenders(clicking(list, [0]))[0]).toBe(
      "Render List again: setN(n + 1) asked for it (line 8).",
    );
  });
  it("names every setter when a handler asks more than once", () => {
    const code = `function Form() {
  const [a, setA] = useState(0);
  const [b, setB] = useState(0);
  return <button onClick={() => { setA(1); setB(1); }}>{a + b}</button>;
}
render(<Form />);`;
    expect(lastRenders(clicking(code, [0]))[0]).toBe(
      "Render Form again: setA and setB asked for it.",
    );
  });
  it("names the dispatch call of a reducer", () => {
    const code = `function Todos() {
  const [n, dispatch] = useReducer((s, a) => s + a.by, 0);
  return <button onClick={() => dispatch({ by: 2 })}>{n}</button>;
}
render(<Todos />);`;
    expect(lastRenders(clicking(code, [0]))[0]).toBe(
      "Render Todos again: dispatch({ by: 2 }) asked for it (line 3).",
    );
  });
  it("says which prop changed, and which children got the same ones", () => {
    const [, same, changed] = lastRenders(clicking(list, [0]));
    expect(same).toBe(
      "Render Row again: its parent List rendered. Its props are the same as before.",
    );
    expect(changed).toBe(
      'Render Row again: its parent List rendered, and label changed ("n0" → "n1").',
    );
  });
  it("names memo in the detail of a render that changed nothing", () => {
    const trace = clicking(list, [0]);
    const step = trace.steps.findLast(
      (s) => s.event.type === "render" && s.event.cause.kind === "parent" && !s.event.cause.changed.length,
    )!;
    expect(describeEvent(step.event).detail).toContain("React.memo(Row) would skip this render.");
  });
  it("renders a child once when both it and its parent asked, and says both", () => {
    const code = `function Child({ onBump }) {
  const [m, setM] = useState(0);
  return <button onClick={() => { setM(m + 1); onBump(); }}>{m}</button>;
}
function Parent() {
  const [n, setN] = useState(0);
  return <div>{n}<Child onBump={() => setN(n + 1)} /></div>;
}
render(<Parent />);`;
    expect(lastRenders(clicking(code, [0]))).toEqual([
      "Render Parent again: setN(n + 1) asked for it (line 7).",
      "Render Child again: setM(m + 1) asked for it (line 3), and its parent Parent rendered.",
    ]);
  });
});

describe("setters stay the same function", () => {
  it("hands back the very same setter on every render", () => {
    const code = `let first;
function App() {
  const [n, setN] = useState(0);
  if (!first) first = setN;
  console.log(first === setN);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}
render(<App />);`;
    const trace = clicking(code, [0, 0]);
    expect(trace.steps.at(-1)!.state.console.map((e) => e.values[0])).toEqual([true, true, true]);
  });
});
```

- [ ] **Step 2: Add the parity test** to `tests/react-interaction-parity.test.ts`, after the last `it`:

```ts
  it("renders each component as many times as React does", async () => {
    const page = await compareWithReact(`function Row({ label }) {
  console.log("Row", label);
  return <li>{label}</li>;
}
function Child({ onBump }) {
  const [m, setM] = useState(0);
  console.log("Child", m);
  return <button id="both" type="button" onClick={() => { setM(m + 1); onBump(); }}>{m}</button>;
}
function List() {
  const [n, setN] = useState(0);
  console.log("List", n);
  return <div>
    <button id="more" type="button" onClick={() => setN(n + 1)}>More</button>
    <ul><Row label="a" /><Row label={"n" + n} /></ul>
    <Child onBump={() => setN(n + 1)} />
  </div>;
}
render(<List />);`);
    await page.interact("more");
    await page.interact("both");
    await page.interact("more");
  });
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `npx vitest run tests/react-r10.test.ts tests/react-interaction-parity.test.ts`
Expected: the title tests FAIL (today's titles say "its state changed"), the setter test FAILS (`[true, false, false]`). The parity test may already pass. It guards the refactor.

- [ ] **Step 4: Types.** In `src/trace/events.ts`, add after `HookKind`:

```ts
/** A setter or dispatch call that asked for a render, as the program wrote it. */
export type RenderAsk = {
  hook: HookKind;
  index: number;
  line: number;
  /** The call as written, `setCount(count + 1)`, or `setCount(…)` when long. */
  call: string;
  /** What was called: `setCount`. */
  name: string;
};
/** Why a component rendered, or did not. */
export type RenderCause =
  | { kind: "mount" }
  | {
      kind: "state";
      asked: RenderAsk[];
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

In the `render` event, replace `reason: "mount" | "state" | "parent";` with `cause: RenderCause;`.

- [ ] **Step 5: Instance and the asked list.** In `interpreter.ts`, add to the `Instance` type after `dirty: boolean;`:

```ts
  /** What its own setters and dispatches asked for since it last rendered. */
  asked: RenderAsk[];
```

Initialise `asked: []` where `renderInstance` creates the instance. Import `RenderAsk` and `RenderCause` from `../trace/events`. Add a helper next to `sameValue`'s users (a private method):

```ts
  /** A setter call as the step names it: short enough to read in a title. */
  private asking(
    hook: HookKind,
    index: number,
    node: t.Node,
    fallback: string,
  ): RenderAsk {
    const call = t.isCallExpression(node) ? node : undefined;
    const name = call ? this.text(call.callee) : fallback;
    const written = call ? this.text(call) : `${fallback}(…)`;
    return {
      hook,
      index,
      line: this.line(node),
      name,
      call: written.length <= 40 && !written.includes("\n") ? written : `${name}(…)`,
    };
  }
```

- [ ] **Step 6: The stable setter.** In `useState`, move the setter into the `if (first)` block and keep it on the slot, as `useReducer` keeps `dispatch`. The first-render block becomes:

```ts
    if (first) {
      const initial = isFunctionValue(given)
        ? (yield* this.callFunction(call, given, [])).value
        : given;
      const slot: Instance["hooks"][number] = {
        kind: "state",
        value: initial,
        pending: [],
      };
      // Made once: the same function on every render, as React promises.
      slot.fn = this.makeNative("setState", ["valor"], (args, node) => {
        if (this.rendering)
          throw new InterpreterError(
            `${instance.node.name} sets its state while it renders, which asks for another render, and another. Set state in a handler instead.`,
            this.line(node),
          );
        const next = args[0]?.value;
        const same =
          !slot.pending.length &&
          !isFunctionValue(next) &&
          sameValue(next, slot.value);
        if (!same) {
          slot.pending.push(next);
          instance.dirty = true;
          instance.asked.push(this.asking("state", index, node, "setState"));
        }
        this.emit(
          {
            type: "state-queue",
            line: this.line(node),
            name: instance.node.name,
            index,
            value: next,
            ...(same ? { same: true } : {}),
          },
          node,
        );
        return { value: undefined, source: { kind: "code", line: this.line(node) } };
      });
      instance.hooks.push(slot);
    }
```

Keep the React shortcut comment above `const same`. Delete the old `const setter = …` block, and return `slot.fn!` in place of `setter`. In `useReducer`'s dispatch, after `instance.dirty = true;`, add:

```ts
        instance.asked.push(this.asking("reducer", index, node, "dispatch"));
```

- [ ] **Step 7: The cause.** Change `renderList`'s `reason` parameter to `parent?: string`, and pass it through unchanged in the fragment and host recursions. For a component, the call becomes:

```ts
      out.push(yield* this.renderInstance(kept, record, tree, parent));
```

In `reactRender`, call `this.renderList([given], this.reactTree, this.rootRendered, undefined)`. In `flushRenders`, call `this.renderInstance(instance, instance.record, holder, undefined)`.

In `renderInstance`, replace the `reason` parameter with `parent?: string`. Extract today's props-plus-children code into `private propsOf(record: ElementRecord): [string, Value][]` and call it. Before `instance.node.props = …`, build the cause from the props the node still holds:

```ts
    const cause: RenderCause = !kept
      ? { kind: "mount" }
      : kept.asked.length
        ? {
            kind: "state",
            asked: kept.asked.splice(0),
            ...(parent ? { parent } : {}),
          }
        : {
            kind: "parent",
            parent: parent ?? "render()",
            changed: this.changedProps(kept.node.props, props),
          };
```

Emit `cause` in place of `reason`. The children's `renderList` call passes `record.tag` (this component's name) as their parent:

```ts
    instance.rendered = yield* this.renderList(
      children,
      instance.node.children,
      instance.rendered,
      record.tag,
    );
```

Add:

```ts
  /** The props that differ from last render, compared as React.memo would. */
  private changedProps(
    before: { name: string; value: Value }[],
    after: [string, Value][],
  ): { name: string; before: string; after: string }[] {
    const names = new Set([...before.map((p) => p.name), ...after.map(([n]) => n)]);
    const changed = [...names].filter(
      (name) =>
        !sameValue(
          before.find((p) => p.name === name)?.value,
          after.find(([n]) => n === name)?.[1],
        ),
    );
    if (!changed.length) return [];
    const heap = this.heapSnapshot();
    return changed.map((name) => ({
      name,
      before: formatValue(before.find((p) => p.name === name)?.value, heap),
      after: formatValue(after.find(([n]) => n === name)?.[1], heap),
    }));
  }
```

Extend `sameValue` so two copies of the same element compare equal:

```ts
const sameValue = (a: Value, b: Value) =>
  (isReference(a) && isReference(b)) ||
  (isFunctionValue(a) && isFunctionValue(b)) ||
  (isElementValue(a) && isElementValue(b))
    ? a.id === b.id
    : Object.is(a, b);
```

- [ ] **Step 8: The step titles.** In `describeEvent.ts`, replace the `render` case:

```ts
    case "render": {
      const { cause, name } = event;
      const parentSaid = (parent: string) =>
        parent === "render()" ? "render() was called again" : `its parent ${parent} rendered`;
      const names = (list: string[]) =>
        list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
      let title: string;
      let detail: string;
      if (cause.kind === "mount") {
        title = `Render ${name}: call it like any function.`;
        detail =
          "A component is a function. React calls it with its props and keeps what it returns: a description of what should be on the page. Nothing is on the page yet.";
      } else if (cause.kind === "state") {
        const [one] = cause.asked;
        const who =
          cause.asked.length === 1
            ? `${one.call} asked for it (line ${one.line})`
            : `${names([...new Set(cause.asked.map((a) => a.name))])} asked for it`;
        title = `Render ${name} again: ${who}${cause.parent ? `, and ${parentSaid(cause.parent)}` : ""}.`;
        detail =
          "Setting state asked React for this render. The function runs again from the top, and each hook hands back what React kept, with what was asked for applied.";
      } else if (cause.kind === "parent" && cause.changed.length) {
        const [one] = cause.changed;
        const what =
          cause.changed.length === 1 && one.name !== "children"
            ? `${one.name} changed (${one.before} → ${one.after})`
            : `${names(cause.changed.map((c) => c.name))} changed`;
        title = `Render ${name} again: ${parentSaid(cause.parent)}, and ${what}.`;
        detail =
          "When a component renders, React renders every component in what it returned. This time a prop is different, so there is something new to show.";
      } else {
        title = `Render ${name} again: ${parentSaid(cause.kind === "parent" ? cause.parent : "")}. Its props are the same as before.`;
        detail = `React renders every child of a component that rendered, even when its props are the same. React.memo(${name}) would skip this render.`;
      }
      return { title, detail, label: "Render component", tone: "violet", route: ["React", name] };
    }
```

(`memo-skip` never arrives in a `render` event; Task 3 gives it an event of its own.)

- [ ] **Step 9: Update `tests/react-r2.test.ts`.** At line 54, `{ reason: "state" }` becomes `{ cause: { kind: "state" } }`. At line 82, `s.event.reason === "state"` becomes `s.event.cause.kind === "state"`.

- [ ] **Step 10: Run the tests**

Run: `npm run typecheck && npx vitest run tests/react-r10.test.ts tests/react-r2.test.ts tests/react-interaction-parity.test.ts`
Expected: PASS. Fix every type error typecheck reports about `reason` by switching to `cause.kind`.

- [ ] **Step 11: Full suite and commit**

```bash
npm test > /tmp/claude-1000/r10.log 2>&1; grep -E " failed|Tests " /tmp/claude-1000/r10.log
npx prettier --write src/trace/events.ts src/interpreter/interpreter.ts src/trace/describeEvent.ts tests/react-r10.test.ts tests/react-r2.test.ts tests/react-interaction-parity.test.ts
git add -A src tests && git commit -m "js-underhood: cada render diz por que aconteceu, e o setter é sempre o mesmo"
```

---

### Task 2: Counts, chips and the flash (R10a, card)

**Files:**
- Modify: `src/trace/events.ts` (TreeNode, react snapshot, `RenderChip`, `chipOf`)
- Modify: `src/interpreter/interpreter.ts` (the `reactRound` field, the snapshot at `:508-514`, and `renderInstance`)
- Modify: `src/visualization/ComponentsPanel.tsx`, `src/App.tsx:508`, `src/app/styles/15-heap.css`
- Test: `tests/react-r10.test.ts`, `tests/components-panel.test.tsx`

**Interfaces:**
- Consumes: `RenderCause` from Task 1.
- Produces:
  ```ts
  export type RenderChip = "mount" | "state" | "props" | "parent" | "skipped";
  export const chipOf = (cause: RenderCause): RenderChip => …;
  // TreeNode += { renders: number; cause: RenderChip; round: number }
  // RuntimeState["react"] += { round: number }
  // ComponentsPanel({ tree, round }: { tree: TreeNode[]; round: number })
  ```

- [ ] **Step 1: Failing interpreter tests.** Append to `tests/react-r10.test.ts`:

```ts
describe("the count and the chip", () => {
  const tree = (trace: ReturnType<typeof react>, at = -1) =>
    trace.steps.at(at)!.state.react!.tree;
  it("counts every render and names the latest cause", () => {
    const [app] = tree(clicking(list, [0, 0]));
    expect(app).toMatchObject({ name: "List", renders: 3, cause: "state" });
    expect(app.children.map((c) => [c.renders, c.cause])).toEqual([
      [3, "parent"],
      [3, "props"],
    ]);
  });
  it("marks what rendered in the latest commit with its round", () => {
    const trace = clicking(list, [0]);
    const { round, tree: [app] } = trace.steps.at(-1)!.state.react!;
    expect(app.round).toBe(round);
    expect(react(list).steps.at(-1)!.state.react!.round).toBeLessThan(round);
  });
  it("shows the count as of each step", () => {
    const trace = clicking(list, [0]);
    const click = trace.steps.findIndex((s) => s.event.type === "interaction");
    expect(tree(trace, click)[0].renders).toBe(1);
    expect(tree(trace)[0].renders).toBe(2);
  });
});
```

- [ ] **Step 2: Failing card test.** Create `tests/components-panel.test.tsx`:

```tsx
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TreeNode } from "../src/trace/events";
import { ComponentsPanel } from "../src/visualization/ComponentsPanel";

const node = (over: Partial<TreeNode>): TreeNode => ({
  id: "instance-1",
  name: "Row",
  props: [],
  hooks: [],
  children: [],
  renders: 1,
  cause: "mount",
  round: 1,
  ...over,
});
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
const show = (tree: TreeNode[], round: number) =>
  act(async () => root.render(createElement(ComponentsPanel, { tree, round })));

describe("the Components card", () => {
  it("shows how many times each component rendered, and why the last time", async () => {
    await show([node({ renders: 3, cause: "props" })], 4);
    expect(host.querySelector(".component-renders")!.textContent).toBe("×3");
    const chip = host.querySelector(".component-cause")!;
    expect(chip.textContent).toBe("props");
    expect(chip.getAttribute("data-cause")).toBe("props");
  });
  it("flashes only what rendered in the latest commit", async () => {
    await show(
      [
        node({ id: "a", round: 4, cause: "state" }),
        node({ id: "b", round: 2, cause: "parent" }),
        node({ id: "c", round: 4, cause: "skipped" }),
      ],
      4,
    );
    const flashing = [...host.querySelectorAll(".component-node")].map((n) =>
      n.hasAttribute("data-flash"),
    );
    expect(flashing).toEqual([true, false, false]);
  });
});
```

- [ ] **Step 3: Run to see them fail**

Run: `npx vitest run tests/react-r10.test.ts tests/components-panel.test.tsx`
Expected: FAIL (`renders` undefined; no `.component-renders`).

- [ ] **Step 4: Types.** In `events.ts`, add after `RenderCause`:

```ts
/** The chip on a component in the Components card: why it last rendered. */
export type RenderChip = "mount" | "state" | "props" | "parent" | "skipped";
export const chipOf = (cause: RenderCause): RenderChip =>
  cause.kind === "mount"
    ? "mount"
    : cause.kind === "state"
      ? "state"
      : cause.kind === "memo-skip"
        ? "skipped"
        : cause.changed.length
          ? "props"
          : "parent";
```

`TreeNode` gains:

```ts
  /** How many times it has rendered since it mounted. */
  renders: number;
  cause: RenderChip;
  /** The commit that last rendered it; the card flashes the latest one's. */
  round: number;
```

The `react` snapshot type gains `/** The latest commit: each render() and each flush of state. */ round: number;`.

- [ ] **Step 5: Interpreter.**
  - Add the field `private reactRound = 0;` next to `reactTree`.
  - In `reactRender`, run `this.reactRound++;` before `renderList`. In `flushRenders`, run it at the start of each loop round.
  - In the snapshot, add `round: this.reactRound,` beside `tree`.
  - In `renderInstance`, the new node starts with `renders: 0, cause: "mount", round: this.reactRound`. After the cause is built, and before the `render` emit:

```ts
    instance.node.renders++;
    instance.node.cause = chipOf(cause);
    instance.node.round = this.reactRound;
```

- [ ] **Step 6: The card.** In `ComponentsPanel.tsx`, the props become `{ tree, round }: { tree: TreeNode[]; round: number }`. Replace `<div className="component-node">` and the name with:

```tsx
          {/* A new key on each commit replays the flash from the start. */}
          <div
            className="component-node"
            key={node.round}
            data-flash={
              node.round === round && node.cause !== "skipped" ? "" : undefined
            }
          >
            <code className="component-name">&lt;{node.name}&gt;</code>
            <span
              className="component-renders"
              title={`Rendered ${node.renders} ${node.renders === 1 ? "time" : "times"}`}
            >
              ×{node.renders}
            </span>
            <span className="component-cause" data-cause={node.cause}>
              {node.cause}
            </span>
```

The props that follow stay as they are. In `App.tsx:508`, pass `round={state.react?.round ?? 0}`.

- [ ] **Step 7: Styles.** Append after `.component-prop b` in `15-heap.css`:

```css
.component-renders {
  font: var(--size-caption) var(--mono);
  color: var(--text-3);
}
/* Why it last rendered. Amber marks the render nothing asked for. */
.component-cause {
  padding: 0 6px;
  border-radius: var(--radius-sm);
  font: var(--size-caption) var(--mono);
  color: var(--text-2);
  background: var(--raised);
}
.component-cause[data-cause="state"] {
  color: var(--violet-soft);
  background: color-mix(in srgb, var(--violet) 14%, transparent);
}
.component-cause[data-cause="props"] {
  color: var(--blue-soft);
  background: color-mix(in srgb, var(--blue) 14%, transparent);
}
.component-cause[data-cause="parent"] {
  color: var(--amber-soft);
  background: color-mix(in srgb, var(--amber) 14%, transparent);
}
.component-cause[data-cause="skipped"] {
  color: var(--green-soft);
  background: color-mix(in srgb, var(--green) 14%, transparent);
}
/* What rendered in this commit lights up once, as React DevTools does. */
.component-node[data-flash] {
  animation: component-flash 900ms ease-out;
}
@keyframes component-flash {
  from {
    border-color: var(--violet);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--violet) 25%, transparent);
  }
}
@media (prefers-reduced-motion: reduce) {
  .component-node[data-flash] {
    animation: none;
    border-color: var(--violet-muted);
  }
}
```

- [ ] **Step 8: Run tests, typecheck, lint**

Run: `npm run typecheck && npm run lint && npx vitest run tests/react-r10.test.ts tests/components-panel.test.tsx`
Expected: PASS. Update any other test that builds a `TreeNode` literal and fails typecheck by adding `renders`, `cause` and `round`.

- [ ] **Step 9: Check in Chrome.**
  - Start the app with `npm run dev`. Open the `react-counter` example through browser-harness, then click Count twice.
  - The Components card should show `<Counter> ×3 state`.
  - Take a screenshot at 1× and check that the chip sits on the name's baseline, with the tones readable on `--card`.

- [ ] **Step 10: Full suite and commit**

```bash
npm test > /tmp/claude-1000/r10.log 2>&1; grep -E " failed|Tests " /tmp/claude-1000/r10.log
npx prettier --write src tests/react-r10.test.ts tests/components-panel.test.tsx
git add -A src tests && git commit -m "js-underhood: o card Components conta os renders e mostra o motivo"
```

---

### Task 3: React.memo (R10b)

**Files:**
- Modify: `src/parser/parseCode.ts:361-368` (admit `memo`)
- Modify: `src/interpreter/interpreter.ts` (functionTable entry type `:291-302`, Instance, hook dispatch `:4473-4477`, renderList, patch)
- Modify: `src/trace/events.ts` (`render-skip` event), `src/trace/describeEvent.ts`
- Test: `tests/react-r10.test.ts`, `tests/react-interaction-parity.test.ts`, `tests/react-parity.test.ts`

**Interfaces:**
- Consumes: `renderList(…, parent?)`, `propsOf`, `chipOf`, the `reactRound` field (Tasks 1–2).
- Produces:
  - The event `{ type: "render-skip"; instanceId: string; name: string; cause: { kind: "memo-skip"; parent: string } }`.
  - `Instance.type: FunctionValue`, which JSX named, used for matching. `Instance.fn` is what runs.
  - The helper `private memoOf(fn: FunctionValue): FunctionValue | undefined`.

- [ ] **Step 1: Failing tests.** Append to `tests/react-r10.test.ts`:

```ts
const memoList = (row: string, pass: string) => `const Row = memo(function Row({ label, onPick }) {
  const [hits, setHits] = useState(0);
  console.log("Row", label);
  return <li><button onClick={() => setHits(hits + 1)}>{label}{hits}</button></li>;
});
function List() {
  const [n, setN] = useState(0);
  const [names, setNames] = useState(["a", "b"]);
  return (
    <div>
      <button onClick={() => setN(n + 1)}>More</button>
      <button onClick={() => setNames([...names].reverse())}>Flip</button>
      <ul>
        {names.map((name) => <${row} key={name} label={name} ${pass} />)}
      </ul>
    </div>
  );
}
render(<List />);`;

describe("React.memo", () => {
  it("skips a memo child with the same props, in a step of its own", () => {
    const trace = clicking(memoList("Row", ""), [0]);
    expect(lastRenders(trace)).toEqual([
      "Render List again: setN(n + 1) asked for it (line 11).",
      "Row does not render: memo found the same props.",
      "Row does not render: memo found the same props.",
    ]);
    const [list] = trace.steps.at(-1)!.state.react!.tree;
    expect(list.children.map((c) => [c.renders, c.cause])).toEqual([
      [1, "skipped"],
      [1, "skipped"],
    ]);
  });
  it("skips a memo child given a setter", () => {
    const trace = clicking(memoList("Row", "onPick={setN}"), [0]);
    expect(lastRenders(trace).slice(1)).toEqual([
      "Row does not render: memo found the same props.",
      "Row does not render: memo found the same props.",
    ]);
  });
  it("renders a memo child whose inline function is new", () => {
    const trace = clicking(memoList("Row", "onPick={() => setN(0)}"), [0]);
    expect(lastRenders(trace)[1]).toMatch(/its parent List rendered, and onPick changed/);
  });
  it("renders a memo child whose own state changed", () => {
    const trace = clicking(memoList("Row", ""), [2]);
    expect(lastRenders(trace)).toEqual([
      "Render Row again: setHits(hits + 1) asked for it (line 4).",
    ]);
  });
  it("moves skipped keyed rows on the page, keeping their nodes", () => {
    const code = memoList("Row", "");
    const before = react(code).steps.at(-1)!.state.react!.dom;
    const trace = clicking(code, [1]);
    const after = trace.steps.at(-1)!.state.react!.dom;
    const ids = (dom: DomNode[]) => all(dom, "li").map((li) => li.id);
    expect(ids(after)).toEqual([...ids(before)].reverse());
    expect(lastRenders(trace).slice(1)).toEqual([
      "Row does not render: memo found the same props.",
      "Row does not render: memo found the same props.",
    ]);
  });
  it("accepts React.memo, and refuses calling a memo component as a function", () => {
    expect(react(memoList("Row", "").replace("memo(", "React.memo(")).error).toBeUndefined();
    expect(
      react(`const Row = memo(function Row() {\n  return <p />;\n});\nRow({});`).error?.message,
    ).toMatch(/render it as <Row \/>/);
    expect(react("const Row = memo(3);").error?.message).toMatch(/memo needs a component/);
  });
});
```

Add the memo list to the parity file, after the Task 1 parity test:

```ts
  it("skips what React.memo skips, and renders what it renders", async () => {
    const page = await compareWithReact(`const Row = React.memo(function Row({ label, onPick }) {
  console.log("Row", label);
  return <li><button id={label} type="button" onClick={() => onPick(label)}>{label}</button></li>;
});
function List() {
  const [n, setN] = useState(0);
  const [names, setNames] = useState(["a", "b"]);
  console.log("List", n);
  return <div>
    <button id="more" type="button" onClick={() => setN(n + 1)}>More</button>
    <button id="flip" type="button" onClick={() => setNames([...names].reverse())}>Flip</button>
    <ul>{names.map((name) => <Row key={name} label={name} onPick={setN} />)}</ul>
  </div>;
}
render(<List />);`);
    await page.interact("more");
    await page.interact("flip");
    await page.interact("a");
  });
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run tests/react-r10.test.ts tests/react-interaction-parity.test.ts`
Expected: FAIL. `memo` is refused by the parser as an undeclared call.

- [ ] **Step 3: Parser and the parity harnesses.**
  - In `parseCode.ts`, add `"memo", "useMemo", "useCallback"` to the React-mode names. Task 4 uses the other two.
  - In both `tests/react-interaction-parity.test.ts` and `tests/react-parity.test.ts`, add `"memo", "useMemo", "useCallback"` to the `new Function` parameter names, before `"render"`. Add `React.memo, React.useMemo, React.useCallback` to the arguments in the same position.

- [ ] **Step 4: The event and its text.** In `events.ts`, after the `render` event, add:

```ts
  | {
      /** React.memo compared the props and kept the last render's output. */
      type: "render-skip";
      instanceId: string;
      name: string;
      cause: Extract<RenderCause, { kind: "memo-skip" }>;
    }
```

In `describeEvent.ts`, after the `render` case:

```ts
    case "render-skip":
      return {
        title: `${event.name} does not render: memo found the same props.`,
        detail: `React.memo compared each prop with last render's, with Object.is, and none changed. React keeps what ${event.name} returned last time, and everything inside it, without calling it.`,
        label: "Skip render",
        tone: "green",
        route: ["React", event.name],
      };
```

- [ ] **Step 5: memo itself.**
  - Add `memoOf?: FunctionValue;` to the `functionTable` entry type, with the comment `/** memo(Component): the component this wrapper stands for. */`.
  - Add `type: FunctionValue;` to `Instance`, above `fn`, with the comment `/** What the JSX named: the component, or memo's wrapper around it. */`.
  - In the hook dispatch, add `if (hook === "memo") return yield* this.memo(node);`.
  - Add these methods:

```ts
  /** memo(Row): a function standing for Row that renders only for new props. */
  private *memo(call: t.CallExpression): Run<Evaluated> {
    const line = this.line(call);
    const [given] = yield* this.evaluateArguments(call.arguments);
    const inner = given?.value;
    if (!isFunctionValue(inner) || this.isNative(inner.id))
      throw new InterpreterError(
        `memo needs a component, like memo(Row); it got ${formatValue(inner, this.heapSnapshot())}.`,
        line,
        "TypeError",
      );
    const wrapper = this.makeNative(inner.name, inner.params, (_args, node) => {
      throw new InterpreterError(
        `${inner.name} is wrapped in memo: render it as <${inner.name} />, not as a call.`,
        this.line(node),
      );
    });
    this.functionTable.get(wrapper.id)!.memoOf = inner;
    return { value: wrapper, source: { kind: "code", line } };
  }
  private memoOf(fn: FunctionValue): FunctionValue | undefined {
    return this.functionTable.get(fn.id)?.memoOf;
  }
```

In `renderInstance`, the new instance gets `type: record.type as FunctionValue` and `fn: this.memoOf(record.type as FunctionValue) ?? (record.type as FunctionValue)`.

- [ ] **Step 6: The skip, in `renderList`.** The kept-instance match uses `type`. Before the `renderInstance` call, check whether memo can keep the last render:

```ts
      const kept =
        before?.kind === "component" &&
        before.instance.type.id === record.type.id
          ? before.instance
          : undefined;
      if (before && !kept) this.removals.push(before);
      // memo: nothing of its own asked, and every prop the same, so React
      // keeps last render's output, down to the page nodes.
      if (
        kept &&
        !kept.dirty &&
        this.memoOf(record.type) &&
        this.sameProps(kept.node.props, record)
      ) {
        kept.record = record;
        kept.node.cause = "skipped";
        tree.push(kept.node);
        this.reactCopy = undefined;
        this.emit(
          {
            type: "render-skip",
            line: this.line(record.node),
            instanceId: kept.node.id,
            name: record.tag,
            cause: { kind: "memo-skip", parent: parent ?? "render()" },
          },
          record.node,
        );
        out.push({ kind: "component", instance: kept, children: kept.rendered });
        continue;
      }
```

Add:

```ts
  /** Last render's props against this element's, as React.memo compares. */
  private sameProps(
    before: { name: string; value: Value }[],
    record: ElementRecord,
  ): boolean {
    // Several children are a new array on every render, as in React.
    if (record.children.length > 1) return false;
    const next: [string, Value][] = [...record.props];
    if (record.children.length === 1) next.push(["children", record.children[0]]);
    return (
      before.length === next.length &&
      next.every(([name, value]) =>
        before.some((p) => p.name === name && sameValue(p.value, value)),
      )
    );
  }
```

- [ ] **Step 7: The patch keeps placed nodes.** A skipped subtree's `Rendered` items are last commit's, already placed, with `dom` set and no `from`. In `patch`, the text branch becomes `const dom = item.from?.kind === "text" ? item.from.dom : item.dom;`. The host branch becomes `const kept = item.from?.kind === "host" ? item.from.dom : item.dom;`. Add a comment: `// A subtree memo kept is already on the page: its nodes only move.`

- [ ] **Step 8: Run tests, typecheck**

Run: `npm run typecheck && npx vitest run tests/react-r10.test.ts tests/react-interaction-parity.test.ts tests/react-parity.test.ts`
Expected: PASS.

- [ ] **Step 9: Full suite and commit**

```bash
npm test > /tmp/claude-1000/r10.log 2>&1; grep -E " failed|Tests " /tmp/claude-1000/r10.log
npx prettier --write src tests
git add -A src tests && git commit -m "js-underhood: React.memo, com o passo de quem não renderizou"
```

---

### Task 4: useMemo and useCallback (R10c)

**Files:**
- Modify: `src/trace/events.ts` (HookKind, the `hook-state` event)
- Modify: `src/interpreter/interpreter.ts` (the hook dispatch, `useEffect`'s deps, the new hook, and the hook values in `renderInstance`)
- Modify: `src/trace/describeEvent.ts:421`, `src/visualization/ComponentsPanel.tsx` (`hookNames`)
- Test: `tests/react-r10.test.ts`, `tests/react-interaction-parity.test.ts`

**Interfaces:**
- Consumes: `memo` (Task 3), the parser names (Task 3, step 3).
- Produces:
  - `HookKind` gains `"memo" | "callback"`.
  - The `hook-state` event gains `kept?: true` (deps were the same) and `everyRender?: true` (no deps array).
  - New interpreter helpers: `private depsOf(value: Value): Value[] | undefined`, `private sameDeps(a?: Value[], b?: Value[]): boolean`, and `private *useMemo(call: t.CallExpression, kind: "memo" | "callback"): Run<Evaluated>`.

- [ ] **Step 1: Failing tests.** Append to `tests/react-r10.test.ts`:

```ts
describe("useMemo and useCallback", () => {
  const counter = (hook: string) => `function App() {
  const [n, setN] = useState(0);
  const [other, setOther] = useState(0);
  const double = useMemo(() => {
    console.log("work");
    return n * 2;
  }, ${hook});
  return (
    <div>
      <button onClick={() => setN(n + 1)}>{double}</button>
      <button onClick={() => setOther(other + 1)}>{other}</button>
    </div>
  );
}
render(<App />);`;
  const logs = (trace: ReturnType<typeof react>) =>
    trace.steps.at(-1)!.state.console.map((e) => e.values.join(" "));
  const memoSteps = (trace: ReturnType<typeof react>) =>
    trace.steps
      .filter((s) => s.event.type === "hook-state" && s.event.hook === "memo")
      .map((s) => describeEvent(s.event).title);
  it("works the value out again only when a dependency changed", () => {
    const trace = clicking(counter("[n]"), [1, 0]);
    expect(logs(trace)).toEqual(["work", "work"]);
    expect(memoSteps(trace)).toEqual([
      "useMemo #3: first render, so it works the value out: 0.",
      "useMemo #3: the dependencies are the same, so it keeps 0.",
      "useMemo #3: a dependency changed, so it works it out again: 2.",
    ]);
  });
  it("works it out on every render without deps, and once with []", () => {
    expect(logs(clicking(counter("undefined"), [1]))).toEqual(["work", "work"]);
    expect(logs(clicking(counter("[]"), [1, 0]))).toEqual(["work"]);
  });
  it("hands back the same function while the deps are the same, so memo can skip", () => {
    const code = (wrap: (f: string) => string) => `const Child = memo(function Child({ onPick }) {
  return <button onClick={onPick}>pick</button>;
});
function App() {
  const [n, setN] = useState(0);
  const pick = ${wrap("() => setN(0)")};
  return <div><button onClick={() => setN(n + 1)}>{n}</button><Child onPick={pick} /></div>;
}
render(<App />);`;
    expect(lastRenders(clicking(code((f) => `useCallback(${f}, [])`), [0]))[1]).toBe(
      "Child does not render: memo found the same props.",
    );
    expect(lastRenders(clicking(code((f) => f), [0]))[1]).toMatch(/onPick changed/);
  });
  it("refuses a useMemo without a function", () => {
    const code = `function App() {\n  const v = useMemo(3, []);\n  return <p>{v}</p>;\n}\nrender(<App />);`;
    expect(react(code).error?.message).toMatch(/useMemo needs a function/);
  });
});
```

Parity, after Task 3's parity test:

```ts
  it("recomputes useMemo when React does, and useCallback keeps memo skipping", async () => {
    const page = await compareWithReact(`const Child = React.memo(function Child({ onPick }) {
  console.log("Child");
  return <button id="pick" type="button" onClick={onPick}>pick</button>;
});
function App() {
  const [n, setN] = useState(0);
  const [other, setOther] = useState(0);
  const double = useMemo(() => { console.log("work", n); return n * 2; }, [n]);
  const pick = useCallback(() => setOther((o) => o + 1), []);
  return <div>
    <button id="more" type="button" onClick={() => setN(n + 1)}>{double}</button>
    <p>{other}</p>
    <Child onPick={pick} />
  </div>;
}
render(<App />);`);
    await page.interact("more");
    await page.interact("pick");
    await page.interact("more");
  });
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run tests/react-r10.test.ts tests/react-interaction-parity.test.ts`
Expected: FAIL. `useMemo` is not called as a hook, so the error is "useMemo is not defined" or similar.

- [ ] **Step 3: Types.** Set `HookKind` to `"state" | "effect" | "ref" | "reducer" | "memo" | "callback"`, and update the comment above it to name all six. In the `hook-state` event, add:

```ts
      /** useMemo, useCallback: the dependencies were the same, nothing ran. */
      kept?: true;
      /** useMemo, useCallback: no dependency list, so every render. */
      everyRender?: true;
```

- [ ] **Step 4: Shared deps helpers.** Extract `useEffect`'s deps reading and comparison:

```ts
  /** A dependency list's values; undefined when there is no array. */
  private depsOf(value: Value): Value[] | undefined {
    const list = isReference(value) ? this.heap.get(value.id) : undefined;
    return list?.type === "array" ? [...list.entries.values()] : undefined;
  }
  /** The same dependencies as last render, one by one with Object.is. */
  private sameDeps(deps?: Value[], last?: Value[]): boolean {
    return (
      !!deps &&
      !!last &&
      deps.length === last.length &&
      deps.every((d, i) => sameValue(d, last[i]))
    );
  }
```

In `useEffect`, replace `const list = …; const deps = …;` with `const deps = this.depsOf(args[1]?.value);`, and replace the `same` expression with `const same = this.sameDeps(deps, slot.deps);`. Keep its comment.

- [ ] **Step 5: The hook.** Add to the dispatch:
  - `if (hook === "useMemo") return yield* this.useMemo(node, "memo");`
  - `if (hook === "useCallback") return yield* this.useMemo(node, "callback");`

Then add the method:

```ts
  /**
   * useMemo and useCallback: one slot each, kept while the dependencies are
   * the same. useMemo keeps what its function returned, calling it only when
   * it must; useCallback keeps the function itself.
   */
  private *useMemo(
    call: t.CallExpression,
    kind: "memo" | "callback",
  ): Run<Evaluated> {
    const line = this.line(call);
    const name = kind === "memo" ? "useMemo" : "useCallback";
    const instance = this.rendering;
    if (!instance)
      throw new InterpreterError(
        `${name} only works inside a component, while it renders.`,
        line,
      );
    const args = yield* this.evaluateArguments(call.arguments);
    const fn = args[0]?.value;
    if (!isFunctionValue(fn))
      throw new InterpreterError(
        kind === "memo"
          ? "useMemo needs a function that works the value out, like useMemo(() => a + b, [a, b])."
          : "useCallback needs the function to keep, like useCallback(() => …, [a]).",
        line,
        "TypeError",
      );
    const deps = this.depsOf(args[1]?.value);
    const index = instance.cursor++;
    const first = index >= instance.hooks.length;
    if (first) instance.hooks.push({ kind, value: undefined, pending: [] });
    const slot = instance.hooks[index];
    const kept = !first && this.sameDeps(deps, slot.deps);
    if (!kept) {
      slot.value =
        kind === "memo" ? (yield* this.callFunction(call, fn, [])).value : fn;
      slot.deps = deps;
    }
    this.emit(
      {
        type: "hook-state",
        line,
        index,
        value: slot.value,
        first,
        hook: kind,
        ...(kept ? { kept: true as const } : {}),
        ...(!deps ? { everyRender: true as const } : {}),
      },
      call,
    );
    return { value: slot.value, source: { kind: "code", line } };
  }
```

In `renderInstance`, the hook values shown on the card need no change: `memo` and `callback` show `h.value` like state.

- [ ] **Step 6: Step texts.** At the top of the `hook-state` case in `describeEvent.ts`:

```ts
      if (event.hook === "memo" || event.hook === "callback") {
        const memo = event.hook === "memo";
        const hook = `${memo ? "useMemo" : "useCallback"} #${event.index + 1}`;
        const why = event.first
          ? "first render"
          : event.everyRender
            ? "no dependency list, so every render"
            : "a dependency changed";
        return {
          title: event.kept
            ? memo
              ? `${hook}: the dependencies are the same, so it keeps ${f(event.value)}.`
              : `${hook}: the dependencies are the same, so it hands back the same function.`
            : memo
              ? `${hook}: ${why}, so it works ${event.first ? "the value" : "it"} out${event.first ? "" : " again"}: ${f(event.value)}.`
              : `${hook}: ${why}, so it keeps ${event.first ? "this" : "the new"} function.`,
          detail: memo
            ? "React compares each dependency with last render's, with Object.is. Only when one changed does it call the function again; otherwise it hands back the value it kept."
            : "A function written in a component is a new function on every render. useCallback hands back the one it kept while the dependencies are the same, so a memo child receiving it sees the same prop.",
          label: memo ? "Read memo" : "Read callback",
          tone: "blue",
          route: ["React", "Component"],
        };
      }
```

Check the first-render title against the test: `useMemo #3: first render, so it works the value out: 0.`. The changed title is `useMemo #3: a dependency changed, so it works it out again: 2.`.

- [ ] **Step 7: The card's hook names.** In `ComponentsPanel.tsx`, add `memo: "useMemo", callback: "useCallback"` to `hookNames`.

- [ ] **Step 8: Run tests, typecheck, full suite, commit**

```bash
npm run typecheck && npx vitest run tests/react-r10.test.ts tests/react-interaction-parity.test.ts
npm test > /tmp/claude-1000/r10.log 2>&1; grep -E " failed|Tests " /tmp/claude-1000/r10.log
npx prettier --write src tests
git add -A src tests && git commit -m "js-underhood: useMemo e useCallback, com o passo de quando mantêm"
```

---

### Task 5: The example, the help and the roadmap (R10d)

**Files:**
- Modify: `src/examples/examples.ts` (a new entry after `react-form-submit`)
- Modify: `src/components/HelpDialog.tsx:126-152`
- Modify: `ROADMAP.md` (R10 done)
- Test: `tests/react-parity.test.ts` (runs every React example against live React; no change needed) and `tests/react-r10.test.ts`

- [ ] **Step 1: Failing test.** Append to `tests/react-r10.test.ts`:

```ts
import { examples } from "../src/examples/examples";

describe("the example", () => {
  it("shows a child rendering for nothing and a memo child skipped", () => {
    const code = examples.find((e) => e.id === "react-renders")!.code;
    const titles = lastRenders(clicking(code, [0]));
    expect(titles).toEqual([
      "Render App again: setCount(count + 1) asked for it (line 19).",
      "Render Plain again: its parent App rendered. Its props are the same as before.",
      "Kept does not render: memo found the same props.",
    ]);
  });
});
```

(Move the `examples` import to the top of the file with the others.)

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run tests/react-r10.test.ts`
Expected: FAIL, because `react-renders` is not found.

- [ ] **Step 3: The example.** Insert after the `react-form-submit` entry:

```ts
  {
    id: "react-renders",
    mode: "react",
    name: "Why it rendered",
    filename: "Renders.jsx",
    concept: "A child renders with its parent, unless memo skips it.",
    description:
      "Count renders App again. Plain renders with it for nothing; Kept is skipped, since useCallback keeps pick the same function.",
    code: 'function Plain({ onPick }) {\n  console.log("Plain renders");\n  return <button onClick={() => onPick("plain")}>Plain</button>;\n}\n\nconst Kept = memo(function Kept({ onPick }) {\n  console.log("Kept renders");\n  return <button onClick={() => onPick("kept")}>Kept</button>;\n});\n\nfunction App() {\n  const [count, setCount] = useState(0);\n  const [picked, setPicked] = useState("none");\n  const pick = useCallback((name) => setPicked(name), []);\n  const double = useMemo(() => count * 2, [count]);\n\n  return (\n    <div>\n      <button onClick={() => setCount(count + 1)}>Count: {count}</button>\n      <p>\n        Double: {double}. Picked: {picked}.\n      </p>\n      <Plain onPick={pick} />\n      <Kept onPick={pick} />\n    </div>\n  );\n}\n\nrender(<App />);',
  },
```

- [ ] **Step 4: The help text.** In `HelpDialog.tsx`, the React paragraph:
  - After "Effects run after the commit.", add: "The Components card counts each component's renders and says why the last one happened: mount, its own state, new props, only its parent, or skipped by memo."
  - In the "Here:" list, after `useReducer,`, add `React.memo, useMemo, useCallback,`.
  - "Not here yet" becomes: "Not here yet: context, other events, class components."

- [ ] **Step 5: ROADMAP.** Mark R10 done in the React phases table. Next to the pointer to `docs/react-renders-design.md`, add one line: the plan is `docs/superpowers/plans/2026-09-24-react-renders.md`.

- [ ] **Step 6: Run tests**

Run: `npx vitest run tests/react-r10.test.ts tests/react-parity.test.ts tests/budget.test.ts`
Expected: PASS. The new example paints the same page as live React.

- [ ] **Step 7: End to end in Chrome.**
  - Open the "Why it rendered" example through browser-harness and step through to the waiting page.
  - Click Count. Step through, and check that the step titles read as in Step 1.
  - The Components card should show `<App> ×2 state`, `<Plain> ×2 parent` (amber) and `<Kept> ×1 skipped` (green, no flash).
  - Screenshot the card at the flash and after it.
  - Click Kept. `pick` sets App's state, so App and Plain render again and Kept stays skipped: the Console card gains one more `Plain renders` and no `Kept renders`.

- [ ] **Step 8: Full suite and commit**

```bash
npm test > /tmp/claude-1000/r10.log 2>&1; grep -E " failed|Tests " /tmp/claude-1000/r10.log
npx prettier --write src tests ROADMAP.md
git add -A src tests ROADMAP.md docs && git commit -m "js-underhood: exemplo Why it rendered, ajuda e ROADMAP do R10"
```
