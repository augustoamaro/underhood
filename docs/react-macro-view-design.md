# The macro view (UH-31)

Approved on 2026-12-11. React mode only. Board H in the layouts artifact
("Underhood React layouts") is the reference for look and motion.

## The problem this solves

React mode shows nine cards with the same weight: code, steps, components,
browser, DOM, memory, heap, event loop, console. Everything React does is
there, but spread out, and the learner has to know where to look. Two
things never show at all:

- **The order of the work.** A click becomes a setter call, the setter
  queues an update, the updates of one event become one render, the render
  is compared with the last one, the difference is committed, and only then
  do effects run. Today each of those is a step among others; nothing says
  which part of that sequence the learner is in.
- **The whole app at once.** The Components card is a list. It shows why
  each component last rendered, but not that one click rendered 9 of 24
  components, that 5 of them came out exactly as before, or that 16 were
  never called because `memo` stopped them.

The macro view puts the sequence on a rail and the app on a map, so the
learner watches React work, at the size of a real app, and the names
(batching, reconciliation, commit) arrive at the moment they happen. The
goal is that the theory, read later, feels obvious.

## What the learner sees

### Three cards in front, the rest in a strip

The stage has a fixed layout, with no pan and no zoom:

| Where              | What                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| Top                | The phase rail, and under it the caption                                                       |
| Left               | **What React does**: the component map, and under it the code of the component in focus        |
| Right              | **What the user sees**: the page (today's Browser card), subtitled `Changes only at Commit.`   |
| Bottom             | History and **What you just saw**                                                              |
| Strip, at the side | Steps, Console, DOM, Memory, Heap, Event loop, Expression lab, Call stack, Input: one tab each |

A strip card opens over the stage when the learner clicks its tab, and
comes forward by itself when the current step cites it: the Console when an
effect logs, the Event loop when an effect sets a timer, the Heap when a
step names a box. It goes back to the strip when the step moves on, unless
the learner opened it; the close button or Escape puts that one back. A card
the program does not have (no heap, no timers, no `prompt`) has no tab. The
opened card covers the page, never the rail, the caption or the code. On a
desktop the caption is the step card that sat at the bottom; the bottom keeps
only the timeline. JS·TS mode keeps the canvas as it is, with the Trace
table.

### The phase rail

Six stops, left to right, each with a counter under its name:

| Stop    | Counter, after an Add click | Tone       |
| ------- | --------------------------- | ---------- |
| Trigger | `Add on Mug`                | neutral    |
| Queue   | `2 updates → 1 render`      | neutral    |
| Render  | `9 of 24 called`            | `--blue`   |
| Compare | `2 differences`             | `--blue`   |
| Commit  | `2 changes`                 | `--green`  |
| Effects | `1 effect ran`              | `--violet` |

The current stop fills with its tone; the line between stops fills up to
it. Stops already passed keep their counter; the ones ahead are dim. A step
that is not part of a commit (the first mount, a JavaScript step inside a
handler) keeps the rail where it was.

### The caption

The current step's text moves under the rail, where the eye already is.
When the step is the moment a React idea happens, the idea's name sits next
to the text, in the tone of its phase: `Batching`, `Reconciliation`,
`Commit`. The text is the same `describeEvent` text as today, in the same
voice; the caption only adds the name.

### The component map

One box per component instance, nested as the tree is: a child sits inside
its parent, siblings side by side. Each box shows the component's name, how
many times it has rendered, and one short reason:

| Status      | Look                     | Reason text                            |
| ----------- | ------------------------ | -------------------------------------- |
| Own state   | solid `--blue`, glowing  | `cart [] → [Mug] · toast "Mug added…"` |
| New props   | `--blue-soft`            | `cartCount 1 → 2`                      |
| Nothing new | `--amber-soft`           | `nothing new`                          |
| Skipped     | dashed outline           | `skipped · 12 inside not called`       |
| Not called  | the card's ground, quiet | nothing, or `same value`               |
| Waiting     | neutral, pulsing         | `2 updates waiting`                    |

During Render, boxes light up one at a time, in the order React calls them,
which is the trace's order: top down, parent before child. A small number
on each box keeps that order once the commit is over, and the box React is
at in the step has an outline. A component React has not got to again keeps
its place in the drawing, quiet, until it renders. The legend in the card's
heading has the four words of the table that matter: `something new`,
`nothing new`, `skipped by memo`, `not called`. The map takes what it needs
of the left column, up to two thirds; the code has the rest.

### Fitting a large app

The map has to hold an app of 40 components without scrolling:

- **Lists.** Three or more siblings rendered by the same component
  (`ProductCard 6`) share one row of equal cells, each with its key (its
  first plain prop) and its count; past eight, the cells keep only the
  count, and not what is inside them.
- **Folding.** A subtree where nothing has happened in the current commit,
  and that has more than four components, folds into one box: `Categories ·
5 inside`. It opens when something in it renders, or when clicked.
- **Size.** A box is never narrower than its name; the room left goes to
  the larger branches, and a row that cannot hold its boxes breaks in two.
  The interpreter takes up to 50 components and 150 page nodes.

### The code, with its slots

Under the map, the whole program. Under every line that calls a hook sits
a slot note, always there in React mode (not while the code is edited), so
the code never moves from one step to the next. The note has the slot's
number, what it holds, and what happened to it in this step:

| Slot note                                 | When                                            |
| ----------------------------------------- | ----------------------------------------------- |
| `new slot`, `made, kept`, `worked out`    | the component's first render made it            |
| `queued: count + 1`                       | a setter asked, as the code wrote it            |
| `0 → 1 · slot updated, value read`        | the render reached a `useState` with an update  |
| `value read, the same`                    | the render read it, and nothing had changed     |
| `deps same → same function`               | `useCallback` kept its function                 |
| `deps changed → recomputed`               | `useMemo` ran again                             |
| `deps changed → runs after commit`        | `useEffect` was scheduled, once the render ends |
| `deps same → won't run`                   | `useEffect` found the same dependencies         |
| `running now`, `cleaning up the last run` | the effect's body or its cleanup, after commit  |
| `ran · 3×`                                | the effect has run, counted since the start     |

The colours follow the map: blue when something is new, amber when the
same was read again, violet for an effect's run, dashed while queued. The
note of the slot the step is about has an outline.

A component on the page more than once shares its hook lines: the notes
show the one the step is about, else the one open on the map, else the
last one React went through, and name it by its key (`Mug`).

Left for later: the `no slot: new function every render` note for a plain
arrow function, and a header naming the component and its hook count.

### The page, x-rayed

The page stays the real Browser card, clickable. It is joined to the map:

- Hovering a box in the map outlines on the page the outermost nodes that
  component made (or, when it made none itself, the ones its components
  made); hovering the page outlines the box of the component that made it.
- From Compare, the places the commit will change get a dashed dark green
  outline (it reads on the light page) with what changes: `"0" → "1"`,
  `new <li>`, `leaves`, `moves`. The label sits beside the box, or inside
  its right end when there is no room. A node not made yet is marked on
  the place it goes into.
- As the commit makes each change, its outline turns solid; the moving
  value of UH-55 carries the value there. The page's address field says
  `not changed yet` at Compare and `page updated` once all have landed.
- Once the page waits for the learner, the marks leave: it is just the
  page again. The first render marks nothing; there was nothing before.

### Outside React

When an effect runs, its body's work travels out of React: a `console.log`
to the Console card, a `setTimeout` (and the timer when it fires) to the
Event loop card, each brought forward from the strip for that step. The
effect's slot note counts the runs.

### The lens

Clicking a box opens its lens, anchored to the box:

- A title that is the learner's question: `Why did Header render?`,
  `Why was Categories skipped?`, `Why didn't Footer render?`.
- A pill with the answer in two words: `Own state`, `New props`,
  `Nothing new`, `Skipped by memo`, `Not called`.
- One sentence: `Its parent, App, passed a new onAdd: ƒ #1 became ƒ #2. A
new function is a new prop, even when it does the same thing.`
- Its props and state, before → after, the changed ones marked.

Before React reaches the box in the current commit, the lens says so:
`React hasn't got here yet.`

### History

History and **What you just saw** share one line under the stage, about 30
pixels tall, so a 40-component map still fits at 1280×800.

One bar per commit, as tall as the number of components React called: the
`--blue` part had something new, the `--amber` part did not. Every bar uses
one scale for the whole trace, so a bar keeps its height as more come. The
commit React is rendering now grows with each component it calls; its bar
has a background tone. The summary line reads
`3 commits. React called 27 components, 11 with nothing new.` and counts
only the commits the trace has reached. Clicking a bar goes to the start of
that commit's Render. Editing the code starts a new trace, and a new
history.

### What you just saw

A dot for each React idea the program shows, in the order a click meets
them; the idea's name and definition are in its title. Each dot is dim until
the trace reaches the first step where the idea happens; then it lights, and
the latest one, in `--violet`, shows its name and one-line definition beside
the dots, with a count such as `9 of 11`. Before any idea:
`Each idea lights up the moment you watch it happen.` Going back with
Previous dims the ones not yet reached. An idea the program never shows has
no dot.

The ideas: triggering a render, batching, rendering, props, hooks are
slots, `useState`, `useReducer`, `useRef`, `useMemo`, `useCallback`, the
re-render cascade, local state, `memo`, bail-out, reconciliation, keys,
commit, `useEffect`, cleanup.

### Motion

Motion stays: the rail fills, boxes light in render order, values travel on
the UH-55 packet, the committed places flash once. With reduced motion,
nothing travels and nothing pulses: states change in place, as the moving
value already does. No edge bars: a box in focus gets a background tone.

### Phones

The rail shrinks to six dots with only the current stop's name and counter.
The map, the page and the code stack in that order, the strip becomes a row
under them, and an opened card rises from the bottom. The step card stays in
the bottom toggle.
History and the ideas fold under one toggle, as the step details do today.

### The shop

The last React example, **A small shop**, is sized for the view: 25
components. The header holds the logo, three nav links, the cart badge and
a toast; then come four categories and five product cards, each with its
price. `memo` wraps the product card, `useCallback` keeps `add` the same,
and the toast's effect logs to the console, outside React. One Add click
sets the cart and the toast: one batch of two updates, then App's children
render again with nothing new, `memo` skips the five cards (their prices
are not called), and the toast's effect runs after the commit. The toast
sits in the header, beside the cart: beside the product list it pushed the
map past the bottom of its card at 1280×800. After the click the whole map
still fits.

## The model

### A phase for every step

`tracePhases(steps)` (`src/trace/phases.ts`) gives every step of a React
trace its stop on the rail. React's own steps set it:

| Phase   | Events                                                                 |
| ------- | ---------------------------------------------------------------------- |
| Trigger | `interaction`, `dequeued` (a timer or promise callback), `state-queue` |
| Queue   | `batch` (new)                                                          |
| Render  | `render`, `render-skip`, `render-bailout`, `hook-state`                |
| Compare | `compare` (new)                                                        |
| Commit  | `dom-create`, `dom-text`, `dom-attribute`, `dom-move`, `dom-remove`    |
| Effects | `effect-cleanup`, `effect-run`                                         |

Any other step is in the stop it happens in: a handler's JavaScript in
Trigger, a component's in Render, an effect's in Effects. A `state-queue`
from inside an effect stays in Effects; the `batch` after it starts the next
round. Before the first render, and while the page waits, there is no stop.
The first mount has Render, Compare, Commit and Effects, with no Trigger and
no Queue.

### Two new events

- **`batch`**: emitted by `flushRenders` when a round starts, before any
  update is worked out. It carries the round, how many setter and dispatch
  calls asked, and the components that asked: `{ type: "batch"; round:
number; updates: number; components: { id: string; name: string }[] }`.
  It is the step where the rail sits on Queue.
- **`compare`**: emitted once per commit, before its first change. What
  differs is filled in from what the commit then touches, so the two can
  never disagree: `{ type: "compare"; round: number; first?: true; nodes:
string[]; removed: string[] }`. `nodes` are the outermost nodes that
  differ (a new node's children are part of it), `removed` the tags that
  leave. With no difference, it is the last step before the effects.

### One commit per batch

Before UH-56, `flushRenders` rendered a dirty component, patched the page and
ran the effects, then moved to the next dirty component of the same round.
When two components that are not parent and child set state in one
handler, React renders both, commits once, and then runs the effects. The
loop now renders every component that asked, parent first, then commits by
walking the whole tree from the root: a part that did not render matches
the page already and is left alone. The interaction parity test checks it
against the real React with two siblings that set state from one click.

Effects of a component that leaves the page are cleaned up after the
commit, with the other effects, as React does, instead of in the middle of
it.

### Empty places keep their place

`{toast && <Toast />}` while `toast` is null renders nothing, but React
keeps its place among the siblings: a child without a key is paired with
what stood in the same place last render, empty places counted. The
interpreter used to drop the empty value before pairing, so when the toast
appeared every unkeyed sibling after it moved down one place, lost its
pairing and mounted again, state and all. An element record now keeps
`holes`, the empty places before each child, and an unkeyed child keeps its
`place` for the next render to pair by. An empty item inside an array
counts for nothing here: the array is a list of its own, paired by keys.
The interaction parity test checks it against the real React with a
counter after a note that comes and goes.

### A component's status in a commit

The map's status comes from what the trace already has: the `render`
event's `cause` (`state`, `parent` with or without `changed`), `render-skip`
for `memo`, and no event at all for "not called". `TreeNode.round` marks the
commit that last rendered a node, and `render-skip` sets it too, so the map
can tell skipped from not called. "Waiting" is a node in the current
`batch`'s `components` that has not rendered yet.

### Who made each DOM node

`DomNode` has `owner`: the id of the component instance whose output made
it. It is what joins the map to the page in both directions.

### Where each hook is

`TreeNode.hooks` items have `line`, the line of the hook call, so the code
can place a slot note under it without searching the source, and `name`,
the variable the hook's value goes into (`const [count, setCount]` names it
`count`), so the lens can say `count 0 → 1`.

### Whose hook it is

The hook events (`hook-state`, `state-queue`, `effect-run`,
`effect-cleanup`) carry `instanceId`, the component whose hook it is;
`state-queue` carries `code`, what the setter was given as the program
wrote it; and an effect in `TreeNode.hooks` has `due` when its last render
asked it to run after the commit.

### One list of ideas

The ideas in **What you just saw** and the React words in the help dialog
come from one list (`src/trace/reactIdeas.ts`), each with its name, its
definition and a test over a step: `batching` is a `batch` with more than
one update; `cascade` is a `render` whose cause is `parent` with no change;
`local state` is a render caused by the component's own state, not its
parent's, in a component that is not a root; `keys` is a `dom-move`;
`commit` is the first DOM change. The first step where each test holds is
worked out once per trace. The help adds the words about the tool itself
(Your turn, React steps, Replay) and Dependencies after the list.

## Testing

- Interpreter: `batch` and `compare` on every example, with their counts;
  one commit per batch, with parity against the real React; `owner` on every
  DOM node; `line` on every hook.
- `tracePhases`: every React step of every example has a phase, and the
  phases of one commit come in rail order.
- The map: a render test of each status on the "Why it rendered" example,
  and a 40-component program that fits at 1280×800 without scrolling.
- The stage: at 1280 and 1440 wide, the rail, map, code and page are visible
  together; each strip tab opens its card; a step that logs brings the
  Console forward.
- Ideas: each lights at its first step and dims going back; the history has
  a bar per `compare`, as tall as the components rendered before it, and a
  click on a bar goes to its first `render`.

## Phases

Each phase is one card.

| Phase | Scope                                                                                                       | Done when                                                                                                                 |
| ----- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| M1    | The model: `batch`, `compare`, one commit per batch, `owner`, hook `line`, `tracePhases`                    | Every React step of every example has a phase; two siblings setting state in one click commit once, as in React           |
| M2    | The stage: rail, caption, map and code on the left, page on the right, the strip                            | The three front cards fit at 1280 without pan or zoom; strip cards open and come forward when cited; JS·TS mode unchanged |
| M3    | The map: statuses, counts, render order, lists, folding, the lens                                           | The "Why it rendered" example shows amber for nothing new and dashed for `memo`; 40 components fit                        |
| M4    | Slots in the code, the page x-rayed, effects going outside React                                            | Each slot status shows on the matching example; hovering joins map and page; Compare and Commit mark the page             |
| M5    | History and **What you just saw**, one list with the help                                                   | Bars match the trace's renders per commit; each idea lights at its first step                                             |
| M6    | An example sized for the view: a small shop with 20 or more components, `memo`, `useCallback` and an effect | One Add click shows batching, the cascade, a `memo` skip and an effect, in that order                                     |

## Left out

- The board's switches (`Add memo to static parts`, `useCallback on
addToCart`): in the app the learner edits the code instead, and the
  history starts over.
- `localStorage`: the interpreter has no storage. Effects reach the outside
  through the console and timers.
- Laying the map out like the page's geometry, as the board does for its
  one shop: the map follows the tree, and the hover outline joins it to the
  page.
- Context as a status (it comes with `useContext`), `StrictMode`'s double
  render, timings.
