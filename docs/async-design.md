# Asynchrony

The design this step is built from. Decided on 2026-09-19.

## The question it answers

```js
console.log("um");
setTimeout(() => console.log("três"), 0);
Promise.resolve().then(() => console.log("dois"));
console.log("um e meio");
```

Nobody guesses this order on the first try, and no amount of reading fixes it.
It is the one thing in JavaScript that a picture explains and a paragraph does
not: **what is running now, what is waiting, and who goes first.**

## What the learner sees

A new **Event loop** card, next to the call stack:

- **Now**: a clock that starts at 0 ms. Nothing here waits in real time; the
  clock moves when there is nothing left to run.
- **Microtasks**: what a settled promise has lined up. They all run before any
  timer, which is why `dois` lands before `três`.
- **Timers**: what `setTimeout` left for later, each with the time it is due.
  `setTimeout(f, 0)` is not "now": it is "after everything on the stack, and
  after every microtask".

The story a step tells is the point: _"The stack is empty. The first thing
waiting is a microtask, so it goes before the timer due at 0 ms."_

A promise is a box in the heap, labelled `Promise`, holding what it knows:

```
#2 Promise   estado: "pending"
#2 Promise   estado: "fulfilled"   valor: 42
```

The learner watches it settle, and watches the functions it was holding move
into the microtask queue. `then` gives back another box, which is why chains
work.

## The model

- **Virtual time.** A clock in the runtime state, in milliseconds. Running a
  program never sleeps: when the stack is empty and the microtask queue is
  empty, the clock jumps to the earliest timer.
- **Two queues**, in the state and on the card: microtasks (a line, first in
  first out) and timers (earliest time first, and among equals the order they
  were set).
- **The loop**: the program's statements run to the end; then the queues are
  drained, microtasks first, each one followed by the microtasks it creates,
  until nothing is left. Every callback is an ordinary call, with a frame on
  the stack, as a callback of `map` is today.
- **Promises are boxes.** `new Promise((resolve, reject) => …)` runs its
  function at once, as JavaScript does, and hands `resolve` and `reject` as
  values the program can call later. Settling writes `estado` and `valor` into
  the box, which the learner sees, and lines up the reactions as microtasks.
- **`then` / `catch` / `finally`** each give back a new promise box, settled
  from what the reaction returns (a promise returned from a reaction is waited
  for, as in JavaScript).
- **`Promise.resolve` / `reject` / `all` / `race`**, because a chain without
  them is hard to write.
- **A rejection nobody handles** ends the program with an error, the way a
  browser reports it, instead of passing in silence.

## How `await` works here

`await` asks for something the interpreter could not do at first: **pause in
the middle of a call and carry on later**. It was built the same day, the way
the doc's first option described, and this is what it took:

- **The interpreter runs on a stack of its own.** Every step of it —
  `statement`, `evaluate`, `callFunction` and the rest — is a generator, and
  each one delegates to the next with `yield*`. A run can therefore stop
  anywhere and be carried on.
- **An async call starts its own run.** `f()` runs until the first `await`,
  hands back a promise, and returns to the caller at once. What is left of it
  is a paused run, held with the promise it will settle.
- **While it waits, its frames leave the stack.** The learner sees
  `stack − pedido("cafe")` in the step's changes, and the Call stack card
  free for whatever the program does next. When what it waited for settles, a
  microtask carries the run on, and the frames come back.
- **`await` on a plain value still waits one turn of the queue**, as
  JavaScript does, and a rejection is thrown back in at the `await`, where the
  function's own `try` can catch it.
- **The step says it in words**: _"pedido() waits here, for → #3. The function
  steps aside and the stack is free again."_

`for await` and generators are still refused, each by name.

## What changes in existing features

- **Runtime state** gains the clock and the two queues; snapshots share them
  until they change, like the console.
- **Step budget**: a timer that sets itself again forever is stopped by the
  5,000-step budget, as any infinite loop is.
- **Garbage collection**: a function waiting in a queue keeps what it closes
  over alive, which is exactly what a queue does in JavaScript.
