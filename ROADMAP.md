# Roadmap

What the visualizer teaches today, and the steps that would raise the ceiling.
Decided together on 2026-09-19. Every step below is done.

> Pending work lives in the mise since 2026-09-26 (project `apps/underhood`, prefix UH): the
> "next" and "left for later" items below became cards UH-1 to UH-10. Update the cards, not
> this file, which stays as the record of what was built and why.

## Today

The imperative core, functions as values, and the heap (arrays and objects,
their methods, `this`, destructuring, spread): variables and scope (`var`
included), decisions and `switch`, loops, recursion, closures, callbacks,
`throw` / `try` / `catch` / `finally`, the everyday methods of text and numbers,
`Math`, conversions, objects as dictionaries (`for…in`, `delete`, `in`, `?.`),
JSON, classes (`new`, methods, `extends`, `super`, `instanceof`, errors as
objects), and asynchrony: `setTimeout`, promises, `async` / `await` and the
event loop, with its queues on a card.

## Next steps, in the order that makes sense

### 1. The heap: arrays and objects (large, its own design first)

Unlocks most everyday JavaScript: arrays, `for…of`, `.length`, `push`, `map` /
`filter` / `reduce`, objects, properties, methods, `this`, destructuring,
spread, classes, JSON, and value versus reference.

Every value is a primitive or a function today and lives inside its variable.
With a heap, a variable holds a reference to something that lives elsewhere.
That changes the `Value` type, the snapshots (a graph instead of lists), and
the screen: a Heap card, with arrows from memory into it. It is also the
concept beginners struggle with most (`a = b` with objects, mutation through
a reference), so it is where a visualizer pays off.

Each native method has to be modeled by hand, because no host JavaScript ever
runs. The list grows gradually.

The design is in `docs/heap-design.md`. **H1 to H4 are done**: the model, the
Heap card and its arrows, array methods with and without callbacks, `for…of`,
methods and `this`, destructuring, spread and rest. **H5, classes, is done too** (2026-09-19), designed in
`docs/classes-design.md`: `class`, `constructor`, fields, methods, `new`,
`extends`, `super`, `instanceof`, and `Error` / `TypeError` / `RangeError` as
classes whose instances carry a `message`. A class is a value that lives
outside the heap; an instance is a box labelled with its class, holding only
what the constructor stored. Left out, each with its own message: `static`,
getters and setters, private names, and class expressions.

### 2. Text and numbers that answer questions (done)

Found by running forty everyday beginner snippets through the interpreter on
2026-09-19: twenty-three were refused, and most of those were not about the
heap at all: a string or a number had no properties and no methods.

Built the same day: `s.length`, `s[0]`, `for…of` over text, fourteen string
methods, `toFixed` / `toString`, ten `Math` functions with `PI` and `E`,
`parseInt`, `parseFloat`, `String()`. None of it needed a card: each is a
computation, shown in the Expression lab like `Number(x)`. A name the
visualizer lacks (`JSON`, `Date`, `document`) now answers "not available in
the visualizer yet" instead of "declare it before using it".

Left for later: regular expressions.

`Math.random()` is seeded by the program's text: the same code always draws the
same numbers, so answering a `prompt()` or opening a shared link never rewrites
what already happened. Editing the code draws new ones.

### 3. The rest of the heap's vocabulary (done)

Built on 2026-09-19:

- Arrays: `sort` (stable merge sort; the comparison is an ordinary call),
  `reverse`, `splice`, `findIndex`, `at`, `lastIndexOf`, `flat`, `Array.from`;
  writing `xs.length` to shorten an array.
- Objects: `Object.entries`, `for…in`, `delete`, the `in` operator, optional
  chaining; destructuring in `for…of`.
- Calling a function kept in a box, `fs[0]()` or `actions[name]()`.
- `JSON.stringify` / `JSON.parse`; `isNaN`, `Boolean`, `Number.*`,
  `localeCompare`.

Bugs found on the way, all fixed:

- Object keys were listed in insertion order instead of JavaScript's (whole
  numbers first).
- A `for…of` over an array no variable held (`[{…}, {…}]`,
  `Object.entries(o)`) lost that array to garbage collection mid-loop, and a
  `finally` block let the collector free a value still being thrown.
- An arrow into a heap box pointed at empty space after a box above it left.
- `try` could catch "Date is not available", hiding a gap in the visualizer as
  if it were the program's error.
- An independent review then found: arrays that share or contain themselves
  could freeze the tab in `flat(Infinity)`, `JSON.stringify`, `sort` and `in`
  (the limits now fire on the way); spread arguments (`Math.max(...xs)`)
  crashed; `var` in `for…in` / `for…of` acted as a `let` per turn; `for…in`
  over `null` threw; `indexOf`, `includes` and `lastIndexOf` ignored their
  start index; `reverse` and `sort` animated values out of slots that already
  held something else; and the code line showed `xs.map(f)` as one entry, or
  as what one call of f returned.

