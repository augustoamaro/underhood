# Underhood React mode: review by an advanced React engineer

Persona: I know React 18/19 internals (render vs commit, update queue and batching, eager bailout, reconciliation by type and key, ref timing, effect order, memo/useMemo/useCallback, synthetic events, controlled inputs). The question I'm answering: would I recommend this to the juniors on my team?

Short version: the render-phase model is good. It teaches per-render closures, hook order, batching and memo better than most written tutorials. The commit-phase model has several specific statements that are false and that a junior can check in DevTools: the order of refs and DOM work, which `<li>` a keyed move touches, what the DOM attributes look like, and "no render" after a same-value set. The classic-mistake programs show the mistake happening but almost never say what it is.

All clip marks were re-checked against the regenerated files. No finding below depends on text hidden by the two-line clamp unless I say so.

---

## 1. Per example

### first: First render
What it teaches: JSX turns into descriptions from the inside out (Title, p, then div), App returns before Title is called, and nothing touches the page until every component has rendered.

- [good] first steps 13–19: the elements are created in JS argument order, and `Render Title` (step 19) comes only after `App() is finished` (step 18). That is React's depth-first order. Keep it.
- [good] first step 30, DOM card: `"You have "`, `"3"`, `" messages."` are three separate text nodes. That is true in React and few people know it. Keep it.
- [wrong] first steps 28–30 and `shots/first-030.png`: the commit builds the page top-down "one node at a time", and the Browser card shows "Hello, Ana" alone before the `<p>` exists. On mount, React builds the host subtree off-page during the render phase (completeWork, bottom-up) and inserts it with a single `appendChild` during commit. The browser cannot paint in the middle of a commit, so a half-filled page never exists. Fix: keep the node-by-node stepping, but label it as slow motion ("the browser shows all of this at once, after the commit") and hold the Browser card until the commit ends.
- [missing] first steps 4–6: the step says an element is "a small description: which tag or component, which props, which children", but no element object ever appears. The props object `#1` is created only at step 6, when App is *called*. In React, the props object is built when the element is created and belongs to the element. Fix: show each element as a heap object `{type, props, key}` at creation time. memo (which compares element props), keys (which are not props) and props identity all depend on it.

### counter: State & a click
What it teaches: setState records a request and leaves `n` alone, React renders once the handler is done, and the next render gets the stored value back by hook order.

- [good] counter step 59 (second click): "The function that runs is the one the last render put there, and it still sees that render's values." This is the most important sentence in the mode, and it is correct.
- [good] counter step 36: "Setting state does not change the variable" appears on the first click.
- [good] counter steps 37–39: `Set #4[currentTarget] to null` after the handler. React nulls `currentTarget` after dispatch, which is why `e.currentTarget` read inside a timeout is null. That level of detail is right.
- [wrong] counter step 41: a new props object `#5 props {step: 2}` is created for a render caused only by Counter's own state (keys does the same: Ana's own-state render creates `#13`). When the parent did not render, React makes no new element and reuses the same props object, so `useEffect(fn, [props])` would *not* fire here. Fix: create a new props object only when the parent produced a new element.
- [wrong] counter steps 26 and 60: the clicked button becomes a new heap object on each click (`#3`, then `#7`), and the DOM card re-labels the same node `ref #3`, then `ref #7`. It is one DOM node. `e.currentTarget` is the same object every time, and it is the same object a ref to it would hold. The same thing happens in checkbox (`#9`, then `#14` for one checkbox). Fix: give each DOM node one heap id for its whole life.
- [confusing] counter step 40: "Render Counter again" points at line 12, `render(<Counter step={2} />)`, which suggests the top-level render call runs again. A state update starts from the component's fiber. effect step 21 has the same problem: "Run effect" points at line 12, not at `useEffect(`. This is related to the known commit-line issue but is not the same steps. Fix: point at the component or hook line.
- [missing] counter step 36: nothing shows *when* the render runs. For a click, React 18+ flushes the sync render in a microtask after dispatch. For a timer, it is a scheduler task. The tool already has an Event loop card. Fix: put "React: render Counter" in that queue at step 36.

