# Underhood

An interactive JavaScript, TypeScript and React execution visualizer. Follow values as they move between source code, memory, the expression lab, function contexts, the call stack, console output and the simulated DOM.

Built with **Next.js App Router, React, TypeScript, Tailwind CSS, React Flow, Framer Motion, and Babel Parser**. The interpreter is framework independent and runs locally. No credentials, backend, or external services are required.

## Run locally

Requires Node.js 20.9 or newer.

```sh
npm install
npm run dev
```

Open the URL printed by Next.js (normally `http://localhost:3000`). If the port is already occupied, Next.js chooses another available port.

```sh
npm test           # Interpreter behavior and safety regressions
npm run typecheck  # Strict TypeScript
npm run lint       # React / Next.js checks
npm run build      # Production build
npm start          # Serve the production build
```

## Try it

1. The app opens on **Value vs reference**. Select it again, or Variables, If / else, While loop, For loop, Break & continue, Functions, Try / catch, Closures, Classes, Event loop, Input & conversion, or Template strings from the topbar.
2. Press **Step** to advance exactly one semantic event. A line can produce several events: read, evaluate, assign, or output. **Next line** (the button beside Step, or **Shift + →**) runs the rest of a line at once, including any function it calls, and stops early at a breakpoint inside that call.
3. Follow the **From → To** strip. The source lights up, a value cartridge travels along an orthogonal rail, then the destination reveals the received value. The connection stays visible afterward.
4. Use **Previous** to restore an earlier state, including memory, scopes, stack, output, and input history. **Reset** starts a fresh run and clears recorded responses.
5. Use **Replay step** to watch the current transfer again without advancing, and **Focus path** to dim unrelated panels. **Play** waits for every delivery and calculation, and picks up again by itself once you answer a prompt; **Pause** freezes the packet too. Change speed from 0.25× to 3×.
6. **Share** copies a link that opens this exact program; the code travels in the URL fragment, which is never sent to a server. Select the pencil to paste your own code. **Apply code** parses it and prepares a fresh trace; it does not run arbitrary JavaScript.
7. Select a timeline mark to inspect a particular event. Click a **line number** to set a breakpoint: **Play** pauses whenever execution arrives at that line, and the skip button next to **Step** jumps straight to the next arrival. The active line marks the exact code a step is about and, once the step settles, shows what that code became (`i < 3` turns into `true`, `sum(2, 3)` into `5`). Below the canvas, the step lists what it changed (`i: 0 → 1`).
8. Turn on **Predict** to guess before you watch: before a step that produces something new (the answer of a test, the result of a computation, a counter after `++`), a small dialog asks what it will be, in the words of the code (`aluno.notas[1]`), marks the answer, and only then runs the step. An answer that is true or false is a choice between two buttons. It sits low and leaves memory and code readable. Steps already asked about are not asked again when you go back and forth; the button keeps the score. Timeline seeking and breakpoint jumps do not ask.
9. When `prompt()` is reached, the question travels to **Program input**, then the rest of the screen dims and a dialog asks for your answer. **Look around first** closes the dialog without answering; the Program input card still accepts the answer. **Send** returns a string (even for digits); **Cancel** returns `null`. `Number(...)` shows a separate conversion event. Playback waits for your response. **Previous** and **Replay** reuse recorded responses; **Change inputs** starts over.
10. The whole scene is one canvas. **Scroll or pinch** to zoom, drag the background to pan, and drag cards by their titles. Over a card whose content overflows (a long program, a full console) the wheel scrolls that card instead. **Fit all cards** frames the entire scene, **Focus active cards** frames the current origin and destination, and **Reset card positions** restores the layout without restarting execution.

