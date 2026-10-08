# Map and Set (UH-2)

Proposed on 2026-10-08. JS·TS mode, and React mode wherever state can hold
one. The idea came from looking at JavaScript through its data structures:
the call stack is a stack, the microtasks a queue, the heap a graph. A `Map`
and a `Set` are the hash tables of the language, and the reason to model them
is the contrast with an array. Two choices were made by the owner the same
day: a search through an array shows one read per entry it compares, and
`keys()`, `values()` and `entries()` work only where they are consumed at
once.

## The problem this solves

`new Map()` and `new Set()` are refused today ("Map is not available in the
visualizer yet"). Of 39 classic data-structure programs run through the
interpreter on 2026-10-08, the two that stopped there were the two that
reach for a hash table: two-sum with a `Map`, and removing duplicates with
`[...new Set(xs)]`.

The lesson they carry is invisible today even where arrays are concerned:

```js
const seen = new Set([3, 8, 1, 9, 4, 7, 2]);
const xs = [3, 8, 1, 9, 4, 7, 2];
seen.has(2); // finds it by its key: one step
xs.includes(2); // compares 3, 8, 1, 9, 4, 7, then 2: seven steps
```

`xs.includes(2)` is one step now, so both lines look equally cheap. `shift()`
already shows every entry it moves, one write at a time; a search should
show every entry it compares in the same way.

## What the learner sees

### The boxes

A `Map` is a box in the Heap card titled `#3 Map · size 2`, with one row per
entry, in insertion order:

```
#3 Map · size 2
  "ana"  ⇒  31
  #4     ⇒  true        ← a key can be an object: an arrow leaves the key
```

Keys are written as values, so `1` and `"1"` read differently, and a key or a
value that is a reference has its own permanent arrow, as an object's entry
does today.

A `Set` is a box titled `#5 Set · size 3` holding its values as chips in
insertion order, with no index above them: a set has no positions.

`size` has its own anchor, like an array's `length`, so a value can travel
from it.

### The steps

- `m.set("ana", 31)` on a new key is a write into a new row; on a key already
  there, a write into that row, which keeps its place.
- `m.get("ana")`, `m.has("ana")`, `s.has(2)`: one step, **Look up**, that goes
  straight to the row with that key and carries its value (or `undefined` /
  `false`) to where it is used. When nothing matches, it leaves from the box
  itself: "No entry with the key "bob"."
- `s.add(2)` on a value already there is a Look up that finds it ("already
  in the set; nothing is added").
- `m.delete(k)` removes the row (a delete step), or is a Look up that finds
  nothing and answers `false`.
- `xs.includes(x)`, `xs.indexOf(x)` and `xs.lastIndexOf(x)` read the entries
  they compare, one step each ("Compare `xs[3]` with 2: not equal"), in the
  order JavaScript compares them, and stop at the first match. Each keeps its
  own rule: `includes` finds `NaN` (SameValueZero), `indexOf` and
  `lastIndexOf` never do (`===`). Then the answer is worked out, as today. **Next line** still runs the whole line
  with one press.

### Elsewhere

- The console prints `Map(2) {"ana" => 31, "bob" => 27}`, `Set(3) {1, 2, 3}`
  and `Map(0) {}`, with the double quotes the console uses everywhere.
- `JSON.stringify(m)` is `"{}"`, `String(m)` is `"[object Map]"`, `typeof m`
  is `"object"`, and `m instanceof Map` is `true`.
- In React mode, `setPeople(people.set(k, v))` does not render again: it is
  the same `Map`, and `Object.is` says so. `setPeople(new Map(people).set(k,
  v))` renders. Nothing new is needed for this; it is the bail-out that is
  already modelled, and it becomes an example.

## The model

### A box with slots

```ts
type HeapObject = {
  id: string;
  type: "array" | "object" | "map" | "set";
  className?: string;
  entries: { key: string; value: Value; entryKey?: Value }[];
};
```

For a `map` or a `set`, `entries[].key` is the text the key is filed under:
`"ana"` for the text ana, `1` for the number, `#4` for a box, `NaN`, `true`,
`undefined`. Two keys get the same text exactly when SameValueZero calls them
equal, so the text is both the entry's identity and a readable name. A map
entry also carries its real key in `entryKey`; a set entry's value is its
key. Anchors use the text (`heap-#3:"ana"` for the value, `heap-#3:"ana":key`
for the key), and they are matched by value, never as CSS selectors, so the
quotes are safe.

Order is the order of the list. Updating a key keeps its slot; deleting and
adding the same key again gives a new slot at the end, as in JavaScript.

### SameValueZero

Keys are matched with SameValueZero: `NaN` matches `NaN`, `0` matches `-0`
(and `-0` is stored as `0`), `1` does not match `"1"`, and two `{}` are two
keys because they are two boxes. Filing entries under the key's text is the
visualizer's own bookkeeping, which is how a lookup finds its row in one
step. Nothing more is drawn: the specification asks for lookups faster than a
walk, not for buckets, and the learner is shown what the language promises,
not how one engine keeps it.

### Events

- **`lookup`**, new: `{ objectId, entryKey, slot?, found, value }`. Used by
  `get`, `has`, an `add` or `set` that finds its key, and a `delete` that
  misses.
- **`property-write`** and **`property-delete`**, reused for new and changed
  entries and for removals, keyed by slot, with `entryKey` added. Animation,
  "Why this value?", the step's changes and the trace table keep working
  through them.
- **`property-read`** gains `compared: { with: Value; equal: boolean }` for
  the reads a search makes. Predict never asks about a compared read; it
  still asks about the answer.

Every place that prints an entry (step text, changes, Predict, explanations)
goes through one helper, so a learner reads `#3 entry "ana"` and `#5 value
2`, never `#3["ana"]` or `#5[2]`, which would look like a property and a
position.

### Built-in classes

`Map` and `Set` are built-in classes, made the way `Promise` is today, so
`className`, `instanceof` and `new` need nothing new. `class Cache extends
Map` is refused by name.

### The API of the first version

- `new Map()`, `new Map([[k, v], …])`, `new Map(otherMap)`.
- `new Set()`, `new Set(array)`, `new Set("text")`, `new Set(otherSet)`.
  Building a set from an array is a write for each new value, travelling
  from `xs[i]`, and a Look up for each repeat.
- Map: `set` (returns the map, so calls chain), `get`, `has`, `delete`,
  `clear`, `size`, `forEach((value, key, map) => …)`.
- Set: `add` (returns the set), `has`, `delete`, `clear`, `size`, and
  `forEach(f)`, which calls `f(value, value, set)` as JavaScript does.
- `for…of` over a map (pairs) or a set (values), spread into arrays and
  calls, `Array.from(m)` and `Array.from(s, f)`, `Object.fromEntries(m)`,
  and `new Map(Object.entries(o))`.
- `keys()`, `values()` and `entries()` only where they are consumed at once:
  the right side of a `for…of`, a spread, `Array.from`, `new Map` / `new
  Set`, `Object.fromEntries`. Anywhere else they are refused by name, with
  the way out: "spread it: `[...m.keys()]`". The visualizer has no iterator
  objects, and an array returned in their place would be a box JavaScript
  never makes (`Array.isArray(m.keys())` would answer `true`).

Iteration is live, as in JavaScript: a loop visits the next slot after the
last one it visited, so an entry added during the loop is visited and one
deleted before its turn is not.

`for (const [k, v] of m)` and `m.forEach((v, k) => …)` bind the key and the
value straight from the row. JavaScript hands the loop a new `[k, v]` array
each turn; that array is a temporary nothing keeps, and drawing one box per
turn would bury the map. The step says so in words, so nothing is hidden:
"JavaScript hands the loop a new `[key, value]` pair each turn; it is not
drawn." A bare `for (const pair of m)` or `[...m]` does make real `[k, v]`
boxes, because there the program holds them.

### Properties are not entries

`m.ana`, `m["ana"]` and `s[0]` read `undefined`, as in JavaScript, and the
step says why: entries are not properties; use `m.get("ana")`. Writing
`m.ana = 1` or `m.size = 3` is refused by name.

### Reachability and budgets

A map holds its keys as strongly as its values: the collector follows both,
so `o = null` leaves `o`'s box alive while it is a key somewhere. That is the
case `WeakMap` exists for, and why it is refused for now with its own
message ("its entries vanish when nothing else holds the key, which the
visualizer does not model yet; use a Map"). `WeakSet` and `WeakRef` get the
same treatment.

A map or a set counts as one object and is held to the 100-entry limit.
When a run ends on the 5,000-step limit and most of its steps were compared
reads, the message says so and suggests a `Set`.

### Trace table

No new columns: a box's column shows `formatValue`, which learns to write
`Map(2) {…}` and `Set(3) {…}`.

## Testing

- `tests/collections.test.ts`: SameValueZero (`NaN`, `-0`, `1` and `"1"`,
  two `{}` keys), order after delete and re-add, every method, chaining,
  properties versus entries, live iteration, collection through keys,
  refusals, budgets.
- `tests/collections-parity.test.ts`: about twenty fixtures run through the
  interpreter and through the host's JavaScript in `node:vm`, the way
  `docs/evals/2026-10-08/corpus.eval.ts` does, comparing what they print.
  The corpus cases `gap-map` and `gap-set` must match.
- The contrast: `includes` over seven entries makes seven compared reads
  before its answer; `has` on a set of seven makes one Look up.
- A DOM test for the Heap card: map rows, set chips, and `data-ref-to` on
  both a key and a value that are references.
- The browser, through the harness: arrows from keys, the Look up flight,
  and both examples.

## Phases

1. **The model.** Types, slots, SameValueZero, the built-in classes,
   constructors, the methods, `lookup`, the console, JSON, conversions,
   collection, refusals, budgets. _Done when_ `tests/collections.test.ts`
   passes and `gap-map` and `gap-set` match.
2. **Iteration.** `for…of`, spread, `Array.from`, `forEach`, the iterators
   consumed at once, `Object.fromEntries`, live iteration, `new Set(xs)`.
   _Done when_ the parity tests pass.
3. **The Heap card.** Map rows, set chips, the `size` anchor, the step text,
   the Look up flight, arrows from keys. _Done when_ the DOM test passes
   and the browser check shows clean arrows.
4. **The contrast.** Compared reads in `includes`, `indexOf` and
   `lastIndexOf`, Predict leaving them alone, the budget message, two
   examples (**Set vs includes**, and **Map in state** in React mode), the
   help and the README. _Done when_ the contrast test passes and every
   example stays within budget.

## Risks

- **Arrows from keys.** Today an arrow leaves a chip at the right edge of its
  box. A key chip sits at the left of its row, and an arrow from it would
  cross the rows below; it needs a route along the row's own gutter.
- **Trace length.** A search costs one step per entry it compares. Removing
  duplicates with `includes` over 100 entries is about 5,000 comparisons, the
  whole budget; the budget message has to point at the `Set`.
- **Entries read as properties.** Any text that prints an entry without the
  helper would show `#3["ana"]` or `#5[2]`.

## Left out

`WeakMap`, `WeakSet` and `WeakRef` (refused with a message), `Map.groupBy`,
the set methods (`union`, `intersection`, `difference` and the rest),
iterator objects and `next()`, destructuring a set directly
(`const [a] = s`, refused with `[...s]` as the hint), and subclasses of
`Map` and `Set`.