### effect: Effects
What it teaches: effects run after the commit, and the previous cleanup runs first, with the previous render's `n`, while the DOM already shows the new value.

- [good] effect steps 58–70: commit, then cleanup (logs 0), then effect (logs 1), while the Browser card already shows "Clicks: 1". This order is correct and corrects a common belief that cleanup runs before the re-render. "cleaning up 0" after "Clicks: 1" teaches per-render closures without extra words.
- [missing] effect steps 52–53: the `useEffect` call during render has no step of its own. The learner only sees `Create an array #8 [1]`. The decision itself (`[1]` vs `[0]` by Object.is, so the effect is queued for after the commit) is invisible. useMemo gets exactly that sentence (renders step 33). Fix: add a React step at the useEffect call: "deps changed (0 → 1): runs after the commit" or "deps same: skipped".
- [missing] effect step 21: "now that the page is up to date" is true, but React's actual rule is more useful. Effects caused by a click may run before the browser paints; other effects run after paint (react.dev/reference/react/useEffect, Caveats). Fix: add one clause.
- [missing] all 12 examples: nothing ever unmounts. The cleanup's second reason ("because the component is leaving the page", step 59) and the ref being set back to null are never shown. Fix: add a toggle that removes a child that has an effect and a ref.

### keys: Lists & keys
What it teaches: with stable keys, each count follows its item. A parent render re-renders every child unless memo stops it.

- [good] keys step 212: "React renders every child of a component that rendered, even when its props are the same. React.memo(Item) would skip this render." Correct, and well placed.
- [wrong] keys step 263 and `shots/keys-rotate-268.png`: "Commit: move `<li>` to position 1", with Caio's `<li>` marked "moved". That is the smallest possible edit, but it is not what React does. In `reconcileChildrenArray`/`placeChild`, the first reused item with the highest old index stays put (Caio, old index 2). Every item whose old index is lower than that is marked for placement. So Ana and Bia are each re-appended (two DOM moves), and Caio's node never moves. Moving the last item to the front is React's worst case. Fix: model the `lastPlacedIndex` rule and say so. This is the one place where the tool could teach a senior something new.
- [confusing] keys step 263: "position 1" counts from 1, while `map`'s `i` and every heap index count from 0. Fix: say "to the front", or use 0-based positions.
- [missing] keys steps 212–246: nothing says *why* each Item keeps its count after the rotation. React finds the existing fiber and its hook list by key. Fix: one sentence at the first Item re-render: "found by key "Caio": same component, same hooks".

### input: A controlled input
What it teaches: typing runs onChange with the input's current value, and setState triggers a render that writes the value back.

- [good] input steps 26–27: the DOM node's `value` becomes "A" *before* the handler runs. That is the real order.
- [wrong] input step 23, DOM card `<input value="" placeholder="your name" onchange>`, and every `<button onclick>` in every example: React attaches no handler to the node. Since React 17 there is one listener per event type, on the root container. React's `onChange` is also the native `input` event, which fires on every keystroke, not the DOM `change` event, which fires on blur (react.dev/reference/react-dom/components/input). Writing `onchange` on the DOM node sets up exactly that confusion. Fix: show handlers as props of the element or component, not as DOM attributes.
- [missing] input step 59: "Commit: set value to "A"". The DOM already holds "A", so React writes nothing to the property here. What makes an input "controlled" is that React writes the *old* value back if the handler doesn't set state, or sets something else. The example's own slogan ("The input shows the state, not the other way round") is never shown happening. Fix: add a variant (for example uppercase, or a rejected character) where the commit restores the DOM value.

### checkbox: Checkbox & disabled
What it teaches: a checkbox sends `checked`, and `disabled` follows state.