The page itself never scrolls. Source code, memory, expression evaluation, stack, and console are movable React Flow cards; programs that call `prompt()` add a Program input card, and the canvas frames it whenever a question is waiting outside the view. The editor card widens while you edit. The memory, expression and call stack cards take the height their content needs (memory and stack up to a limit) and the cards below them move out of the way, returning when they shrink. Cards scroll internally when constrained by the available space. Fitting the view reserves the top of the canvas for the floating tools, so they never cover a card. Controls and the From → To strip share one slim bar above the canvas; the explanation and the timeline (with the colour key for its marks) sit outside the zoomable canvas, with expandable details on phones. Zoom and framing tools float in the canvas corner. The starting arrangement is chosen from the canvas shape: two rows normally, one row on short, wide screens. The active origin and destination stay illuminated, while Focus path darkens unrelated cards. A value that stays inside one card travels alone, with no rail drawn; a value that stops existing (a variable whose scope ended, an object nothing points to) turns to dust. Going back up a loop moves no value, so it is drawn inside the code card, as a thin bracket in the gutter. Rails between cards leave and reach a card square to its edge, turn in arcs, prefer the route with the fewest corners, and keep clear of the cards they pass. With Focus path on, faded cards are not in the way, so a rail runs straight to its destination; with it off, rails go around every card. They update when cards move, the viewport changes, or Focus path is toggled.

Keyboard (**?** shows the full list): **Space** plays or pauses, **→** steps forward, **Shift + →** runs the rest of the line, **←** goes back, **R** resets. In the editor, **Tab** inserts two spaces and **Ctrl/Cmd + Enter** applies changes. Shortcuts are inactive while typing or while any dialog is open. Clicking inside a card keeps them active; a card reached with **Tab** owns the arrow keys instead (**Enter** selects it, arrows reposition it).

The canvas opens on a readable view of the code whenever fitting all cards would make its text too small, including tablets and short laptops. **Show card** switches between panels; **Fit all cards** is an explicit overview. **Follow the value** frames both active cards during transport, then brings the destination back to reading size on arrival, even when the cards have been dragged apart. Choosing a card or the overview turns Follow off; **More canvas controls** holds Follow, Steps, Trace table, Focus and Reset positions. **Trace table** (JS·TS) fills in a dry run table as the program runs: one row per line executed, conditions and returns, one column per variable and per heap box, and the output. Clicking a row goes to it. On a phone, card content scrolls inside the available space. Tap the step summary to expand its explanation and timeline; **More actions** keeps Share and help within reach. Resizing the canvas preserves dragged card positions.

The interface follows the system's reduced-motion preference. The state and explanatory text remain available when movement is disabled.

## Architecture

```text
Source code
  → Babel Parser + explicit syntax validation
  → AST interpreter + lexical environments
  → ordered semantic events + independent state snapshots
  → playback cursor
  → React panels + event-driven Framer Motion transfers
```

