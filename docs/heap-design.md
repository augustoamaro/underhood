# Heap: arrays and objects

Design for review. Nothing here is built yet.

## Why

Every value today is a primitive or a function, and it lives inside its
variable. That model is wrong for arrays and objects, and the difference is the
single most confusing thing for people learning JavaScript:

```js
const a = [1, 2];
const b = a;
b.push(3);
console.log(a); // [1, 2, 3] — "but I never touched a"
```

The visualizer should make the answer visible without a word of explanation:
`a` and `b` are two arrows to **one** box.

## What the learner sees

A new **Heap** card on the canvas, next to the Execution context card. It
appears only for programs that create an array or an object (as the Program
input card does for `prompt()`), and the starting arrangement makes room for it.

- A variable that holds an array or object shows a small reference chip
  (`→ #1`) instead of a value. The object itself is a box in the Heap card,
  labelled `#1`, listing its entries (`0: 1`, `1: 2`, `length: 2`, or
  `name: "Ana"`).
- An **arrow** runs from the chip to the box. It is permanent, not an
  animation: it is there for as long as the reference is. Two variables with
  the same reference are two arrows into the same box. Hovering a chip or a box
  lights the arrows that touch it, like the scope numbers do for closures.
- A reference inside another object (`{ address: {…} }`) is an arrow between
  two boxes inside the Heap card.
- Reading `xs[1]` sends the value from that entry of the box to the Expression
  lab. Writing `o.name = "Bia"` sends the value into that entry. `b = a` sends
  the _reference_ from one variable to the other: the packet is `→ #1`, and the
  learner watches a second arrow appear while the box does not move.
- An object nothing points to any more fades and leaves the card: garbage
  collection, shown rather than explained. It uses the rule already in place
  for closures (checked between statements of global code).

Functions stay as they are in this first version (a value chip of their own).
They are objects too, but moving them into the heap now would change every
function example for no gain in understanding.

## Data model

```ts
type Reference = { kind: "ref"; id: string };           // plain data, like FunctionValue
type Value = Primitive | FunctionValue | Reference;

type HeapObject = {
  id: string;                     // "#1", "#2", in order of creation
  type: "array" | "object";
  entries: { key: string; value: Value }[];   // arrays: "0", "1", …
};
type RuntimeState = { …; heap: HeapObject[] };
```

- A reference is plain data, so snapshots stay independent and JSON-able. Two
  references are equal when their ids match, which is exactly `===` in
  JavaScript.
- Snapshots share an object's frozen copy until that object changes (the same
  idea that keeps console output cheap today). A loop that pushes 100 numbers
  costs 100 small copies, not 100 × the whole heap.
- `Source` gains `{ kind: "heap"; id; key }`, so "Why this value?" keeps walking
  back through properties: _`total` came from `xs[2]`, which was written by
  `push(7)` on line 4_.
- New events: `heap-allocate`, `property-read`, `property-write`. Their anchors
  are `heap-#1` and `heap-#1:key`, in the convention the rails already use.
- `formatValue` needs the heap to print `[1, 2, 3]`; it gains an optional heap
  argument and prints a short preview (`[1, 2, 3, …]`) where space is tight:
  console lines, the From → To bar, substitutions in the code line.

## Language, in steps

Each step is usable on its own and is built test-first, like the rest.

| Step | Adds                                                                                                                                                                             | Example it unlocks                             |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| H1   | The model, the Heap card, arrows. Array and object literals, `xs[i]`, `o.key`, `o["key"]`, writes to them, `.length`, identity (`===`), `typeof`                                 | Value versus reference                         |
| H2   | Arrays without callbacks: `push`, `pop`, `shift`, `unshift`, `includes`, `indexOf`, `join`, `slice`, `concat`; `for…of`; `Object.keys`                                           | Building a list in a loop                      |
| H3   | Arrays with callbacks: `forEach`, `map`, `filter`, `reduce`, `find`, `some`, `every`. Each callback call is an ordinary call on the stack, which function values already give us | `map` / `filter` / `reduce`, seen call by call |
| H4   | Methods and `this`, shorthand properties, destructuring, spread and rest                                                                                                         | Objects that carry behaviour                   |
| H5   | Classes: `class`, `constructor`, `new`, methods, `extends`                                                                                                                       | Later, and only if wanted                      |

No native method ever runs. Each one is modelled by hand against the heap, and
each emits the events that let the learner watch it work (`push` is a
`property-write` plus a new `length`).

## Limits

Alongside the existing budgets: 200 heap objects, 100 entries per object,
previews cut at 24 characters. A program that exceeds them gets the same kind
of plain message the step budget gives, and these limits cannot be caught by
the program's `try`.

## What changes in existing features

- **What changed in this step**: `#1[2] = 7`, `#1.length: 2 → 3`,
  `#2 released`.
- **Substitution in the code line**: `xs[1]` becomes `2`; a whole array literal
  becomes `→ #1`.
- **Predict**: property reads and `length` become questions; methods that
  return values too.
- **Closures**: the reachability sweep follows references as well as scopes.
- **Layout**: the Heap card grows with its content and the cards below make
  room, as Memory does; the starting arrangements gain a place for it.

## Risks, and how they are handled

- **Arrow clutter.** Arrows are drawn only for references that are on screen,
  in a quiet colour, and brighten on hover. With Focus path on, arrows of
  faded cards fade with them.
- **Snapshot size.** Structural sharing per object, measured with a
  worst-case test before anything ships, as was done for the step budget.
- **The `Value` type widens again.** Function values already made every
  consumer go through `formatValue` / `valueType`, so the blast radius is
  known: the compiler lists every place that must learn about references.
- **Scope creep.** H1 alone delivers the mental model. H2–H4 are vocabulary
  on top of it and can stop at any step.

## Open questions for you

1. Arrow style: permanent arrows as described, or arrows only on hover with
   the `#1` labels doing the work the rest of the time?
2. Should H1 ship with its own example ("Value vs reference") as the default
   program the app opens with?
3. Is H5 (classes) wanted at all, or does H4 mark the end?