- [good] checkbox steps 91–92 (uncheck): the browser flips `checked` before onChange runs. That is the correct order.
- [wrong] checkbox step 38, DOM card `checked="true"` and `disabled="false"`; steps 135–136, "Commit: set checked to "false"" and "set disabled to "true"" (`shots/checkbox-uncheck-141.png`, where the commit chip also reads `"true"`): React never writes `disabled="false"`. For `false` it removes the attribute, and for `true` it writes `disabled=""`. In HTML, `disabled="false"` *disables* the field. `checked` is set as a boolean DOM property, not a string attribute. The quotes teach strings. Fix: show `disabled` as present or absent, and `checked: false` as a property, with no quotes. The same applies to forms step 50/176, where `<select value="pro">` is shown as an attribute: a select has no value attribute, and React selects the matching `<option>`.

### ref: Refs
What it teaches: useRef is a box that lives outside the function, changing it doesn't render, and `ref={}` gives you the DOM node.

- [good] ref steps 9 and 38: "Changing box.current asks for no render" and "ref.current is the node on the page, not a copy… with no render". Both correct.
- [wrong] ref steps 21–24: `field.current` is set to the input at step 22, *before* "Commit: create `<input>`" (step 23) and before the `<button>` exists (step 24). React sets refs only after all DOM changes in the commit, in the layout phase, just before layout effects (react.dev/learn/manipulating-the-dom-with-refs, "When React attaches the refs"). Fix: move the assignment after the last DOM step.
- [missing] ref step 22: the attach is narrated as plain JS ("Set #2[current] to → #4. The box itself changes."), so the learner never learns that *React* does this, or that React sets it back to null on unmount. Fix: make it a React step: "React fills the ref now that the node is on the page."
- [missing] ref program: `clicks.current` is never displayed, so "the page shows it only when something else renders" can't be observed. Fix: render `clicks.current` and add a button that changes state.

### reducer: useReducer
What it teaches: dispatch only queues an action, and the reducer runs during the next render with the state so far.

- [good] reducer step 51 and steps 62–77: the reducer is called inside the render, at the `useReducer` line, not at dispatch. This is accurate for React 18/19 (useReducer has no eager path), and many seniors believe the opposite.
- [good] reducer step 12: "gives back a dispatch that stays the same function on every render". True.
- [missing] reducer steps 60–61: the initial `[{ id: 1, text: "milk" }]` is rebuilt on every render and thrown away. It is visible as heap `#10`/`#11`, but the tool doesn't say so. keys step 168 shows the same thing. Fix: one clause: "this argument is built again and ignored; pass an init function to skip it."

### forms: Forms
What it teaches: select and textarea are controlled like input, and onSubmit with preventDefault keeps the page.

- [missing] forms steps 183–185: preventDefault appears only as `Set #21[defaultPrevented] to true`. Nothing says what would happen without it (the form submits and the page reloads, losing all state). Fix: one step: "default action cancelled: no navigation".
- [confusing] forms step 56: unlike input, the typing interaction has no "You typed…" step. It opens straight into the creation of `HTMLInputElement`. Minor.

### renders: Why it rendered
What it teaches: children render with their parent, memo compares props with Object.is, useCallback returns the kept function, and useMemo recomputes when a dependency changes.

- [good] renders step 138 and the Components card (`shots/renders-count-141.png`): `<Plain> ×2 parent`, `<Kept> ×1 skipped`. The Execution context shows `pick` as "kept alive" in App's **scope 1**. That scope view is the best picture I have seen of what a `useCallback(…, [])` closes over.
- [missing] renders step 103 and `shots/renders-count-141.png`: the tool *draws* the stale-closure risk of `useCallback(…, [])` (`pick` belongs to render 1, where `count` is 0) but never says it. Fix: one line: "pick still belongs to render 1; anything it reads comes from there. That is why deps matter."
- [missing] renders step 103: the new arrow `(name) => setPicked(name)` is created on every render and thrown away, but the tool never creates it. Functions have no heap ids at all: both children show `onPick ƒ anonymous(name)`. So the identity check that memo depends on can't be seen, and neither can the fact that useCallback doesn't save creating the function. Fix: give functions ids (`ƒ#12`) in the heap and in the Components card.
- [confusing] renders steps 107–113: the useMemo callback runs (steps 107–112) before the step that says "a dependency changed, so it works it out again" (step 113). React compares first and then calls. Fix: announce the decision before the call.
- [missing] renders program: there is no contrast case (an inline arrow passed to Kept) showing memo defeated by a new function. The model could show it for the cost of one more button.

