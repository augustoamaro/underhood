# Beginner review: Underhood React mode

Persona: finished an intro JS course (variables, functions, arrows, arrays/objects, map/filter, a little DOM). Never wrote React. Went through the picker in order, then the six mistake programs. All "hidden on screen" claims use the regenerated `‖` marks; where I say the hidden part mattered, I checked the screenshot.

How much the already-known issues hurt me (not re-reported): the props sentence about "methods that live with the class" (first step 6 of 31) hurts the most, because it is the only sentence that ever tries to tell me what props are. The commit steps pointing at `render(<App />)` made me think the last line of the program runs again on every click. "effect #2" made me look for a second effect. `setState(valor)` is a small speed bump. m2b refusing to step means I never see the classic infinite loop, which is the mistake I'd most want to see.

---

## 1. Per example

### first (First render)
What I learned: JSX gives you a description (an "element"), React calls my component functions to get those descriptions, and only after every component has run does it build the page ("commit").

- [good] first step 4 of 31 / step 5 of 31: "JSX is not HTML… its value is a small description" and "A component is a function. React calls it with its props" are the clearest first two React sentences I could ask for. Keep.
- [good] first step 28 of 31 (first-029.png, first-030.png): the commit is defined at the moment it happens, and the arrow from code to the Browser card with "commit "Hello, Ana" → Browser" makes "render first, page later" something I can see. Keep.
- [missing] first step 4 of 31 (first-005.png): the element is never shown as a value. The heap holds only `#1 props`, the Expression lab shows a generic "Create element JSX → Element" placeholder, and the Code card has panned off screen. So "a small description: which tag, which props, which children" is a promise I never see. Fix: show the element as a small object `{type: "div", props: {…}, children: […]}` somewhere when it is created.
- [missing] first step 19 of 31: "Render Title" happens after App has already returned (step 18), which is the key surprise of this example, App did not call Title; React did. The step uses the generic "call it like any function" text. Fix: one sentence: "App only described <Title>; React calls Title now, after App is done."
- [confusing] first steps 13–16 of 31: `<Title>` and `<p>` become elements before `<div>`, so the pointer jumps from line 10 back up to line 8 with no explanation. Fix: say "children are built first, then the <div> that holds them".
- [missing] first steps 5–20 of 31: "props" is used ("React calls it with its props", Components card "with its props") but never defined as "the attributes you wrote on `<Title text=…>`, gathered into one object". This is beyond the known wrong sentence: there is no right one anywhere. Fix: say it at step 20 when `#2 props {text: "Hello, Ana"}` is created.

### counter (State & a click)
What I learned: `useState` gives me a value React keeps between calls, and calling `setN` doesn't change `n` now; it asks React to run my function again, where `n` comes back with the new value.

