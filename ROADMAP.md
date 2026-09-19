# Roadmap

What the visualizer teaches today, and the steps that would raise the ceiling.
Decided together on 2026-09-19; nothing below is started.

## Today

The imperative core, functions as values, and the heap (arrays and objects,
their methods, `this`, destructuring, spread): variables and scope (`var`
included), decisions and `switch`, loops, recursion, closures, callbacks,
`throw` / `try` / `catch` / `finally`. No data structures, no asynchrony.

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

### 2. Asynchrony (large, independent of the heap)

`setTimeout`, promises, `async` / `await`, the event loop. Needs a task queue,
a microtask queue, a notion of time, and cards for them. The linear trace still
works once future events are modeled.

### Probably never

Modules, the DOM, `fetch`, generators, real TypeScript type checking.

## Known gaps

- On a phone the cards open at about 27% zoom and only become readable after
  a pinch. Idea: follow the active cards automatically.
- An anonymous function returned from a call shows as `ƒ anonymous()`, as in
  JavaScript, where it has no name either.