### mapstate: Map in state
What it teaches: mutating a Map in place and then setting it is a no-op under Object.is, while copying it works.

- [good] mapstate step 49: the bailout is decided inside `setVotes`, before any render. That is correct here: it is the first update after mount, so React takes the eager path.
- [missing] mapstate steps 64 and 100: the copy reads `tea = 1`, left over from the earlier in-place mutation, and the page jumps from 0 to 2. That is the real danger of mutation (it leaks into the next real render), and it goes unexplained. Fix: say it at step 100.
- [confusing] mapstate step 49: the suggested fix, `[...items, next]`, is array syntax for a Map example, and it sits after the clip. Fix: show `new Map(votes)`.

### list: Props & lists
What it teaches: `map` produces one element per item, and each Item gets its own props.

- [good] list steps 47–65: the props objects contain only `{name, price}`, with no `key`. Correct.
- [missing] list steps 25 and 46: nobody says that `key` is stripped from props. "Why is props.key undefined?" is a classic junior question. Fix: one clause at the element step.

### m1-double-set
What it teaches: both `setN(n + 1)` calls ask for 1, there is one render, and updaters chain.

- [good] m1 step 48: "2 calls to setN asked for it", then a single render. That is batching, shown correctly.
- [good] m1 steps 91–102: the updaters run during render at the `useState` line (prev 1 → 2, then 2 → 3), and the code pointer jumps into each updater. Correct and easy to see.
- [missing] m1 step 44: this is the mistake moment, and the second "Ask React for a new render of Counter, with 1" is narrated exactly like the first. Nothing says "n is still 0 in this handler, so you asked for 1 twice." Step 54 ("it is 1") doesn't say "1, then 1 again", because there is no update queue to look at. Fix: show each hook's pending queue in the Components card (`[1, 1]` versus `[ƒ, ƒ]`), and name the mistake at step 44.
- [confusing] m1 step 78: "a new render of Counter, with ƒ anonymous(prev)". Fix: say "with an updater: React will call it with the latest state." The words "batching" and "updater function" never appear anywhere in the tool, and juniors need them to read react.dev/learn/queueing-a-series-of-state-updates.

### m2-effect-no-deps
What it teaches: the label "every render" in the Components card, and nothing else that is specific to the mistake.

- [good] m2 step 27, Components card: `useEffect #3 every render` is exactly the right label.
- [wrong] m2 step 30 (the same text is reused at steps 75 and 120): "runs the effects whose dependencies changed (all of them, the first time)". This effect *has no* dependency array, so the stated reason does not apply to it. Fix: give no-deps effects their own text: "No dependency array: runs after every commit."
- [missing] m2 step 120: the teachable moment goes by in silence. Clicking **other** re-runs an effect that only reads `n`. Fix: say that at the moment it happens.

### m2b-effect-loop (known not to step)
This is not re-reported; I only note how much it costs. It is the only program that would show React's loop guard, so its absence hurts my persona a lot. When it works, it should show what React actually does for a `useEffect` loop: a dev-only console error, "Maximum update depth exceeded. This can happen when a component calls setState inside useEffect…", while the loop keeps going. React does not throw here. The thrown error "Too many re-renders" is for setState called *during* render. Mixing up these two messages is the kind of thing that would make me close the tab.

### m3-mutate
What it teaches: pushing into state and setting the same array means no render.

