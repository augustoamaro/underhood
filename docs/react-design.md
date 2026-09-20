# React mode

Design written on 2026-09-19. **R1 to R4 are built**: the mode selector, `#react=` links, JSX, the first
render, the Components and Browser cards; then `useState`, clicks, re-render
and the difference committed; then `useEffect` with dependencies and cleanup,
keys with moves, unmount, custom hooks and controlled inputs with `onChange`.
R4 closed it: a render travels to the Components card and a commit to the
Browser card (which is also what the phone camera follows), the help dialog
explains the mode, and `tests/react-parity.test.ts` runs every React example
through the real React and compares the first page. One thing differs from the
text below: clicks travel in their own option, `interactions`, beside `inputs`
instead of inside it, so `prompt()` answers keep their indices. It is
also a handoff: whoever builds it (a person or another agent) should be able to
start from this file alone. The last section says how this repo is worked on.

## Follow-up: interaction fidelity and readable playback

This follow-up adds a Browser → handler flight for clicks, text and checkbox changes. Real React and the actual BrowserPanel are mounted in a test DOM and compared after interactions, including keyed identity and effect cleanup. Checkboxes preserve `checked` / `disabled` and deliver `target.checked`; transient event and render objects are collected after each settled interaction while state/listener/effect roots stay alive. At 60 recorded interactions the UI offers a new run instead of silently ignoring input.

Playback shortcuts yield to every open dialog. The canvas uses a readable view when an overview would shrink 13px code below 12px, with an explicit card picker and overview. Mobile keeps help/sharing in More actions and step details behind an expandable summary. Ordinary resizes retain dragged card positions.

Follow keeps both active cards in a temporary overview throughout transport, then frames the destination at reading size on delivery. This keeps the value visible even across distant cards; the same policy applies to Browser → handler interactions.

Share links encode source and mode only; they start a new session. Context and additional hooks remain later milestones.

## Why

The visualizer shows what JavaScript does with a program. React adds a second
machine on top, and it is the one nobody sees:

```jsx
function Contador({ passo }) {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + passo)}>Somou {n}</button>;
}
render(<Contador passo={2} />);
```

A click. The handler runs. `setN` does **not** change `n`: it asks for another
render. The component function runs again, from the top, with a new `n`. New
elements come out. React compares them with the old ones, and **only one text
node changes in the browser**. Every sentence of that is a surprise to a
learner, and every one of them can be a step on the canvas.

## The rule: two modes, never mixed

A selector in the header: **JS · TS / React**. It switches three things at
once: the parser, the list of examples, and the set of cards.

This is a technical requirement, not only a product one. With Babel's `jsx`
plugin on, TypeScript's `<T>value` assertion stops parsing, so the JS·TS mode
must never have it. Verified on 2026-09-19: `plugins: ["typescript", "jsx"]`
parses components with hooks, handlers, conditionals and keyed lists;
`["jsx"]` alone fails on type annotations.

- `type Mode = "js" | "react"`, chosen by the selector, kept in the URL.
- Share links: `#code=` stays JS·TS; React programs use `#react=`, so an old
  link can never open in the wrong mode.
- `interpret(code, { mode, inputs })`. In `"js"` mode nothing in this document
  exists: `useState` is an unknown name and JSX is a syntax error, as today.

## What the learner writes

Components, and one last line that starts everything:

```jsx
render(<App />);
```

Hooks are names that exist in this mode (`useState`, `useEffect`), the way
`prompt` exists today. So that code pasted from a tutorial works, these lines
are **accepted and ignored**, and nothing else may be imported:

```js
import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
export default function App() {}
createRoot(document.getElementById("root")).render(<App />); // same as render(<App />)
```

## What the learner sees

The cards of React mode:

| Card                | What it holds                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Code, Steps         | As today.                                                                                                                                        |
| **Components**      | The tree of component instances. Each one shows its props and its hooks in call order: `useState #1: 2`, `useEffect #2: deps [n]`.               |
| **Browser**         | The page: the simulated DOM, drawn for real, with buttons that can be clicked and inputs that can be typed in. A node that just changed flashes. |
| Call stack          | As today: rendering `Contador` is a call, `Contador({passo: 2})` is a frame.                                                                     |
| Memory              | As today: props and locals of the render in progress are an ordinary function scope.                                                             |
| Expression lab      | As today.                                                                                                                                        |
| Console, Heap, Loop | As today, shown when the program uses them (state that holds an array lives in the heap).                                                        |

The story, step by step, in the app's voice:

