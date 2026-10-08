# The prototype chain (UH-25)

Proposed on 2026-10-08. JS·TS mode. Three choices were made by the owner the
same day: a class's methods live in a box of their own, `Account.prototype`;
JavaScript's own prototypes sit on a collapsed shelf, not in the heap; and a
lookup that walks the chain is one step whose animation goes link by link.
Only the first phase is planned now; the second waits until the first has
been used for a while.

## The problem this solves

JavaScript finds a property by walking a linked list. An object has its own
entries and one hidden link, `[[Prototype]]`, to another object; a read that
misses the object's own entries follows the link, and the next, until it
finds the name or reaches `null`. `class` is a way to write that list, not a
different mechanism.

None of it is visible today. The visualizer keeps a class's methods with the
class itself, so a method call never shows where the method came from;
`o.toString` reads `undefined`, because there is no `Object.prototype` to
find it on; and `extends` is a chain the learner is told about but never
sees.

```js
class Account {
  constructor(owner) {
    this.owner = owner;
  }
  describe() {
    return "Account of " + this.owner;
  }
}
const a = new Account("ana");
a.describe(); // not in a: found on Account.prototype
a.toString(); // not in a, not on Account.prototype: found on Object.prototype
```

## What the learner sees

### The prototype box

A class declaration creates one box, `#1 Account.prototype`, holding
`constructor` and the methods. The box looks like any object's, with its
entries dimmed: they are not enumerable, so `for…in` and `Object.keys` do
not list them. `new Account("ana")` makes `#2 Account` with only what the
constructor stored, and a quiet, dashed arrow, `[[Prototype]]`, from `#2` to
`#1`. A second instance draws a second dashed arrow into the same box: one
`describe`, shared.

`class Saving extends Account` makes `#3 Saving.prototype`, whose own dashed
arrow leads to `#1`. The chain is there to read: `#4 Saving → #3 → #1`.

### The shelf

`Object.prototype`, `Array.prototype`, `Function.prototype`,
`Error.prototype` and `Promise.prototype` are JavaScript's own. They are not
boxes in the heap: drawn there they would crowd every program, even
`let x = 1`, and use up the 200-object budget. They sit on a shelf at the
foot of the Heap card, collapsed to one line each, which lists their names
when opened (`toString`, `hasOwnProperty`, … for `Object.prototype`). The
shelf appears from the first step that uses a prototype.

A link to the default (an object to `Object.prototype`, an array to
`Array.prototype`) is not drawn: it would be on every box. The link from a
class's prototype box to `Object.prototype` is drawn, to the shelf, because
that is where the chain visibly ends.

### The walk

A read that hits the object's own entry is one step, as today. A read that
misses is still one step, **Look up the chain**, whose packet travels link
by link: from `#2` along the dashed arrow to `#1`, where `describe` is, and
then to where the value is used. The step says the path in words: "`describe`
is not in `#2`; found on `Account.prototype` (`#2 → #1`)." When the name is
nowhere, the walk ends on the shelf: "… not on `Object.prototype` either: the
chain ends at `null`, so the result is `undefined`."

A method call shows the same walk before the call, so `a.describe()` is no
longer a call out of nowhere. Calls to the methods the visualizer already
models (array, text and number methods, `then`) stay as they are: their
names are listed on the shelf, and walking to them would only add steps.

### Writes

An assignment always writes on the object itself, never up the chain.
Writing a name the chain already has creates an own entry that hides it, and
the step says so: "`#2.describe` now hides `Account.prototype.describe`."
`a.count += 1` on an inherited `count` reads up the chain and writes on `a`.

## The model

```ts
type HeapObject = {
  …;
  /** The [[Prototype]] link: a box id, a built-in name, or null. Absent
      means the default for the box's type. */
  proto?: string | null;
  /** A class's prototype box knows whose it is: `Account.prototype`. */
  prototypeOf?: string;
};
// entry: { key; value; enumerable?: false }
// property-read: { …; chain?: string[] } — the boxes visited, receiver first
// property-write: { …; shadows?: string }
```

Every lookup goes through one function, `walk(box, key) → { value, holder,
chain }`. Reads, method calls, `in`, `instanceof`, `super` and conversions
all use it, and it replaces the four helpers that today find methods
through the class (`chainOf`, `methodOf`, `lookup`, `inherits`). `inherits`
and `in` ask the host's own `Array.prototype` today; a table of names in
`primitives.ts` replaces that, so no host object is consulted.

- `super.method()` starts the walk at the parent's prototype, with `this`
  unchanged.
- `instanceof C` walks the left side's chain looking for `C.prototype`.
- `C.prototype` becomes readable; a class stays a value outside the heap.
- `o.toString` is the function found on `Object.prototype`, and
  `o.toString()` gives `"[object Object]"`. Conversions behave as today: a
  class's own `toString` is still called visibly.
- The collector follows `proto`. Built-in prototypes are never collected.
- React mode does not change: DOM nodes and promises link to built-in
  prototypes, which are not drawn, counted or stored in snapshots.

## Phases

1. **Classes on prototypes.** `proto` on every box, the built-in
   `Object.prototype` on the shelf, `walk()` as the only lookup, the one-step
   walk with its path in words and its link-by-link flight, the dashed
   arrow, `in`, `instanceof`, `super`, shadowing on write, collection.
   _Done when_ the suite passes with only the intended test changes (the
   Classes tests now see a prototype box), React tests are unchanged, the
   Classes example shows `Account.prototype` with its arrows, and new corpus
   cases match native JavaScript.
2. **Before classes** (decided after phase 1 has been used). Constructor
   functions with `F.prototype.m = …` and `new F()`, `F.call(this, …)`,
   `Object.create(proto | null)`, `Object.getPrototypeOf`, `for…in` listing
   inherited names. `__proto__` and `Object.setPrototypeOf` are refused by
   name.

## Testing

- `tests/prototypes.test.ts`: the chain of a class and of `extends`, a read
  found on each link and one found nowhere, shadowing, `in`, `instanceof`,
  `super`, `toString`, collection through `proto`.
- A differential check: fixtures run through the interpreter and through
  `node:vm`, comparing what they print.
- A test-only check of the built-in name tables against the host's
  `Object.getOwnPropertyNames`, so the shelf lists what JavaScript has.
- The browser: the dashed arrows, the shelf, the link-by-link flight.

## Risks

- **One lookup, everywhere.** About fifteen places read through the class
  today: DOM checks, error names, conversions, method dispatch. Moving only
  some of them leaves two answers to the same question. `walk()` must be the
  only one before phase 1 is done.
- **Clutter.** N instances draw N dashed arrows into one box. The arrows are
  quiet, default links are not drawn, and the shelf stays collapsed.
- **Budget.** A method call gains one step. Calls to modelled built-in
  methods are exempt.

## Left out

`Object.setPrototypeOf`, `__proto__`, property descriptors and
`Object.defineProperty`, getters and setters (UH-3), `Symbol`-keyed
properties, and changing a built-in prototype (refused by name).