- [good] m3 step 40: a correct eager bailout, explained in plain words, and the key idea is in the visible part.
- [missing] m3 steps 40–59: the heap array `#2` now holds `["milk","bread","bread"]` while the page says "1 items: milk". Any unrelated render would suddenly show 3 items. Fix: point at the heap, or add a second piece of state so the learner can see the leak.

### m4-index-key
What it teaches: with index keys, the count stays at a position and the names move under it.

- [good] m4 steps 263–265 compared with keys step 263: the DOM card shows three text rewrites here versus a move there. The contrast is visible, which is good.
- [missing] m4 steps 212 and 217: this is the bug moment. "useState #1: this render, it is 1" is shown for the Item now named Caio, and nothing says "key 0 is the same Item it was before (Ana's), so Ana's count now sits next to Caio." Fix: name it there.
- [confusing] m4 step 213, Components card reason `props`: React re-rendered Item because App rendered. Without memo, React never looks at props to decide anything. Labelling the cause "props" feeds the myth that components re-render "when their props change". Fix: show the reason as `parent (name changed)`.

### m5-stale-timer
What it teaches: two timers created in the same render both compute `0 + 1`.

- [good] `shots/m5-stale-timer-click-069.png`: the Execution context shows the timer reading `App() scope 1`, `n = 0`, "Finished, still remembered", next to a Browser card that says 1. That is a stale closure made visible.
- [wrong] m5 step 66: "App already has this same value: no new render… Nothing changed, so nothing renders." After the first timer's render, React cannot take the eager path, because the fiber pair still carries the previous update's lane. So it schedules a render, *calls App*, sees the same state, and bails out before commit. A `console.log` in App's body would print. React's docs: "in some cases React may still need to call your component before skipping the children" (react.dev/reference/react/useState, `set` function caveats). The tool's eager bailout is right for m3 and mapstate (first update after mount) and wrong here. Fix: distinguish the two bailouts, "skipped at setState" versus "rendered, nothing to commit".
- [missing] m5 steps 63–66: the term "stale closure" and the fix, `setN(n => n + 1)`, never appear. Fix: name both at step 63, where `n` is read as 0.

---

## 2. Across the whole mode

**Order as a learning path.** `list` (props and map, no state) is the simplest program but comes last, while `keys` (4th) already depends on lists, props and child state. keys step 212 says "React.memo(Item) would skip this render" six examples before `renders` teaches memo. `mapstate` teaches Object.is on the same reference, which `renders` needs for memo, but comes after it. Suggested path: first → list → counter → input → checkbox → forms → effect → ref → keys → mapstate → reducer → renders. Each m-program should sit right after the example it breaks: m1 after counter, m3 after mapstate, m4 after keys, m5 after effect.

**Vocabulary.** The core words are introduced before or as they are used: element (first step 4), render (step 5), commit (step 28, defined in the same sentence), dependencies (effect step 21), Object.is (renders step 33). Five words a junior will meet in the docs and in code review never appear: **batching**, **updater function**, **stale closure**, **bail out**, **reconciliation**. The tool shows every one of these things happening, so attaching the name costs one word each time. The help text calls the card "Memory", while the screen calls it "Execution context" (`shots/m5-stale-timer-click-069.png`).

**Pacing.** Between 62% and 77% of steps are plain JS (stats.txt). On load, the first React idea arrives within 3–5 steps, which is fine. After a click, 9–14 steps of event-object plumbing come before the setState step (counter 26–35, keys-rotate 146–159). For my persona and for seniors, that is enough to close the tab in two minutes. "Next line" helps, but a "React steps only" mode would make the same recordings usable for code-review discussions.

**Help text.** Accurate and compact. Three issues:
- "says why the last one happened: mount, its own state, new props, only its parent…" presents "new props" as a cause of rendering. It is a description, not a cause.
- "Setting state … asks for another render" needs "unless it's the same value (Object.is)".
- It never says that the Browser card fills in slow motion, or that `render(<App />)` stands for `createRoot(el).render(<App />)`. The help also lists `useState(() => value)` as supported, but no example uses it, even though reducer steps 60–61 and keys step 168 build and discard the initial argument.