Left for later: nothing. `new Error("x")` and `e.message` came with classes.
The rest was finished on 2026-09-19: `o.f?.()`, `fill`,
`Object.assign`, `Object.fromEntries`, and the computation behind every box a
method hands back.

### 4. Asynchrony (done)

Designed in `docs/async-design.md` and built on 2026-09-19.

First the queues: `setTimeout` and `clearTimeout`, promises with `.then` /
`.catch` / `.finally` and `Promise.resolve` / `reject` / `all` / `race`, the
microtask queue, the timer queue, a clock in virtual milliseconds, and an
**Event loop** card that shows what is waiting and who goes first. A promise
is a box in the heap that settles where the learner can see it; a rejection
nobody handles ends the program, as a browser reports it.

Then `async` and `await`, by the first of the two ways the design doc weighed:
every step of the interpreter became a generator, so it runs on a stack of its
own and a call can pause at `await` and be carried on later. An async call
hands back a promise at once; while it waits, its frames leave the call stack
(the step says `stack − order("coffee")`) and come back with the microtask that
resumes it. A rejection is thrown back in at the `await`, where the function's
own `try` can catch it.

`for await` and generators are refused, each by name.

### 5. React mode (done)

A second mode behind a **JS · TS / React** selector, never mixed with the
first: its own parser settings (JSX breaks TypeScript's `<T>value`), its own
examples and its own cards — **Components** (instances, props, hooks by call
order) and **Browser** (the simulated page, clickable). It shows the machine
nobody sees: a click runs a handler, `setState` asks for another render, the
component runs again, the new elements are compared with the old, and one text
node changes in the browser. Clicks are recorded the way `prompt()` answers
are, so Previous and Replay keep working; share links currently carry the program, not its recorded interactions.

The design, the phases (R1 to R4, each with its "done when") and a guide for
whoever continues are in `docs/react-design.md`.

Done so far, R1: the selector, `#react=` links, the parser per mode, JSX as
elements (children, fragments, conditionals, lists), the render phase (every
component runs first, as an ordinary call) and the commit phase (one node per
step into the Browser card), the Components card, and two examples.

R2: `useState` (a slot per call, in order; value and function forms), a real
click in the Browser card recorded like a `prompt()` answer, batching (several
sets in a handler are one render), re-render with state kept, pairing with the
last render by position, and a commit that touches only what differs — a click
on the counter ends in one step, "the text "2" becomes "4"".

R3: `useEffect` (noted during the render, run after the commit, again only
when a dependency changed, its cleanup first, and at unmount); `key` pairs
items by who they are, so rotating a list is one "move `<li>`" step and each
item's state follows its key; custom hooks, which needed nothing; and
controlled inputs — every key typed in the Browser card is a recorded
interaction that runs `onChange` with `e.target.value`.

R4: a render travels to the Components card and a commit to the Browser card,
which is also what the camera follows on a phone; the help dialog explains the
mode; and every React example is run through the real React in
`tests/react-parity.test.ts`, which compares the first page, tag by tag.

R5 follow-up: live DOM parity after interactions now compares batching, keyed identity, effect cleanup/unmount, text input and checkboxes against real React. Clicks and changes have their own Browser → code flight. Checked/disabled fidelity, collection between interactions and visible feedback at the 60-interaction session limit are covered by regressions. Small screens open at a readable scale and retain access to help/sharing.

Follow verification: distant active cards stay together in view during transport, and the destination returns to reading size on delivery. Browser checks include manually moved cards and changes in playback speed.

Left for later: context, `useReducer`, `useRef`, `useMemo` / `useCallback`, and optionally sharing the recorded interaction history. Current share links reopen the program from the beginning.

### 6. Trace table (done)

A Trace table card (the "…" menu, JS·TS mode) fills in a dry run table as the
program runs: one row per line executed, with conditions and returns in Check,
one column per variable grouped by scope, one per heap box, and the output. The
design is in `docs/trace-table-design.md`. Left for later: filling in the next
row as a Predict exercise, and React mode.

### 7. Coverage: what a course asks for (next)

Measured on 2026-09-24 in `docs/evals/2026-09-24-coverage`: 86 of 120
typical JavaScript programs run, and 15 of 32 typical React ones. In order:

1. Four defects that taught the wrong behaviour, fixed the same day: an
   error the engine throws now reaches `catch` as a `TypeError`,
   `ReferenceError`, `RangeError` or `SyntaxError`; a class's own
   `toString()` is used when it becomes text; the console prints nested
   arrays and objects by their contents; in React, `setState` from a timer,
   an `await` or a `.then` renders again.
2. The cheap, frequent gaps, done the same day: `console.error/warn/info`
   and `console.log` as a value, `alert`, `confirm`, the comma in
   `for (i, j)`, `new Array(n).fill(v)`, `.entries()`, `flatMap`,
   `replaceAll`, `charCodeAt` / `fromCharCode`, `hasOwnProperty`,
   `isFinite`, `setInterval`. The corpus went from 86 to 98 of 120.
3. React: `useRef`, `useReducer`, `useContext`, `useMemo` / `useCallback`,
   lazy `useState`; `<form onSubmit>`, `<select>`, `<textarea>`; `style`,
   `{...props}`, more events.
4. `Map` and `Set`; `static`, getters and setters, private names.

React, measured the same day (17 of 32 course patterns, 8 of 9 classic
pitfalls shown right), in order of importance and dependency:

| Phase | What                                                                                                                                                               | Importance                          |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| R6    | `setState` with the same value (`Object.is`) does not render again (done)                                                                                          | high: it taught the opposite        |
| R7    | `useRef` (a box, and `ref={…}` with `focus()`), `useReducer`, lazy `useState(() => …)`, `React.useState` (done)                                                    | high                                |
| R9    | `<form onSubmit>` with `preventDefault`, `<select>`, `<textarea>`, `style`, `{...props}` (done); more events (`onMouseEnter`, `onKeyDown`, `onBlur`) still to come | high                                |
| R10   | Why a component rendered, render counts, then `memo`, `useMemo`, `useCallback` (done: example "Why it rendered")                                                   | high: only a visualizer can show it |
| R8    | `createContext`, `Provider`, `useContext`                                                                                                                          | lower                               |
| R12   | A simulated `fetch`, answers declared in the program (own design first)                                                                                            | lower                               |
| R11   | Predict in React mode                                                                                                                                              | lower, after R10                    |
| R13   | Trace table in React mode; share links that keep the clicks                                                                                                        | lower                               |

R14 (done), decided 2026-09-24: a DOM card of its own, below the Browser card, so the
page and its tree show side by side while a commit changes one node. The tree
marks what the last commit touched (a text, an attribute, a node moved), and
ref.current points into it. After R10.

R10 has its design in `docs/react-renders-design.md` and its plan in
`docs/superpowers/plans/2026-09-24-react-renders.md`.

### Probably never

Modules, the DOM, `fetch`, generators, real TypeScript type checking.

## Beyond JavaScript

The React model described above extends the interpreter with JSX, hooks and
reconciliation. The idea below would instead reuse events, snapshots and
playback without extending that interpreter.

### AI Engineer: the agent loop (idea, not started)

The audience is the AI Engineer, not the researcher: one builds the engine, the
other builds the car around it. So the model is a **closed card**: context goes
in, a message or a tool request comes out, and everything shown happens outside
it. Tokens becoming embeddings, attention, layers, logits, training and weights
stay out; good visualizers for them exist, and the car builder does not need
them. The one piece of the engine that enters is the token as a unit of
measure (context and cost are counted in it), and perhaps temperature, as a
knob.

Cards: your code, the messages array / context window, the model, tools, the
vector store, output. What the steps teach:

- The model keeps no state: the whole messages array travels to it every turn.
- The model only _asks_ for a tool. Your code runs it, the result goes back as
  a message, and the model is called again.
- The context window has a capacity and fills up; when it overflows, something
  is cut or summarized, on screen.
- RAG: the question goes to the vector store, the top-k passages come back and
  are pasted into the prompt. The model read what arrived, it did not "query a
  database".
- System prompt, `stop_reason`, structured output and retries as explicit
  steps.
- Cost and cache: the repeated prefix is reused, and tokens add up on every
  turn of the loop.

Predict fits well ("what will `stop_reason` be?", "what does the model receive
now?").

The interpreter is not used: a trace is a recorded or hand-written script, so
there is no API key and no backend, and the same program always gives the same
trace, as seeded `Math.random()` does today. The work is generalizing the cards
and `Source` beyond the JavaScript panels.

Examples, in the same progression as the JavaScript ones: a single call; a
two-turn conversation (the history sent again); one tool; a loop with several
tools; RAG; the context overflowing.

Cheap to try first: two or three hand-written traces would show whether the
metaphor holds before anything is invested in it.

## Known gaps

- Chrome reports "ResizeObserver loop completed with undelivered
  notifications" while cards grow and the ones below make room (about 20 in a
  70-step run). It is harmless: the notifications arrive a frame later, and
  Next.js does not list it. The explanation panel used to add more by changing
  height with the length of each step, which resized the whole canvas; it now
  keeps one height.
- An anonymous function returned from a call shows as `ƒ anonymous()`, as in
  JavaScript, where it has no name either.