- `src/parser/parseCode.ts`: parses JS and TypeScript, validates the supported AST subset before execution, and supplies line-aware errors.
- `src/interpreter/environment.ts`: lexical binding lookup, initialization, constants, and function environments.
- `src/interpreter/evaluateExpression.ts`: primitive operator semantics.
- `src/interpreter/interpreter.ts`: statements, expressions, loops, calls, returns, execution budgets, and immutable trace snapshots.
- `src/trace/events.ts`: discriminated event types, primitive values, provenance, stack/context snapshots, and the initial state.
- `src/trace/substitution.ts`, `changes.ts`, `breakpoints.ts`, `prediction.ts`: what marked code becomes, what a step changed, when execution arrives at a marked line, and what is worth predicting (with how a typed answer is marked). All pure, all tested.
- `src/share.ts`: a program in a URL fragment, and back.
- `src/trace/describeEvent.ts`: concise educational explanations derived from events.
- `src/animation/animationController.ts`: maps semantic events and value origins to spatial transfers. No example-specific animation logic.
- Values travel at a steady pace (about 340 px/s at 1×, between 0.9 s and 3.6 s a trip): the overlay reports each rail's length and the clock turns it into time, so a far card takes longer to reach instead of making the value fly past unread. The speed control scales the whole step; it is not what makes one long trip readable.
- `src/animation/useJourney.tsx`: one pausable, speed-aware clock shared by moving packets, destination values, calculation results, and autoplay. Previous and timeline seeking restore snapshots immediately.
- `src/animation/railGeometry.ts`: rounded orthogonal paths, the straight stubs that join a rail to its cards, and distance-based interpolation for the packet.
- `src/animation/panelRouting.ts`: obstacle-aware shortest paths in which a turn costs extra, with clearance around cards, constrained to the canvas for transfers between canvas cards.
- `src/animation/canvasLayout.ts`: card arrangements, the choice between them, and how cards settle when one grows, as pure geometry.
- `src/visualization/ExecutionCanvas.tsx`: the full-window canvas: movable React Flow cards (source code and program input included), wheel zoom that yields to scrollable card content, pan, focus controls, and source/destination lighting. Layout changes never change interpreter state.
- `src/visualization/`: code, memory, expression lab, call stack, console, and a shared moving-value overlay.
- `src/hooks/useExecutionSession.ts`: recorded inputs, trace generation, playback cursor, pause/resume, reset, and keyboard shortcuts.
- `src/components/ExecutionTimeline.tsx`: timeline and seeking, including traces that grow after an input.
- `src/visualization/HeapPanel.tsx` and `ReferenceArrows.tsx`: the boxes, and the permanent arrows from every reference to its box. The heap sits beside memory so that no arrow has to cross another card.
- `src/visualization/InputPanel.tsx`: simulated prompts and immutable input history.
- `src/components/Menu.tsx`: the listbox behind the example picker and the speed control, in place of the platform's select popup.
- `src/components/Arrowed.tsx`: draws every arrow that would otherwise be typed, so it is the same shape at every size. Code is set without ligatures, because a learner has to see the three characters of `===`.
- `src/visualization/StepsPanel.tsx`, `Dust.tsx`: the run so far in words, and what a value leaves behind when it stops existing.
- `src/trace/traceTable.ts`, `src/visualization/TraceTablePanel.tsx`: the run as a dry run table, derived once from the trace and drawn as of the current step.
- `src/components/ShortcutsDialog.tsx`: the keyboard shortcuts list, opened from the header or with **?**.
- `src/components/PromptDialog.tsx`: the modal that collects a `prompt()` answer. Escape cancels, which returns `null`, as `window.prompt` does.
- `src/visualization/TemplateAssembly.tsx`: inserts evaluated operands between literal string segments.
- `src/examples/examples.ts`: 31 editable sample programs: 19 JS/TS and 12 React, including input, closures, async work, forms, refs and render behavior.
- `src/App.tsx`: composes the fixed HUD rows and the canvas between them.
- `src/app/styles/`: one stylesheet per area of the interface, imported in order by `globals.css`. A rule lives in the file of the element it styles; scoped overrides of shared pieces (panels, headings, buttons) stay in `00-base.css` so rules competing for one element keep their order.

Each event has a source line and execution context. Values carry their origin (code, memory, expression, or returned value). Each trace step holds its own state snapshot; going backward selects an earlier snapshot instead of attempting to reverse arbitrary mutations. Playback only selects snapshots. When a prompt needs a new response, interpretation suspends. Submitting it regenerates the bounded trace using recorded answers; its existing prefix stays identical, and the cursor advances to the response event. No host JavaScript is executed.

A function is a value: plain data (`id`, name, parameter names) that points, through the interpreter's own table, to its code and to the scope it was created in. Snapshots therefore stay independent, and two function values are equal when their ids match. When a scope's code finishes but a function born in it is still held somewhere, the scope stays in memory as a dashed "finished, kept alive by …" context; between statements of global code, scopes that no variable can reach any more are dropped. Calls to a name must refer to something the program declares, which keeps the promise of a clear error up front even in branches that never run.

Functions are registered during context creation (hoisting), then their bodies execute only on calls. Calls push a frame; a separate entry event creates parameters. Returns move the value to the call site before the exit event pops the frame. The caller then consumes the result.