**What a senior learns here.** Some real things: the reducer runs during render, not at dispatch; the same-value bailout can happen inside `setState` before any render; adjacent JSX text becomes separate text nodes; `currentTarget` is nulled after dispatch; cleanup runs after the DOM update with the old render's values; the dashed scopes show what a callback really closes over. A senior will also spot the ref order, the keyed move, `disabled="false"` and "no render" within the first session.

---

## 3. Top 7 (ranked by harm to learning)

1. **The commit order is wrong.** A ref is assigned before its node is committed, nodes are created top-down during commit, and the Browser card paints half a page. React's real sequence is: render builds the nodes off-page; commit inserts them; refs and layout effects run; the browser paints; then passive effects. The tool collapses this into something false. Locations: ref steps 21–24; first steps 28–30 with `shots/first-030.png`; checkbox-uncheck step 136 (`shots/checkbox-uncheck-141.png` shows a half-updated page).
2. **The classic-mistake programs show the mistake but never name it.** m1 step 44 (second `setN(1)` narrated like the first; no queue), m2 step 120 (no-deps effect re-runs for `other`; the text claims "dependencies changed"), m4 steps 212–217 (the state follows the index without a word), m5 step 63 (no "stale closure", no updater fix), mapstate step 100 (the mutation leaks into the copy, 0 → 2).
3. **The keyed move is wrong.** The tool moves Caio to the front. React keeps Caio and re-appends Ana and Bia (`lastPlacedIndex`). This teaches a false reconciliation algorithm and misses the one lesson that would teach seniors something. Locations: keys step 263, `shots/keys-rotate-268.png`.
4. **The DOM card shows React props as native DOM attributes and handlers.** It shows `disabled="false"` (which in real HTML disables the field), `checked="false"` as a string, a value attribute on `<select>`, and `onchange`/`onclick` on nodes (React delegates to the root, and its onChange is the `input` event). Locations: checkbox step 38 and steps 135–136; input step 23; forms steps 50 and 176; every `<button onclick>`.
5. **"No new render" is stated as absolute.** In m5, React actually calls App again and bails out before commit. The tool doesn't distinguish the eager bailout from the render-phase bailout (react.dev useState caveats). Locations: m5 step 66; correct by luck in m3 step 40 and mapstate step 49.
6. **Object identity churns where React keeps it stable.** A new props object appears on own-state renders (counter step 41, keys step 128). The same DOM node gets a new heap object per event (counter `#3`, then `#7`; checkbox `#9`, then `#14`). Functions have no identity at all (renders `shots/renders-count-141.png`). Identity is exactly what memo and dependency arrays run on.
7. **Effect scheduling and teardown are invisible.** The `useEffect` call during render has no step and no deps comparison (effect steps 52–53, while useMemo gets one at renders step 33). Nothing unmounts in any example, so unmount cleanup and the ref reset to null never appear (effect step 59 promises it; the ref program never shows it).

---

## 4. Recommend or close the tab

**What would make me recommend it.** Fix the commit sequence (DOM work, then refs, then paint, then effects, with the slow motion labelled as such) and model React's keyed move rule. Show DOM attributes the way ReactDOM actually writes them. Give each mistake program one sentence that names the mistake at the moment it happens, and show each hook's pending-update queue in the Components card. With those changes, the per-render scopes, hook list and "why it rendered" card would make this a better first model than anything I currently send juniors.

**What would make me close the tab.** It states specifics that a junior can disprove in DevTools in five minutes: a ref set before its node is committed, the wrong `<li>` moving, `disabled="false"`, "no render" while a `console.log` in the body prints. Juniors will trust the tool over the docs, and I would spend the time un-teaching them. The 70%+ plain-JS steps per React idea would also lose any senior before they reached the good parts.