1. _"Render Contador: call it like any function."_ (call frame, props arrive)
2. _"useState #1: first render, so it starts at 0."_ / _"…this render, it is 2."_
3. _"`<button>` becomes an element: a description, not yet a thing on the page."_
4. _"Compare with the last render: the button stays, its text changed."_
5. _"Commit: update one text node in the browser."_ (value travels to Browser)
6. _"Run effects, now that the page is up to date."_
7. _"Nothing left to do. Waiting for you: click something in the Browser."_
8. (the learner clicks) _"click on `<button>`: run its onClick."_
9. _"setN(2) does not change n. It asks React to render Contador again."_
10. back to 1, with "because its state changed" as the reason.

## The model

All plain data in the trace, like everything else, so snapshots stay
independent and Previous / Replay keep working.

```ts
// A JSX expression evaluates to this. Not a heap box: a tree of its own,
// or every <li> would flood the Heap card.
type ElementValue = { kind: "element"; id: string };
type ElementRecord = {
  id: string;
  type: string | FunctionValue;       // "button", or a component
  key?: string;
  props: { name: string; value: Value }[];   // children excluded
  children: (ElementValue | string | number)[];
};

// One mounted component: what React calls a fiber, reduced to what is taught.
type Instance = {
  id: string;
  component: FunctionValue;
  key?: string;
  props: { name: string; value: Value }[];
  hooks: Hook[];                      // by call order
  children: TreeNode[];
};
type Hook =
  | { kind: "state"; value: Value; pending: Value[] }
  | { kind: "effect"; deps?: Value[]; cleanup?: FunctionValue; due: boolean };

type DomNode = {
  id: string;
  tag: string;                        // whitelisted: see Limits
  attributes: { name: string; value: string }[];
  text?: string;
  listeners: string[];                // "click", "change": names only
  children: DomNode[];
};

type RuntimeState = { …; react?: { tree: TreeNode[]; dom: DomNode[]; waiting: boolean } };
```

- **Render** is an ordinary call of the component function through the
  existing `callFunction`, with one addition: a "current instance" the hook
  natives read. Hooks are natives (`makeNative`, as `resolve` / `reject` are).
- **Hooks are slots by call order.** A different number of hook calls between
  two renders of the same instance is the program's error, with React's own
  message. A custom hook is just a function that calls hooks: it needs nothing.
- **`setState` queues and schedules.** It pushes to `pending` and marks the
  instance; one render runs when the handler (or effect) that called it has
  returned. Several `setN` in one handler are one render: batching, visible.
  The function form `setN((n) => n + 1)` is supported, because the difference
  between the two is a lesson of its own.
- **Reconcile** by position, then by `key` among siblings. Same type (and
  key): keep the instance and its hooks, update props. Different: unmount
  (cleanups run) and mount. The output is a list of operations — `create`,
  `text`, `attribute`, `remove`, `move` — and that list is what Commit shows.
- **Commit** applies the operations to the simulated DOM, one step each.
- **Effects** run after commit, in order; a cleanup runs before its effect
  re-runs and at unmount. `deps` are compared with `Object.is`.
- **User events reuse the prompt mechanism.** When everything is settled and
  a listener exists, the run ends with `pendingInteraction` (as it ends with
  `pendingInput` today). A click in the Browser card appends
  `{ kind: "click", target }` to `interactions`, the trace is interpreted again, its
  prefix stays identical, and the cursor moves to the new step. Typing in an
  input is `{ kind: "input", target, value, checked?: boolean }`, delivered as
  `e.target.value` and, for checkboxes, `e.target.checked`.
  `InterpreterOptions.interactions` is separate from prompt `inputs`.
- **The Browser card draws the simulated DOM with real elements**, built by
  the app from `DomNode`s: only whitelisted tags and attributes, never a
  string of HTML, never anything the program wrote as markup. Handlers are
  never attached: a click only records an interaction.

## New events

`render` (instance, reason: mount | state | parent), `hook-state`,
`state-queue`, `render-schedule`, `element` (one per JSX element, so the
learner sees a description being made), `reconcile` (the operations found),
`dom-create` / `dom-text` / `dom-attribute` / `dom-remove` / `dom-move`,
`effect-run`, `effect-cleanup`, `interaction`, `wait-interaction`. Each gets
its sentence in `describeEvent.ts` and its route on the rails
(Components → Browser for a commit, Browser → Code for an event).

## Limits