Loops emit explicit body, update, return-to-condition, and exit events. The code indicator travels back to the condition (or, for `do…while`, to the top of the body), and the stage diagram explains the cycle. `break` and `continue` are events of their own, and a loop's exit records whether the condition or a `break` ended it. A conditional expression shows its test as a condition, then only the chosen side runs and keeps its own origin.

## Supported MVP subset

The expression lab retains intermediate results and captured values in labeled source registers. If a side effect has already changed a variable, the renderer routes the earlier value from its saved copy rather than from a live cell containing a different value.

- `let` / `const` declarations and reassignment of mutable bindings; `var`, hoisted to its function as `undefined` and announced there
- Numbers, strings, booleans, `null`, `undefined`, `NaN`, and `Infinity`
- Arrays and objects, in the **Heap**: literals, `xs[i]`, `o.key`, `o["key"]`, writes to them (including `+=` and `++`), `length`, identity with `===`, and `typeof`. A variable holds a reference (`→ #1`), drawn as a permanent arrow to the object's box; copying a variable copies the arrow, not the box. Objects that nothing references any more leave the heap.
- Array methods, none of them native: `push`, `pop`, `shift`, `unshift`, `splice`, `reverse`, `includes`, `indexOf`, `lastIndexOf`, `at`, `join`, `slice`, `concat`, `flat`, `fill`, and with a function `forEach`, `map`, `flatMap`, `filter`, `reduce`, `find`, `findIndex`, `some`, `every`, `sort`. Each is modelled against the heap and leaves the reads and writes it costs; each callback is an ordinary call, a frame on the stack per entry. Callback iteration captures the initial array length while reading values at the time of each visit; `for…of` continues to visit appended entries. Sparse arrays remain outside the model. `sort` is stable, compares as text when given no function (so `[10, 9]` stays in that order), and writes only the entries that move; `splice` moves the later entries one write at a time, and writing `xs.length` shortens an array. A method that hands back a new box (`split`, `slice`, `concat`, `flat`, `Object.keys`) creates it and then shows the call as the computation it was, so the pieces are seen travelling into it. Also `Array.from`, `Array.isArray`, `Object.keys`, `Object.values`, `Object.entries`, `Object.assign`, `Object.fromEntries`, and `for…of` over arrays and text, with destructuring (`for (const [key, value] of Object.entries(o))`)
- Objects as dictionaries: `for…in` over keys (whole-number keys first, then the rest in the order they were added, as in JavaScript), `delete o.key`, the `in` operator, optional chaining (`o?.a`, `o?.[k]`, `o?.f()`, `o.f?.()`, `f?.()`), and calling a function stored in a box (`fs[0]()`, `actions[name]()`), with the box as `this`. Prototypes are not modelled: reading `o.toString` gives `undefined`, though `in` answers as JavaScript does for inherited names
- `Map` and `Set`, in the **Heap**: `new Map(pairs)`, `new Set(values)`, `set` / `add` (chaining), `get`, `has`, `delete`, `clear`, `size`, `forEach`, `for…of`, spread, `Array.from` and `Object.fromEntries`. A map is drawn as `key => value` rows and a set as values with no index. Keys are matched with SameValueZero (`NaN` finds `NaN`, `1` is not `"1"`, two `{}` are two keys), and an entry is found by its key in one **Look up** step, while `includes`, `indexOf` and `lastIndexOf` show a read for every entry they compare. `keys()`, `values()` and `entries()` work where they are consumed at once (`[...m.keys()]`); `WeakMap`, `WeakSet` and `WeakRef` are refused with the reason. The design is in `docs/collections-design.md`
- Classes: `class`, `constructor`, fields, methods, `new`, `extends`, `super(…)` and `super.method()`, and `instanceof`. A class is a value, like a function, and lives outside the heap; an instance is a box that shows its class name and holds only what the constructor stored, because the methods stay with the class. The design is in `docs/classes-design.md`
- Errors as objects: `new Error("…")`, `TypeError` and `RangeError`, with `message` and `instanceof`. Caught interpreter runtime errors are objects of the corresponding error class, with `message` and `instanceof`
- Asynchrony without waiting: `setTimeout` / `clearTimeout`, promises (`new Promise`, `.then` / `.catch` / `.finally`, `Promise.resolve` / `reject` / `all` / `race`), and the event loop that decides the order. A clock in virtual milliseconds moves only when nothing is left to run; an **Event loop** card shows the microtask queue and the timers with their due times, and a promise is a box in the heap whose `estado` and `valor` the learner watches settle. A rejection nobody handles ends the program, as a browser reports it. `finally` calls its cleanup without arguments, waits for it, and preserves the original result unless the cleanup throws or rejects. `async` functions and `await`: an async call runs to its first `await`, hands back a promise and returns at once; while it waits, its frames leave the call stack and come back when a microtask carries it on, which the steps say in words. The interpreter runs on a stack of its own to make that possible, and `docs/async-design.md` explains it
- `JSON.stringify` (with indentation) and `JSON.parse`: parsed text becomes new boxes in the heap, and a box that contains itself is refused as in JavaScript
- Text and numbers, as computations in the Expression lab: `s.length`, `s[i]`; `toUpperCase`, `toLowerCase`, `trim`, `includes`, `startsWith`, `endsWith`, `indexOf`, `charAt`, `slice`, `replace` (text for text, no patterns), `repeat`, `padStart`, `padEnd`, and `split(separator, limit)`, whose limit follows the unsigned 32-bit conversion and whose result is an array in the heap; `toFixed` and `toString` on numbers; `lastIndexOf`, `at` and `localeCompare` on text. Every name is listed by hand in `src/interpreter/primitives.ts`; anything else is refused by name
- `Math.floor`, `ceil`, `round`, `trunc`, `abs`, `sqrt`, `pow`, `max`, `min`, and `Math.PI` / `Math.E`; `Number.isInteger`, `isNaN`, `isFinite`, `parseInt`, `parseFloat`, `MAX_SAFE_INTEGER`, `MIN_SAFE_INTEGER`, `EPSILON`; `Math.random()` is seeded by the program's text, so the same code always draws the same numbers and a regenerated trace keeps its prefix
- Objects with behaviour: methods, `this` (bound by how the function is called; an arrow function uses the `this` of the place it was created), shorthand properties and computed keys
- Destructuring of objects and arrays (defaults, renames, holes, rest) in declarations, parameters and assignments, so `[xs[0], xs[1]] = [xs[1], xs[0]]` swaps; spread into arrays, objects and calls, text included (`[..."abc"]`); rest parameters
- Template strings, escaped text and ordered `${…}` interpolation
- Whitelisted `Number()`, `String()`, `Boolean()`, `parseInt()`, `parseFloat()` and `isNaN()` conversions, and modeled `prompt(message, defaultValue)` input (string response or `null` cancellation)
- Arithmetic `+ - * / % **`, comparisons `< <= > >=`, equality `=== !== == !=`
- Logical short-circuit operators `&& || ??`; unary `! + - typeof void`
- Assignment `= += -= *= /= %= **=`, and `??= ||= &&=`, which store only when the value already there asks for it and do not even work out the right side otherwise; prefix/postfix `++ --`
- Blocks, `if / else`, `while`, `do…while`, and `for`
- `break` and `continue` (without labels), and the conditional operator `test ? a : b`
- `switch` with strict comparison of each `case`, fall-through, `default`, and `break`
- `throw`, `try` / `catch` / `finally`: a throw abandons blocks and calls on its way to the nearest catch, `finally` always runs, and an uncaught throw ends the program. A `catch` also receives the interpreter's own runtime errors as error objects, but never the visualizer's limits: the step budget, the call-stack limit and unsupported syntax cannot be swallowed
- Function declarations, function expressions and arrow functions (expression or block body), parameters with default values, calls, and returns
- Functions as values: stored in variables, passed as arguments, returned, called at once (`add(2)(5)`, IIFEs), compared by identity, and `typeof`
- Closures: a scope outlives its call while a function created in it can still be reached, and `for (let …)` gives each iteration its own binding
- `console.log`, including multiple arguments
- Basic TypeScript primitive annotations, unions, type assertions, and non-null assertions