- [good] counter step 36 of 59: "Setting state does not change the variable: this render's value stays what it is" is the most important sentence in the whole mode, and it's said at exactly the right moment, with `n = 0` still visible in the remembered scope (counter-click1-038.png). Keep.
- [good] counter step 45 of 59 and step 58 of 59: "the state did not start over" and "Commit: the text "0" becomes "2"… the only thing it touches", plus the DOM card's `text "0" → "2"`, answer "what does re-render mean" concretely. Keep.
- [confusing] counter steps 26–35 of 59 (counter-click1-028.png, counter-after-click.png): my first click takes me straight to a Heap card with a `HTMLButtonElement` box ("The methods are not in it: they live with the class…") and an 8-field event object with `preventDefault`, `stopPropagation`, `isDefaultPrevented`…, even though my handler `() => setN(n + step)` takes no argument. It takes 10 Steps of DOM plumbing to reach `setN`. This is where I'd most likely give up. Fix: when the handler ignores the event, fold event creation into the "You clicked" step and go straight to the handler body.
- [confusing] counter step 59 of 93 (counter-click2-063.png): the visible text stops at "The function that…", so the key idea ("is the one the last render put there, and it still sees that render's values") is hidden. On the same step the change chips say "step, n, setN released" just before the handler reads `n`. Fix: put the closure sentence first, and clear the previous step's chips on a "You clicked" step.
- [missing] counter step 9 of 25: the word "hook" is on the Components card from step 0 ("It keeps its hooks in a list") and in step 40 ("each hook hands back…"), but no step says that `useState` is a hook or what a hook is. Fix: at the first `useState`, add "useState is a hook: a function React gives you to keep something between renders."
- [confusing] counter steps 10–15 of 25 (and again after every click): each render spends 5–6 steps unpacking `[n, setN]` from a heap array `#2`. Once is fine, but every render is noise for me. Fix: after the first render, fold the destructuring of a hook's result into the hook step.
- [confusing] counter step 40 of 59 and step 41 of 59 (counter-click1-060.png shows `render(→ #5)`): the re-render step points at `render(<Counter step={2} />)` and makes a new props box there, so I concluded the bottom line runs again on each click. (This is next to the known commit-line issue but it's the render step.) Fix: point the re-render step at the component's `function Counter` line.

### effect (Effects)
What I learned: an effect runs after the page is updated, and before running again React runs the cleanup the effect returned last time.

- [good] effect step 21 of 28 and step 59 of 73: "An effect never runs during the render… React waits until the page matches the description" and "Clean up… before the effect runs again, or because the component is leaving the page" are correct and well timed. Keep.
- [missing] effect steps 14–16 of 28: the `useEffect(...)` call during render gets no step of its own. I see `[n]` built as array `#3`, then the pointer jumps to line 9. Nothing says "React stores this effect to run after the commit". Fix: add a hook step at line 4: "useEffect: React keeps this function and its dependencies [0] for after the commit."
- [missing] effect step 26 of 28: the cleanup arrow is returned as a plain "Return ƒ anonymous() to the caller". Fix: "React keeps this cleanup and will run it before the next effect."
- [missing] effect step 63 of 73 (effect-click1-066.png): the console prints "cleaning up 0" while the page already shows "Clicks: 1". This is the best teachable moment in the example (the cleanup belongs to the old render), and the screenshot even shows it reading `n = 0` from "App() scope 1". The step says only "Send "cleaning up", 0 to the console." Fix: "This cleanup was made by the last render, so it sees that render's n: 0."
- [confusing] effect step 20 of 28: the Components card shows `useEffect #2[0]`, and step 21 talks about "dependencies", but nothing connects "dependencies" to the `[n]` I wrote on line 7. Fix: say "its dependencies, [n], are [0]" in step 21.

### keys (Lists & keys)
What I learned: with `key={name}`, each item keeps its own count when the list is rotated, and React moves the existing `<li>` instead of rebuilding it. But I learned it from the Browser card, not from the steps.

- [good] keys step 212 of 264: "React renders every child of a component that rendered, even when its props are the same" is a true, useful idea. Keep (but see the memo note below).
- [wrong] keys step 234 of 264 (keys-rotate-239.png): this is the step where Ana's Item gets back `times = 1` after moving from first to second place, which is the whole point of keys. The visible explanation says React hands state back "by the order of the useState calls". As a beginner I conclude that state is matched by position, the exact opposite of this example's lesson. Fix: on a re-render of a keyed list item, say "React found Ana's state by her key, "Ana", not by her place in the list."
- [missing] keys step 104 of 113 and keys-rotate-268.png: the key is shown nowhere. The Components card lists `<Item> name "Ana"` with no key, and nothing marks the key when `<Item key={name}>` becomes an element (step 25 of 113). The word "key" first appears in the very last commit (step 263 of 264). Fix: show `key "Ana"` on each Item row in the Components card from the first render.
- [confusing] keys step 263 of 264: "Commit: move <li> to position 1" doesn't say which `<li>`. The list has three, and I've been taught 0-based `queue[0]`, so I can't tell whether "position 1" means first place or index 1. Fix: name it by key and use words: "move Caio's <li> (key "Caio") to the top".
- [confusing] keys steps 146–263 of 264: the rotate click takes 14 JS steps to reach `setQueue` and then 99 steps to the single commit that carries the lesson. Fix: same folding as counter; this example needs it most.
- [confusing] keys step 212 of 264: "React.memo(Item) would skip this render" names an API the picker teaches seven examples later. Fix: drop the memo clause until `renders`, or say "(you'll see a way to skip this in Why it rendered)".

### input (A controlled input)
What I learned: typing calls `onChange`, which sets state, and the input then shows the state's value.

- [good] input step 25 of 61: "You typed "A": run its onChange" ties my keypress to the code line. Keep.
- [confusing] input steps 27–37 of 61 (input-type-040.png): the heap says the input node `#3` has `value: "A"`, the DOM card says `<input value="">`, and the Browser card shows an empty field. Three cards disagree about what's in the box I just typed into. Fix: show "A" in the field when typed, and say in words that React keeps it only because state was set to "A" (and would put "" back otherwise).
- [missing] input (whole run): the example's idea, "the input shows the state, not the other way round", is never said in a step. Fix: at the commit (step 59 of 61), add "the field shows "A" because name is "A"; without setName it would go back to empty."

### checkbox (Checkbox & disabled)
What I learned: for a checkbox you read `e.target.checked`, and `disabled={!enabled}` turns the text field on and off.

- [wrong] checkbox step 135 of 138, step 136 of 138, step 186–187 of 189 (checkbox-uncheck-141.png): the commit says `set checked to "false"` and `set disabled to "true"` with string quotes, and the DOM card shows `disabled="false"` / `checked="true"` from the first render (step 38 of 40). The example's own lesson is "a checkbox sends a boolean, not its text value", and in real HTML `disabled="false"` still disables the field. Fix: show these as booleans (`checked: false`), or show the attribute being removed.
- [missing] checkbox step 91 of 138: the node's `value` is `"on"` and `checked` is `false` side by side in the heap. That's the perfect place to show why `e.target.value` would be useless here. Nothing says it. Fix: one sentence at step 100 of 138 ("Read #9[checked]: false"): "value would be "on" every time; checked is the true/false you want."
- [confusing] checkbox steps 41–51 of 89 and 91–101 of 138: 11 JS steps per toggle again, including `Set #9[value] to "on"` when it was already "on". Fix: fold as above.

### ref (Refs)
What I learned: `useRef` gives a box `{ current }` that survives renders, and `ref={field}` makes React put the real input node in it, so `field.current.focus()` works without a render.

- [good] ref step 9 of 25 and step 38 of 42: "Changing box.current asks for no render" and "ref.current is the node on the page, not a copy… with no render" are clear and accurate. Keep.
- [missing] ref step 22 of 25: the moment React puts the input node into `field.current` (`Set #2[current] to → #4`) is a folded JS step with the generic "The box itself changes" text. It's the "way to the page" half of the lesson. Fix: make it a React step: "React puts the new <input> node into field.current."
- [missing] ref step 34 of 42: `clicks.current++` sets `#3[current]` to 1 with generic text, and the page never shows `clicks`, so I can't see "changed but no render" happen. Fix: add "clicks.current is now 1; React was not asked to render, so nothing on the page changes."
- [confusing] ref step 20 of 25: the Components card reads `useRef #1 #2 / useRef #2 #3`, four numbers with two meanings (hook slot, heap box). See cross-mode section.

### reducer (useReducer)
What I learned: `dispatch` sends an action object; on the next render React runs my reducer with the old list and the action, and the reducer returns the new list.

- [good] reducer step 51 of 115 and step 78 of 115: "dispatch only sends the action. On the next render React hands it to the reducer" and "Each action dispatched since the last render went through the reducer, in order" are exactly right. Keep.
- [missing] reducer step 62 of 115: the moment React calls my reducer is a plain "Call reducer(→ #3, → #8)" with the generic stack text; the explanation only comes after it has finished (step 78). Fix: make step 62 a React step: "React calls your reducer now, with the list so far and the action you sent."
- [confusing] reducer step 51 of 115: "Dispatch → #8 to App's reducer" shows the action as a heap id, so I have to go find `#8` to learn it's `{type: "add", text: "bread"}`. Same with "starts at → #3" (step 12 of 42) and "it is → #13" (step 78). Fix: inline a short preview: `Dispatch {type: "add", text: "bread"}`.
- [confusing] reducer step 55 of 115: "Setting state asked React for this render" after a dispatch. Fix: "Dispatching an action asked…".

### forms (Forms)
What I learned: each field is controlled by its own state, and `onSubmit` with `e.preventDefault()` runs my function without reloading the page.

- [missing] forms steps 184–185 of 247: `e.preventDefault()` only flips `defaultPrevented` to true with the generic "The box itself changes". It never says what was prevented, even though "preventDefault keeps the page" is half of this example. Fix: "Without this, the browser would reload the page and all this state would be lost."
- [confusing] forms steps 77–101 of 116: with four `useState`s, every keypress re-render spends about 24 steps unpacking hook results before the first element. Fix: fold hook-result destructuring after the first render.
- [confusing] forms step 192 of 247: "Ask React for a new render of App, with → #22" instead of `{name: "A", plan: "pro", note: ""}`. Fix: inline preview.

### renders (Why it rendered)
What I learned: a child renders whenever its parent does, `memo` lets a child skip that if its props are the same, and `useCallback` keeps the same function so the props stay the same.

- [good] renders step 138 of 141: "Kept does not render: memo found the same props… without calling it", together with the Components card's `×2 parent` vs `×1 skipped` and the console showing only "Plain renders", is a complete, visible lesson. Keep.
- [confusing] renders step 23 of 72 (renders-024.png): the visible text ends at "…while the dependencies…", so the reason useCallback exists ("so a memo child receiving it sees the same prop") is the hidden part. Fix: lead with the why.
- [confusing] renders step 33 of 72 (also mapstate step 49 of 53, m3 step 40 of 44, m5 step 66 of 69): "Object.is" is used as if I know it. I don't. Fix: say "compares with Object.is (for objects and functions: is it the very same box?)" the first time.
- [missing] renders step 138 of 141: the Components card shows `onPick ƒ anonymous(name)` for every render, and functions never get an id, so I can't see that `pick` is the same function each time, or that an inline arrow would be a new one. Fix: give function values an id like heap boxes (`ƒ #5`).
- [confusing] renders (whole example): memo, useCallback, useMemo, dependencies and Object.is all show up for the first time in one program. Fix: see the order section; at least put mapstate (same box vs new box) before it.

### mapstate (Map in state)
What I learned: if I change the Map in place and pass the same Map to `setVotes`, React sees the same object and doesn't render. Copying into a new Map works.

- [good] mapstate step 49 of 53: "Votes already has this same value: no new render… An array or object changed in place is still the same box" names the bug at the exact step. Keep.
- [confusing] mapstate step 49 of 53: the hidden part is the fix, and it's the wrong fix for this program ("[...items, next]" is for arrays; here the fix is `new Map(votes)`). Fix: tailor the suggestion to the value's type and keep it visible.
- [missing] mapstate step 100 of 101: the count jumps from "0" to "2", which proves the in-place change really happened earlier and was just never shown. Nothing points it out. Fix: "2, not 1: the earlier in-place change was real; it just never reached the page."
- [confusing] mapstate step 23 of 36: "A Map or a Set goes straight to the entry… It does not walk the others" is a data-structure aside I don't need for React here. Fix: drop it in React mode.

### list (Props & lists)
What I learned: `items.map` turns each object into an `<Item>`, and React calls `Item` once per item with its own props.

- [good] list steps 46 and 58 of 75: two "Render Item" steps with props `#6 {name: "coffee"…}` and `#7 {name: "bread"…}` make "one component, called once per item" visible. Keep.
- [confusing] list (position in picker): this is the simplest example after `first` (props + map, no state, no clicks), yet it comes last, after `keys` already used map, child components and props. Fix: move it to second.
- [missing] list step 25 of 75: `key={item.name}` is written but never mentioned. Fix: show the key on the element / Components card (same fix as keys).
- [confusing] list steps 6–24 of 75: 19 JS steps building the `items` array before the first React step. Fix: fold literal array/object construction into one step.

### m1-double-set
What I learned (from the result): two `setN(n + 1)` calls give 1, and two updater calls give 3 (from 1). I could not have said why from the step text alone.

- [missing] m1 step 44 of 70: the second `setN(n + 1)` says again "Ask React for a new render of Counter, with 1", exactly like step 39. The mistake ("n is still 0 here, so you asked for 1 twice; they don't add up") is never said. Fix: when a second set asks for the same value as a pending one, say so.
- [confusing] m1 step 78 of 119: "Ask React for a new render of Counter, with ƒ anonymous(prev)". "With a function?" Fix: "with an updater: React will call it with the latest value".
- [missing] m1 steps 91–102 of 119: the updaters run (prev = 1 → 2, prev = 2 → 3), which is the whole lesson, but as plain "Call anonymous(1)" steps. Fix: one React step before them: "React runs the queued updaters in order; each gets the result of the one before."

### m2-effect-no-deps
What I learned: an effect with no dependency list runs after every render, even when the value it logs didn't change.

- [good] m2 step 27 of 37: the Components card says `useEffect #3 every render`. Plain and correct. Keep.
- [wrong] m2 step 120 of 127: after clicking "other", the effect runs and logs "n is 1" again, but the explanation (same as step 30 of 37) says React "runs the effects whose dependencies changed". This effect has no dependencies, and n didn't change. Fix: for a no-array effect, say "this effect has no dependency list, so it runs after every render".

### m3-mutate
What I learned: `push` then `setItems(items)` does nothing visible, because it's the same array.

- [good] m3 step 40 of 44: names the mistake on the line that causes it. Keep.
- [confusing] m3 step 40 of 44 (m3-mutate-add1-043.png): the visible text ends at "React sees nothing…", so the fix ("Make a new one instead: [...items, next]") is hidden. Fix: keep the fix on screen; it's the actionable part.
- [missing] m3 step 59 of 59: after two clicks the page says "1 items: milk" while heap `#2` holds three items. Fix: point out that the page and the array now disagree.

### m4-index-key
What I learned (from the Browser card): with `key={i}`, Ana's count stays in the first slot and ends up next to Caio.

- [good] m4 step 212 of 266: "name changed ("Ana" → "Caio")" shows that React treats slot 0 as the same item with new props. Keep.
- [missing] m4 step 217 of 266 / step 263 of 266: the Item now named Caio gets `times = 1`, and the commit only changes the text "Ana" → "Caio" while ": 1" stays. The bug happens on screen but is never named. Fix: "Key 0 is the same item to React, so Caio inherits Ana's count. Use a key that belongs to the data."

### m5-stale-timer
What I learned: both timers were made during the first render, so both compute 0 + 1, and the second set changes nothing.

- [good] m5-stale-timer-click-066.png: the read arrow comes from "App() scope 1 · Finished, still remembered · n = 0" while the page shows 1. The picture shows the stale closure. Keep.
- [confusing] m5 step 63 of 69: the words say "Read n from memory. Its current value is 0", while the state and the page are 1. "Current" is exactly the wrong word here. Fix: "This timer was made in render 1, so it reads that render's n: 0, not the latest 1."
- [missing] m5 step 66 of 69: "Nothing changed, so nothing renders" is true but never links back to why (a stale n). Fix: add "the updater form `setN(prev => prev + 1)` would have used the latest value", tying it to m1.

### m2b-effect-loop
Known (refuses to step). Not re-reported.

---

## 2. Across the whole mode

**Order as a learning path.** The picker order is first → counter → effect → keys → input → checkbox → ref → reducer → forms → renders → mapstate → list. For me:
- `list` (props + map, no state) is the second-easiest program and comes last; `keys` (#4) already depends on it.
- `effect` at #3 brings in closures over old renders, cleanup and dependencies before I've done a single form field.
- `mapstate` (same box vs new box) is the foundation for `reducer` (#8, uses spread), `renders` (#10, Object.is, memo) and the m3 mistake, but it comes at #11.
- A path that would work for me: first → list → counter → input → checkbox → forms → mapstate → keys → effect → ref → reducer → renders.

**Vocabulary.** When each React word first appears, and whether it's explained:
- element: first step 4, explained. Good.
- render: first step 5, explained as "React calls it". Good.
- commit: first step 28, explained. Good.
- props: first step 5 and the Components card at step 0. Never defined (the one attempt is the known wrong sentence).
- state: counter step 9, explained in substance ("React keeps this value… outside the function"). Good.
- hook: the Components card at first step 0 ("keeps its hooks in a list") and counter step 40. Never defined; the only definition-like line is in the help's "structures" section.
- handler: counter step 36. Not defined, but guessable.
- effect: effect step 21, explained. Good.
- dependencies: effect step 21. Not tied to `[n]`.
- key: only at keys step 263, the last step. Invisible before that.
- ref: ref step 9, explained. Good.
- reducer / action / dispatch: reducer steps 12 and 51, explained. Good.
- memo: keys step 212 (named early), explained at renders step 138.
- Object.is: renders step 33. Never explained.
- heap / reference / context: these JS words come up in React mode without the JS-mode lessons behind them. For example, "Create a props in the heap" at first step 6 is my first contact with "heap".

**Hook slots and heap boxes share the `#N` notation.** The Components card reads `useState #1 #2` (keys step 104 of 113), `useRef #1 #2 / useRef #2 #3` (ref step 20 of 25), `useReducer #1 #3` (reducer step 37 of 42). That's two different numbering systems side by side; I read "useState #1 #2" as two hooks. Step words also show values as bare ids ("with → #17", keys step 160 of 264; "Dispatch → #8", reducer step 51 of 115). This is a different problem from the known "effect #2" numbering. Fix: number hooks differently (e.g. "hook 1"), and show a short inline preview of objects and arrays wherever a value is named.

**Pacing.** Plain-JS steps are 62–77% of every run (stats.txt). In first renders React shows up fast (step 4). After an interaction it's slow: from "You clicked" to the first React step takes 10 steps in counter, 11 in input and checkbox, 12 in ref, 14 in keys and forms. From the re-render to the commit takes 18 steps in counter and 99 in keys rotate. Not all of the JS detail is noise. The "Finished, still remembered · scope 1/2" frames in the Execution context (counter-click1-038.png, m5-stale-timer-click-066.png) are the best thing the JS layer gives a React learner, because they make "each render has its own n" visible. But I need someone to tell me that's what scope 1 and scope 2 mean, and nothing does. The event object, the `HTMLButtonElement` class box, and unpacking `[n, setN]` on every render are noise for me.

**Screen at once.** At first render (first-001.png) I see five cards and four more are off canvas. That's manageable, because the camera follows the step and fades the rest (first-006.png is a great frame: Origin → Destination). But at the first React moment (first-005.png) the camera shows Execution context, Heap and Expression lab, none of which shows the element. After the first click (counter-click1-028.png) the camera leaves the Browser I just clicked and shows a heap box of DOM properties.

**Help text (help.md).**
- [confusing] It calls the variables card "Memory", but the screen title is "Execution context" (first-001.png). Fix: use one name.
- [good] The React paragraph has good one-liners: "JSX becomes an element: a description, not yet a thing on the page", "Setting state never changes the variable; it asks for another render", "Text inputs send target.value; checkboxes send target.checked". Keep.
- [missing] That paragraph is a single dense block at the bottom, after the controls, and half of it is a feature list ("Here: components, props and children, fragments…"). Props, state, hook, effect, dependencies and key are listed, not defined. Fix: a short React glossary with one line per word.
- [confusing] "The structures underneath" (stack, queue, priority queue, graph, hash table…) is noise for a React beginner, except the line "React tells hooks apart by call order alone, which is why a hook cannot sit inside an if", which is the only place the rule of hooks appears. Fix: move that line into the React section.

---

## 3. Top 7 (ranked by how much each hurts a beginner)

1. **Every click is buried in DOM and destructuring plumbing before React appears.** My first click opens a `HTMLButtonElement` class box and an 8-field event object; it takes about 10 Steps to reach `setN`, and every re-render unpacks each hook's `[value, setter]` array again. Locations: counter steps 26–35 of 59 (counter-click1-028.png, counter-after-click.png); keys steps 146–159 of 264; forms steps 77–101 of 116; stats.txt (62–77% plain JS).
2. **Core React words are used before they're defined, or never defined.** "hooks" is on the Components card from first step 0; "props" from first step 5; "key" only at keys step 263 of 264; "dependencies" at effect step 21 of 28 without pointing to `[n]`; "Object.is" at renders step 33 of 72, mapstate step 49 of 53 and m3 step 40 of 44.
3. **Keys works against its own lesson.** The key is never shown (keys-rotate-268.png; keys step 104 of 113). The step where Ana keeps her count says state comes back "by the order of the useState calls" (keys step 234 of 264, keys-rotate-239.png). The only move says "position 1" without naming the item (keys step 263 of 264). The m4 bug is shown but never named (m4 steps 217 and 263 of 266).
4. **Effects skip the moments that make them make sense.** The `useEffect` call has no step during render (effect steps 14–16 of 28). The returned cleanup is a plain return (effect step 26 of 28). "cleaning up 0" while the page shows 1 goes unexplained (effect step 63 of 73). The no-deps effect is described as running because its "dependencies changed" (m2 step 120 of 127: wrong).
5. **The picker order isn't a learning path.** `list` (props + map) is last but `keys` (#4) depends on it; `effect` is #3; `mapstate` (same box vs new box) is #11, after `reducer`, `forms` and `renders` rely on the idea.
6. **The mistake programs show the mistake but don't say what it is, and the fix or the "why" is often the hidden half.** m1 step 44 of 70 ("with 1" twice, no comment); the m1 updater run is plain JS (steps 91–102 of 119); m5 step 63 of 69 says "current value is 0"; m3 step 40 of 44 hides the fix (m3-mutate-add1-043.png); mapstate step 49 of 53 hides the fix and offers an array fix for a Map; counter step 59 of 93 hides "it still sees that render's values" (counter-click2-063.png).
7. **Values appear as heap ids, and hook slots use the same `#N`.** `useState #1 #2` (keys step 104 of 113), `useRef #1 #2 / useRef #2 #3` (ref step 20 of 25), "with → #17" (keys step 160 of 264), "Dispatch → #8" (reducer step 51 of 115), "with → #22" (forms step 192 of 247). I have to cross-reference the Heap to read the React card.

Just outside the top 7: checkbox shows booleans as strings (`set disabled to "true"`, `disabled="false"`) in the example whose lesson is "boolean, not text" (checkbox steps 135–136 of 138, checkbox-uncheck-141.png). It's wrong, but limited to one example.

---

## 4. Closing

**What would make me recommend it:** The core React sentences are right and land at the right step: "Setting state does not change the variable", "the state did not start over", "commit: only this text changes", "memo found the same props". The remembered-scope frames let me see each render keeping its own `n`, which no tutorial has shown me. If every interaction got to the React step within two or three Steps, and the React words were defined where they first appear, I would recommend it to anyone learning React after a JS course.

**What would make me close the tab:** The first click, the moment I came for, drops me into a `HTMLButtonElement` box and an event object full of `stopPropagation`s, and Step after Step goes by before anything says "React". In `keys` I'd end up believing state follows position, the opposite of the lesson. Combined with "hooks", "props" and "key" never being explained, I'd leave thinking React is mostly heap boxes and bookkeeping.