Beside the existing budgets: 60 DOM nodes, 25 component instances, 25 renders
per interaction ("Too many re-renders", React's own words, and not catchable),
60 interactions per session, with a visible limit notice and Reset action. Tags: `div span p h1 h2 h3 ul ol li button input
label strong em section`. Attributes: `className id type value placeholder
checked disabled`, `key`, `children`, and the listeners `onClick onChange`.
`style`, `dangerouslySetInnerHTML`, `href`, `src` and every other listener are
refused by name.

## What is in, what is out

In: function components, props and `children`, fragments (`<>…</>`),
conditionals (`&&`, `? :`), lists with `key`, `useState` (value and function
forms), `useEffect` (deps, cleanup), custom hooks, `onClick`, `onChange`.

Out, each refused by name: class components, context, `useReducer`, `useRef`,
`useMemo` / `useCallback`, portals, Suspense, concurrent rendering, StrictMode's
double render, any import other than the ones listed above.

## Phases

Each one is usable on its own, built test-first, checked in the browser, and
committed before the next starts.

| Phase | Adds                                                                                                                                           | Done when                                                                                                                        |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| R1    | Mode selector and `#react=` links; parser per mode; JSX → elements; first render of nested components with props; Components and Browser cards | A static component tree renders into the Browser card step by step; JS·TS mode is byte-for-byte unchanged (all tests pass)       |
| R2    | `useState`, `onClick`, recorded interactions, re-render, reconcile by position, commit of the difference, batching                             | Clicking the counter in the Browser adds steps ending in one `dom-text`; Previous and Replay reproduce the click (Share currently carries only the program) |
| R3    | `useEffect` with deps and cleanup, keys and `move`, unmount, `onChange` with controlled inputs, custom hooks                                   | A todo list adds, removes and reorders with the right operations; an effect's cleanup is seen running                            |
| R4    | Examples (Counter, Props, Conditional, List & keys, Effect, Form), help text, README, phone layout, full browser pass                          | Every example matches what real React prints and paints, checked side by side                                                    |

## Risks

- **Keyed reconciliation** is the one algorithm here that is easy to get
  subtly wrong. Test it against real React's output for insert at head,
  remove in the middle, swap, and duplicate keys.
- **Card real estate.** Two new cards and a layout per mode. The layout code
  (`canvasLayout.ts`) assumes one set of areas; `arranged()` needs the mode.
- **Size.** About as large as the heap, H1 to H4 together.
- **Honesty.** It is a model of React, not React. Where it simplifies
  (no concurrent rendering, no StrictMode), the help text says so.

## How this repo is worked on (for whoever continues)

- **Read first**: `README.md` (behaviour and boundaries), `ROADMAP.md`, and
  the three earlier designs in `docs/`. `AGENTS.md` warns that this Next.js
  has breaking changes; read `node_modules/next/dist/docs/` before touching
  anything Next-specific (this work should not need to).
- **Where things are**: `src/parser/parseCode.ts` (allowed syntax, refusals
  by name), `src/interpreter/interpreter.ts` (every step is a generator,
  `Run<T>`; `drain` runs one to the end; `makeNative`, `callFunction` /
  `invoke`, `InputSignal` and `pendingInput`, the event loop),
  `src/trace/events.ts` (values, events, `RuntimeState`),
  `src/trace/describeEvent.ts` (every event's sentence),
  `src/animation/animationController.ts` and `canvasLayout.ts` (areas, rails,
  card positions), `src/visualization/ExecutionCanvas.tsx` (cards),
  `src/hooks/useExecutionSession.ts` (cursor, inputs, playback),
  `src/App.tsx` (header, examples), `src/examples/examples.ts`.
- **No host code ever runs.** Everything the program can call is modelled by
  hand, and unsupported things are refused by name with a sentence that says
  what to do instead. A gap in the visualizer is a `ToolLimitError` (never
  catchable by the program); the program's own fault is an `InterpreterError`.
- **Tests first**, in `tests/*.test.ts` (vitest), comparing with real
  JavaScript (`node -e`) whenever an expectation is not obvious.
- **Before every commit**: `npx prettier --write src tests`, `npx tsc
--noEmit`, `npx eslint .`, `npm test`, `npm run build`, then
  `git checkout -- next-env.d.ts` (the build rewrites it).
- **Check in a real browser**: `npx next dev --hostname 127.0.0.1 --port
3107` (port 3000 belongs to another project). A hidden tab freezes
  animations, so bring the tab to the front before judging what is on screen.
- **Commits** are small, in Portuguese, prefixed `js-underhood:` (use
  `react-underhood:` for this mode), with a body that says why. UI text is
  English, short, in the voice of the existing steps.
- **Docs move with the code**: README, ROADMAP, the help dialog
  (`src/components/HelpDialog.tsx`) and this file, in the same commit.