Supported TypeScript annotations are erased for interpretation: primitive and literal types, their unions, parentheses, assertions and non-null assertions. Array type annotations (`number[]`), type aliases, interfaces, generics and function type annotations are refused. **This is not a TypeScript type checker.** The UI intentionally exposes semantic actions, not VM bytecode or real heap addresses.

Block scoping, lexical function lookup, function hoisting, constant enforcement, and temporal dead zone errors are included to keep the supported examples accurate. Advanced scope and recursion teaching are not a product feature of this MVP.

## React mode

A **JS · TS / React** selector in the header switches the parser, the examples
and the cards. Angle-bracket assertions (`<T>value`) work in JS·TS;
React mode reserves those brackets for JSX. React programs share as `#react=` links.

JSX evaluates to an element description outside the heap. `render(<App />)`
runs the render phase, then the commit phase creates or updates the simulated
page in the **Browser** card. **Components** shows props, hooks, render counts
and why each component rendered. The **DOM** card shows the tree beside the
page, marks commit changes, and connects DOM references to their heap boxes.
Children, fragments, conditionals, keyed lists and custom hooks are supported,
as are limited tutorial imports from `react` and `react-dom/client`.

State and scheduling include `useState` (including lazy initialization and
functional updates), batching, the same-value bailout via `Object.is`,
`useReducer`, `useEffect` with dependency comparison, cleanup and unmount,
`useRef`, `React.memo`, `useMemo` and `useCallback`. State updates from timers,
promises and `await` also render. DOM refs support `focus()` and `blur()`;
focus is drawn in the preview without taking the app's keyboard focus.
A component's hooks are a list matched by call order, as in React: a render
that calls a hook the previous one did not, or returns before reaching one it
called, stops with React's own error; another kind of hook in the same place
logs React's warning and reads what the other one kept.

