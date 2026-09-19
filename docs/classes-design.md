# Classes (H5)

The design this step is built from. Decided on 2026-09-19, after H1–H4 were in
use, as the roadmap said it would be.

## Why now

Everything a class needs is already here: boxes in the heap, `this` bound by
how a function is called, functions as values, and a call stack. What is
missing is the idea a class adds: **many boxes shaped the same way, and one
place where their behaviour lives**.

```js
class Contador {
  constructor(passo) {
    this.total = 0;
    this.passo = passo;
  }
  somar() {
    this.total += this.passo;
    return this.total;
  }
}
const a = new Contador(2);
const b = new Contador(5);
a.somar();
```

Two boxes with the same entries, one `somar`. If `somar` were copied into every
box, the Heap card would say so, and it would be a lie.

## What the learner sees

- A class is a value, like a function: the variable `Contador` holds a chip
  that reads `class Contador`. It is not a box in the heap, just as a function
  is not one today.
- `new Contador(2)` creates a box in the heap labelled with its class:
  `#1 Contador`, holding only what the constructor stored. The methods are not
  in it. The step says "Create a Contador in the heap: #1".
- The constructor is an ordinary call: a frame named `new Contador(2)` on the
  stack, with `this` in its memory pointing at the new box.
- `a.somar()` is an ordinary call too, with `this` bound to `a`, as any method
  is today. The learner watches the same box change.
- `class Poupanca extends Conta` chains the two: a method not found on the
  class is looked for on the one it extends, and `super(...)` in a constructor
  runs the parent's constructor **on the same box**, which is the part that
  surprises people.
- `a instanceof Contador` answers by walking that same chain.

## The model

```ts
type ClassValue = { kind: "class"; id: string; name: string; params: string[] };
type HeapObject = { …; className?: string }; // the box knows what it is
```

- A class is plain data in a value, like `FunctionValue`. Its body lives in a
  class table beside the function table: the constructor and the methods as
  ordinary `FunctionValue`s, the fields, the scope it was born in (so a class
  in a function closes over it), and the class it extends.
- An instance is an ordinary object box with `className`. Its own entries are
  what the constructor wrote, and nothing else.
- Reading `a.somar` finds nothing in the box and then asks the class chain.
  That is the one lookup rule this step adds, and it is why `Object.keys(a)`
  and `JSON.stringify(a)` still answer with data only.
- No prototype objects, no `prototype` property, no `Object.create`: the chain
  is modelled directly, because a `[[Prototype]]` box on the canvas would
  explain a mechanism the learner has not asked about yet.

## Order of a construction

JavaScript's order, kept because it is the one that explains `super`:

1. `new C(args)` creates the box.
2. If `C` has a parent, the constructor must call `super(...)` before using
   `this`, and that call runs the parent's constructor on the same box.
3. The class's own fields (`total = 0` in the body) are stored right after
   `super(...)` returns, or at the start of the constructor when there is no
   parent.
4. The constructor's own statements run.
5. The call gives back the box.

A class with no constructor and a parent behaves as
`constructor(...args) { super(...args) }`, as in JavaScript.

## Errors that are objects

`throw new Error("saldo insuficiente")` and `e.message` come with `new`:
`Error`, `TypeError` and `RangeError` are built-in classes whose instances are
boxes with a `message`. `TypeError` and `RangeError` extend `Error`, so
`e instanceof Error` answers true for all of them.

The interpreter's own runtime errors still reach a `catch` as their message, a
string, not as an `Error` box. Modelling them as boxes would mean every
message in the interpreter becomes an object; it is recorded here as a
deliberate difference, and `catch (e) { console.log(e) }` shows text.

## Language, in one step

`class` declarations, `constructor`, `new`, methods, fields, `extends`,
`super(...)` and `super.method()`, `instanceof`, and the built-in error
classes. Left out, each with its own message: `static`, getters and setters,
private names (`#count`), computed method names, and class expressions.

## What changes in existing features

- **Value type**: `Value` gains `ClassValue`; every consumer already goes
  through `formatValue` / `valueType`, as it did when functions became values.
- **Heap card**: a box shows its class name in place of "object".
- **What changed in this step**: `#1 Contador created`, then the writes.
- **"Why this value?"**: a method found on a class is named as such; the
  writes inside it are followed as any other write.
- **`in` and `Object.keys`**: `in` answers for methods of the chain too, as
  JavaScript does; `Object.keys` lists own entries only.

## Limits

The existing budgets cover it: a class is not a box, so it costs no heap
object, and every call is an ordinary frame on the 40-frame stack.
