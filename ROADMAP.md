# Roadmap

What the visualizer teaches today, and the steps that would raise the ceiling.
Decided together on 2026-09-19. Step 1 is done up to H4, steps 2 and 3 are
done; the rest is not started.

## Today

The imperative core, functions as values, and the heap (arrays and objects,
their methods, `this`, destructuring, spread): variables and scope (`var`
included), decisions and `switch`, loops, recursion, closures, callbacks,
`throw` / `try` / `catch` / `finally`, the everyday methods of text and numbers,
`Math`, conversions, objects as dictionaries (`for…in`, `delete`, `in`, `?.`)
and JSON. No classes, no asynchrony.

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
methods and `this`, destructuring, spread and rest. **Classes (H5: `class`, `constructor`, `new`, methods, `extends`)
were left out on purpose**, to be decided once H4 is in use.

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

Left for later: `split` shows only the array being created, not the
`"a,b".split(",")` computation that led to it (the same is true of `slice` and
`concat` on arrays); regular expressions.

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

Left for later: `new Error("x")` and `e.message` wait for `new`, which arrives
with classes (H5); `o.f?.()` (an optional call on a method); `fill`,
`Object.assign`, `Object.fromEntries`.

### 4. Asynchrony (large, independent of the heap)

`setTimeout`, promises, `async` / `await`, the event loop. Needs a task queue,
a microtask queue, a notion of time, and cards for them. The linear trace still
works once future events are modeled.

### Probably never

Modules, the DOM, `fetch`, generators, real TypeScript type checking.

## Known gaps

- On a phone the canvas opens on the whole scene at 25% zoom (the minimum), cut
  at the left edge and unreadable. From the first step the camera follows the
  value and frames the active card at about 96%, so only the first view is
  affected. Seen in a 390×844 viewport on 2026-09-19.
- Predict asks about a heap read by its box ("What will #1[0] be?"), not by
  the code (`aluno.notas[0]`); and an answer that is true or false is typed
  unless it comes from an `if`, which offers two buttons.
- After a loop ends, its card (iteration, stages, "no entries left") stays in
  the Expression lab until the program finishes.
- A runtime error in the learner's program (`null.x`) gets the same banner as
  a gap in the visualizer, "Cannot visualize this program", and playback stays
  off even for the steps before the error.
- Chrome reports "ResizeObserver loop completed with undelivered
  notifications" while cards grow and the ones below make room. It is harmless
  (the notifications arrive a frame later) and Next.js does not list it.
- An anonymous function returned from a call shows as `ƒ anonymous()`, as in
  JavaScript, where it has no name either.
- Hovering a heap box lights the arrows that arrive at it, not the ones that
  leave it for another box. The design says "the arrows that touch it".