The help names the data structure behind each card: the call stack is a
stack, the microtasks a queue, the timers a priority queue, the heap a graph
whose unreachable boxes are collected, the scopes a chain, and, in React mode,
the components and the DOM trees and the hooks a list. A Map or a Set is a
hash table: an entry is found by its key in one step.

The page supports clicks, controlled text inputs and checkboxes, `select`,
`textarea` and forms with `onSubmit`. One recorded click propagates from its
actual DOM target to ancestor handlers, and their state updates form one
batch. `stopPropagation()` stops ancestor handlers; `preventDefault()` cancels
the default action, including a button's form submission. Change and submit
handlers also propagate, including change listeners on ancestors of a control.
A checkbox records one activation; its click and change handlers share a batch.
Submitting without a handler still explains the page reload.
Events expose `type`, `target`, `currentTarget`,
`defaultPrevented`, `preventDefault()`, `stopPropagation()`,
`isDefaultPrevented()` and `isPropagationStopped()`. `target` stays fixed;
`currentTarget` identifies the current handler's node and becomes `null`
after dispatch.

Refs and event targets share the same modeled DOM identity. Readable fields
include `tagName`, `id`, `className`, and, on the relevant controls, `value`,
`checked`, `disabled`, `type` and `placeholder`. Controlled fields expose the
native edit during their change handler and the controlled value afterward.
Select values reflect the selected option, including the implicit first choice
and options whose value comes from their text. DOM properties are read-only;
student writes and deletes, and reads of other fields, are refused by name.
Capture-phase handlers,
mouse/keyboard/blur event handlers, context and network fetching remain outside
this version. JSX accepts `style={{…}}` through a safe CSS property list and
`{...props}`; attributes outside the supported list, such as `href` and
`dangerouslySetInnerHTML`, are refused by name.

There are 12 React examples, covering initial render, clicks, effects, keyed
lists, controlled inputs, checkboxes, refs, reducer, forms, memo and render
reasons, props/lists, and a Map in state changed in place. The implemented phases and historical designs are
in `docs/react-design.md`, `docs/react-renders-design.md` and
`docs/react-dom-card-design.md`; current pending work lives in the mise.

A render travels to Components, a commit to Browser, and an interaction from
Browser to its handler in the code. Each session records up to 60 interactions;
Previous and Replay restore them within the session. Share opens the program
from the beginning, without the interaction history. At the limit, a visible
notice offers a fresh run. Event and render temporaries are collected between
interactions while reachable state, effects, handlers and DOM references stay
alive. The model has no concurrent rendering or StrictMode double render.

`tests/react-parity.test.ts` compares each example's initial page with React.
`tests/react-interaction-parity.test.ts` compares the live preview against
React after clicks, edits, propagation, default actions, state updates and
ref reads. `tests/react-events.test.ts` covers dispatch order, batching,
`currentTarget`, async callbacks, replay and unsupported DOM fields.

## Boundaries

The interpreter never uses `eval`, `new Function`, or native execution of the input. It cannot reach DOM, network, storage, imports, or host objects. `prompt()` is modeled inside the interpreter and input panel; it never calls `window.prompt`. The conversions, `Math`, `Number` and the methods of text and numbers are tables of named operations on primitive values; a program cannot reach anything that is not in them, and may declare those names for itself. `JSON` hands the host only plain data copied out of the heap, and copies what it parses back into new boxes. A name JavaScript has and the visualizer lacks (`Date`, `document`) is reported as missing, and no `catch` can hide that. `console.log` writes only to the visualizer's modeled console. Validation checks unsupported constructs even inside unvisited branches.

Static members, getters and setters, private names, class expressions, regular expressions, `Date`, labels, generators, Web APIs and general modules are outside this version. React mode accepts the limited tutorial imports described above; `async` / `await` is supported. Unsupported syntax receives a clear error instead of falling back to native execution.

Budgets keep examples bounded: 20,000 source characters, 4,000 AST nodes, AST depth 80, 50,000 interpreter operations, 5,000 events, 40 call frames, and 4,096 characters per string value. Text built out of arrays (`String(xs)`, sorting without a comparison, `in`, `JSON.stringify`) is counted while it is built and stops at the 4,096-character limit, and `flat` stops at the entry limit, so arrays that share their contents cannot run away with the page. A run that exceeds the event budget is reported as too long to show, not as an infinite loop, because the interpreter cannot tell the two apart. Output and input history are shared between consecutive snapshots until they change, which keeps long traces small. A program that fails with its own error (reading a property of `null`, a `throw` nothing catches) can be watched up to the failure: nothing after it is recorded, the last step is the error itself, in the state of that moment (still inside the call that failed), and the banner appears when the learner reaches it. A syntax error, or anything the visualizer cannot show, reports at once and disables playback until edited. No partial trace is presented as a complete program.

## Validation

The automated suite checks values, independent snapshots, both branches, block lifetime and shadowing, constant reassignment, short circuiting, loops and iteration counts, `break` / `continue` / `do…while`, conditional expressions, bounded execution with room to edit the samples, traces that record nothing after a failure, canvas arrangements, function arguments/returns, nested early returns, hoisting, lexical lookup, TypeScript input, unsupported syntax, function values, closures and the scopes they keep alive, per-iteration loop bindings, code spans and substitutions, step changes, breakpoints, predictions and how answers are marked, share links, expression provenance, recorded input suspension/resumption, conversion, interpolation, and both reported sample programs.

Browser verification uses the project's [browser-harness instructions](AGENTS.md). It covers real controls, value transfers, console restoration, function frames, edited programs, error states, playback speeds, help, and responsive layout.

## References

- [Next.js installation](https://nextjs.org/docs/app/getting-started/installation)
- [Babel Parser](https://babeljs.io/docs/babel-parser)
- [Motion for React](https://motion.dev/docs/react-animation)
- [React Flow](https://reactflow.dev/learn)

For deployment to Vercel, installing the CLI with `npm i -g vercel` enables `vercel env pull`, `vercel deploy`, and `vercel logs`. Deployment is not required to run this MVP.
