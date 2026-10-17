# Review: the working intermediate

Persona: I've shipped two or three React apps (function components, `useState`, `useEffect`, forms, lists). I mostly pattern-match. I came looking for the "aha, that's why" behind bugs I've hit: a handler reading an old value, an effect running too often, double `setCount(count + 1)` adding only one, list items keeping the wrong state after a reorder, a `push` that doesn't show up, a child re-rendering for no reason.

Note on clipping: I re-read every step I cite after the `‖` marks were regenerated. Where I say text is hidden, I checked the screenshot. Two screenshots cut **earlier** than the new marks. In `shots/m3-mutate-add1-043.png` (m3 step 40 of 44) and `shots/mapstate-inplace-052.png` (mapstate step 49 of 53), the visible text ends at "…so React sees nothing…", but the mark puts the cut at "Make a ‖ new one".

---

## 1. Per example

### first (First render)
What I learned: JSX makes a description first. React calls each component like a function, and the page only changes in the commit, one node at a time.
- [good] first step 4 of 31 / step 5 of 31: "JSX is not HTML… its value is a small description" and "Render App: call it like any function" are the clearest one-line definitions in the tool.
- [good] first step 28 of 31: "Every component has rendered, so React knows the whole description. Now it makes the page match it." This draws a clear line between render and commit.
- [confusing] first step 31 of 31: the change chip "#1, #2 unreachable, released" is the last thing I see. It's garbage-collection talk with no React meaning. Fix: in React mode, hide heap-release chips on the final step, or explain them in React terms.

### counter (State & a click)
What I learned: `setN` doesn't change `n`. It asks for a new render, and in that render `useState` hands back the new value.
- [good] counter step 36 of 59: "Setting state does not change the variable: this render's value stays what it is." This is the key sentence for my persona, and it's fully visible.
- [good] counter step 59 of 93: "The function that runs is the one the last render put there, and it still sees that render's values." That's the stale-closure rule, stated at the right moment.
- [confusing] counter steps 26–35 of 59: ten plain-JS steps (create HTMLButtonElement #3, create event #4, set `currentTarget`, then later set it back to null) come before anything React happens. Fix: fold the synthetic-event setup into one step in React mode.
- [confusing] counter step 58 of 59: the DOM card labels the clicked button "ref #3". In React, "ref" means `useRef`. Here it just means "this node is heap box #3". Fix: use a word other than "ref" for a node's heap id (e.g. "node #3").

### effect (Effects)
What I learned: an effect runs after the commit. When `n` changes, React first runs the old cleanup and then the new effect.
- [good] effect step 59 of 73: "What the effect returned last time runs now: before the effect runs again, or because the component is leaving the page." Clear and visible (`shots/effect-click1-062.png`).
- [missing] effect step 63 of 73: the cleanup logs "cleaning up 0" while the page already shows "Clicks: 1". That's exactly the closure surprise I've hit, and nothing says why. The only clue is a dashed "App() scope 1, n 0" in Execution context (`shots/effect-click1-062.png`). Fix: say "this cleanup was made by the previous render, so it sees n = 0".
- [missing] effect step 66 of 73: "Run effect #2… runs the effects whose dependencies changed". It never shows the comparison itself ([0] → [1], changed). The Components card shows only the new `[1]` (step 58 of 73). Fix: show the old and new dependency arrays at the run step.
- [missing] across effect / m2: no program ever shows an effect being **skipped** because its dependencies are equal. useMemo and useCallback do get this ("the dependencies are the same, so it keeps 2", renders step 180 of 207). Fix: give the effect example a second, unrelated state button so I can watch the effect not run.
- [confusing] effect step 21 of 28 / step 59 of 73: "Run effect" and "Clean up effect" point at `render(<App />)` (line 12), even on the first render. They never point at the `useEffect` on line 4 or the `return () =>` on line 6. Fix: mark the `useEffect` call or the cleanup arrow.

### keys (Lists & keys)
What I learned: with `key={name}`, rotating the list moves the existing `<li>`, and Ana's count goes with her.
- [good] keys step 263 of 264: "Commit: move <li> to position 1. Its key says it is the same item as before, so React keeps the node, with everything inside it, and only changes where it sits." This is the one sentence in the whole mode that says what a key does.
- [good] keys step 212 of 264: "Its props are the same as before. React renders every child of a component that rendered, even when its props are the same. React.memo(Item) would skip this render." This answers "why does my child re-render".
- [confusing] keys step 263 of 264: "position 1" doesn't say which item moved (Caio). Everywhere else positions are 0-based (`#17[0]: "Caio"`), so "position 1" reads as the second slot. Fix: name the item and use the same indexing as the heap.
- [missing] keys step 217 of 264 / step 234 of 264: when Caio gets 0 and Ana gets 1, the explanation is the generic "React hands back what it kept, by the order of the useState calls". It never says the state was found **by key**. The Components card never shows keys (`shots/keys-rotate-269.png`). Fix: show `key="Ana"` on each `<Item>` row and say "found by key 'Ana'" at the useState step.
- [missing] keys step 263 of 264: the "moved" marker exists only in the DOM card, and the DOM card is off-screen at that step (`shots/keys-rotate-268.png` shows only Code and Browser). Fix: bring the DOM card into view on commit steps that move or remove nodes.

### input (A controlled input)
What I learned: typing runs onChange, which sets state. The new render gives the input its value, so the field shows state.
- [good] input step 59 of 61: "Commit: set value to "A". The node stays; only this attribute differs from the last render." This is what "controlled" means, shown concretely.
- [good] input step 25 of 61: "You typed "A": run its onChange." This ties the browser action to the handler.

### checkbox (Checkbox & disabled)
What I learned: the checkbox sends `checked`, and `disabled` follows state.
- [wrong] checkbox step 135 of 138 / step 136 of 138: "Commit: set checked to "false"" and "set disabled to "true"" are shown in quotes, colored as strings, and the toolbar reads `commit "false"` (`shots/checkbox-uncheck-140.png`). The example's own headline is "A checkbox sends a boolean, not its text value." Fix: show booleans without quotes.

### ref (Refs)
What I learned: `useRef` is a box that survives renders, and `ref={field}` puts the real input node in it.
- [good] ref step 9 of 25: "Changing box.current asks for no render: the page shows it only when something else re-renders."
- [good] ref step 38 of 42: "ref.current is the node on the page, not a copy… the page changes at once, with no render."
- [missing] ref step 34 of 42: `clicks.current++` is the plain-JS line "Set #3[current] to 1" with no React note. `clicks` is never shown on the page, so I never see "the value changed but nothing rendered". Fix: add a React-level line here ("no render asked for") and show `clicks` in the JSX so the contrast is visible.
- [confusing] ref step 27 of 42: the DOM card shows "ref #4" on the input and "ref #5" on the button. Only the input has a React ref. Same fix as counter step 58.

### reducer (useReducer)
What I learned: `dispatch` only queues an action. On the next render, the reducer works out the new list.
- [good] reducer step 12 of 42 / step 78 of 115: "gives back a dispatch that stays the same function on every render" and "Each action dispatched since the last render went through the reducer, in order." Both are clear.
- [confusing] reducer step 51 of 115: "Dispatch → #8 to App's reducer" names the action by heap id. I have to open the Heap to learn it's `{type: "add"}`. Fix: show the action's `type` inline.

### forms (Forms)
What I learned: each field is controlled, and submit runs onSubmit.
- [missing] forms step 184 of 247: `e.preventDefault()` is the bare plain-JS step "Call preventDefault()", although the example's headline is "a form that does not reload". Fix: one React/browser-level sentence saying what it prevents.
- [confusing] forms step 192 of 247: "Ask React for a new render of App, with → #22" hides the object `{name, plan, note}` behind an id. Fix: inline a short preview of small objects.

### renders (Why it rendered)
What I learned: a child renders whenever its parent does. `memo` skips it only when every prop is `Object.is`-equal, which is why `useCallback` matters.
- [good] renders step 129 of 141 / step 138 of 141 and `shots/renders-count-141.png`: "Render Plain again: its parent App rendered. Its props are the same…", then "Kept does not render: memo found the same props", with the Components card showing App ×2 `state`, Plain ×2 `parent`, Kept ×1 `skipped`. This is the best "aha" screen in the tool. Keep it.
- [wrong] renders step 139 of 141 → step 140 of 141: step 139 says "the text "0" becomes "1"… Everything else matched, so this text is the only thing it touches on the page". The very next step touches a second text, "0" → "2" (`shots/renders-count-143.png`). Fix: say "1 of 2 changes" and keep "only" for real single-change commits.
- [missing] renders step 103 of 141 / `shots/renders-count-141.png`: the Components card shows `onPick ƒ anonymous(name)` and `useCallback #3 ƒ anonymous(name)` with no id. "Same function vs new function" is the whole point of useCallback, and I can't see it. Arrays and Maps get ids (`useState #1 → #10`, mapstate step 84 of 101). Fix: give functions in props and hooks a heap id too.
- [missing] renders (whole program): the classic bug is "I wrapped it in memo and it still re-renders", and it never happens here. Kept is always protected by useCallback. Fix: a third child that gets an inline arrow, so memo visibly fails ("onPick changed: #14 → #22").

### mapstate (Map in state)
What I learned: `votes.set(...)` changes the same Map, so React sees no change. A `new Map(...)` renders.
- [good] mapstate step 84 of 101 / step 100 of 101: the Components card changes `useState #1 → #2` to `→ #10`, so I can see the new box.
- [wrong] mapstate step 49 of 53: the bail-out text is copied from the array case. It says "An array or object changed in place…" and suggests "[...items, next]". That fix is wrong for a Map (spreading a Map gives an array of pairs and breaks `.get`). The screenshot (`shots/mapstate-inplace-052.png`) cuts before the fix, so the damage is limited. Fix: say "Map" and suggest `new Map(votes).set(…)`.
- [missing] mapstate step 64 of 101 → step 100 of 101: "Look up "tea" in #2: found, 1" and then "the text "0" becomes "2"". One click on "Copy" jumps the page from 0 to 2, and nothing connects that to the silent in-place write from the earlier click (`shots/mapstate-copy-105.png`). This is the real-world symptom ("my old change appeared later"). Fix: at step 64, point out that the Map already held 1 while the page still said 0.

### list (Props & lists)
What I learned: `map` makes one `<Item>` element per entry, and each one renders with its own props.
- [confusing] list step 75 of 75: render-only, with no interaction. It's the simplest example, but it comes last in the picker after keys, renders and mapstate. Fix: move it second (see path below).
- [missing] list step 25 of 75: `key={item.name}` is on the highlighted line and nothing mentions it. Fix: one clause, "the key is how React will recognise this item next time".

### m1-double-set (two `setN(n + 1)`, then the updater form)
What I learned (after work): both calls use `n` from this render (0), so both ask for 1. With the updater form, React calls each function in the next render, chaining 1 → 2 → 3.
- [good] m1 step 39 of 70 / step 44 of 70: two consecutive "Ask React for a new render of Counter, with 1." The repetition is the clue, and step 48 of 70 says "2 calls to setN asked for it", so batching is visible.
- [good] `shots/m1-double-set-twice-047.png`: while the second `setN` runs, Execution context shows "Counter() scope 1, n 0" (locked). The evidence is on screen.
- [missing] m1 step 44 of 70: nothing says "n is still 0 here: this handler belongs to the render where n was 0, so this asks for 1 again". The step only repeats "(…as before)". Fix: when a second set in the same handler asks for the same value, say so and why.
- [missing] m1 step 54 of 70: "useState #1: this render, it is 1" shows the result, not the queue. It never shows "requests: 1, 1 → last one wins". Fix: show the pending updates on the hook row of the Components card (e.g. `useState #1 0 ← [1, 1]`).
- [confusing] m1 step 78 of 119 / step 81 of 119: "Ask React for a new render of Counter, with ƒ anonymous(prev)". Code jargon, with no sign that a function is handled differently from a value. Fix: "with an updater function: React will call it with the latest value".
- [missing] m1 steps 91–102 of 119 (`shots/m1-double-set-updater-097.png`): this is the aha. During the next render React calls the first updater with `prev = 1` and gets 2, then the second with 2 and gets 3. All twelve steps are plain JS ("Call anonymous(1)", "Copy the arguments… prev = 1"). Nothing says where `prev` came from. Fix: one React-level step, "React applies the queued updaters in order: each gets the previous result".

### m2-effect-no-deps (effect without a dependency array)
What I learned: with no array, the effect runs after every commit, including renders caused by unrelated state.
- [good] m2 step 74 of 82: the Components card labels the hook `useEffect #3 every render`. That's the cause in two words.
- [wrong] m2 step 120 of 127 (`shots/m2-effect-no-deps-other-125.png`): after clicking **other**, the visible text says React "runs the effects whose dependencies changed". `n` didn't change, and there are no dependencies, so I'd conclude something changed that I can't see. Fix: for a no-array effect, say "this effect has no dependency list, so it runs after every render".
- [missing] m2 step 124 of 127: the console logs "effect ran, n is 1" a second time, with n unchanged. That's the symptom I came to understand, and no step points at it. Fix: contrast it with the `[n]` version (see effect).

### m2b-effect-loop (effect sets state every render)
What I learned: nothing. The program can't be stepped (`shots/m2b-effect-loop-002.png`). This is a known finding, but see the impact note below: the banner "Too many re-renders. A render keeps asking for another one." blames the render, while the culprit is the effect.

### m3-mutate (push into state, then set the same array)
What I learned: `push` changes the same array box. `setItems(items)` passes the same box, React compares with `Object.is`, and nothing renders.
- [good] m3 step 40 of 44: the title "App already has this same value: no new render. React compares… using Object.is. An array or object changed in place is still the same box" names the cause exactly.
- [missing] m3 step 40 of 44 (`shots/m3-mutate-add1-043.png`): the visible text stops at "so React sees nothing…". The fix "Make a new one instead: [...items, next]" is the part I'd take back to my code, and it's hidden. Fix: put the fix first (or in the title) on bail-out steps.
- [missing] m3 step 55 of 59 (`shots/m3-mutate-add2-060.png`): after two clicks, the array #2 holds three items while the page says "1 items: milk". The Heap is off-screen, and the Components card shows only `useState #1 → #2`, so "memory says 3, page says 1" never appears together. Fix: preview the array's contents on the hook row.
- [missing] m3 (whole program): there's no unrelated state, so I never see the mutation appear "for free" on the next render. That's the confusing real-life symptom. Fix: add a second button that sets other state.

### m4-index-key (index as key while reordering)
What I learned (after work): with `key={i}`, slot 0 stays the same `Item` after the rotate. It gets a new name ("Caio") but keeps the old state (`times` 1), and React just rewrites the texts.
- [good] m4 step 212 of 266 (`shots/m4-index-key-rotate-217.png`): "its parent App rendered, and name changed ("Ana" → "Caio")", while the Components card already shows `<Item> ×3 props name "Caio" / useState #1 1`. The evidence is all there.
- [missing] m4 step 217 of 266: "useState #1: this render, it is 1" is the bug moment, and the text is the generic "by the order of the useState calls". The word "key" appears in no explanation of this program. Fix: "key 0 still exists, so this is the same Item that was Ana; its state stays".
- [wrong] m4 steps 263–265 of 266 (`shots/m4-index-key-rotate-268.png`): each of the three text commits says "Everything else matched, so this text is the only thing it touches on the page". The page briefly shows "Caio: 1 / Bia: 0 / Caio: 0". Fix: as in renders, count the changes. Here, add "the `<li>` nodes stayed put; only their text changed".
- [missing] m4 step 266 of 266 (`shots/m4-index-key-rotate-271.png`): there's no side-by-side with keys. In the DOM card, keys shows "moved" and m4 shows "text Ana → Caio", but that card is off-screen at commit time. Fix: a one-line pointer from m4 to keys, and make the DOM card visible on these commits.

### m5-stale-timer (two timers reading `n` from one render)
What I learned (after work): both timers were created in the render where `n` was 0. After the first one sets 1 and a new render happens, the second still reads 0 and asks for 1, which React treats as no change.
- [good] `shots/m5-stale-timer-click-069.png`: at step 66 of 69, Execution context shows "App() scope 1 — Finished, still remembered — n 0" while the Browser says "Add 2, later: 1". The proof is on screen.
- [missing] m5 step 63 of 69: "Read n from memory" is a plain-JS step. Nothing says it's reading a render that's already been replaced. This is the stale-closure moment. Fix: at reads of state inside a timer, handler or effect, add "from render 1 (now render 2 has n = 1)".
- [missing] m5 step 66 of 69: "App already has this same value: no new render… Nothing changed" explains the symptom (no re-render) but not the cause (the timer computed 0 + 1). Fix: add the cause and the cure ("use setN(n => n + 1)"), and link to m1.
- [confusing] m5 / effect / m2: "scope 1", "scope 2", "scope 3" don't line up with render numbers. In effect, render 2 is "App() scope 3" because the effect function took scope 2 (`shots/effect-click1-062.png`). Fix: label each component scope with its render (×1, ×2) to match the Components card.

---

## 2. Across the whole mode

**Order as a learning path.** first → counter → effect → keys → input → checkbox → ref → reducer → forms → renders → mapstate → list. Problems for me:
- `list` (props + map, no state) is the gentlest step after `first`, but it comes last. `keys` (4th) assumes it.
- `mapstate` teaches the same-reference bail-out. That belongs right after `counter`, not 11th.
- The six mistake programs aren't in the picker. For my persona they're the reason to open the tool. Each correct example should link to "the mistake version" (keys ↔ m4, effect ↔ m2/m2b, counter ↔ m1/m5, mapstate ↔ m3).
- My suggested order: first, list, counter, mapstate, input, checkbox, forms, keys, effect, ref, reducer, renders, with each mistake program right after its pair.

**Vocabulary.**
- "render", "element" and "commit" are introduced before use (first steps 4, 5 and 28 of 31). Good.
- "dependencies" is first used in effect step 21 of 28 without saying it means the `[n]` array.
- "memo" is used in keys step 212 of 264, six examples before `renders` teaches it. That works as a teaser.
- "scope 1 / Finished, still remembered" and "kept alive by onPick" (`shots/renders-count-141.png`) are the closure vocabulary I need most, and they're never tied to renders.
- "ref #N" in the DOM card collides with `useRef`.
- The help calls the card "Memory", but the card's title is "Execution context" (`01-react-start.png`).

**Pacing.** About 62–77% of steps are plain JS (stats.txt). The React idea itself shows up fast on the first render (first step 4 of 31). After an interaction, the key moment is far away:
- counter: 10 plain steps from click to setState (steps 26–35 of 59).
- m5: the stale read is at step 63 of 69, 42 steps after the click.
- renders: the memo skip is at step 138, 66 steps after the click at 72.
- m1: the updater chain (steps 91–102 of 119) is the aha itself, and it's plain JS.

"Next line" exists, but there's no "next React step". I'd use Play and miss the moment. A "jump to next React step" control would cut most of the noise without hiding the JS for those who want it.

**Help text.** The "React mode" section is one dense paragraph that mixes interaction instructions, model caveats and a feature list. The two sentences I need are in it ("Setting state never changes the variable; it asks for another render."; the Components card reasons), but they're buried. "Reading the screen" has no entries for Components, Browser or DOM. Nothing explains that each render leaves its own scope behind, which handlers and timers keep reading. That one sentence would unlock m1, m5 and effect cleanup.

**Known findings: how much they hurt me.**
- m2b not stepping: **high**. Effect loops are the effect bug I've actually hit. The banner blames "a render", not the effect, and I can't watch even two laps.
- Commit steps pointing at the wrong line: **medium-high**. In renders step 139 of 141, the "Count" text change highlights `<Kept onPick={pick} />`, which makes me think Kept changed and undercuts the memo lesson.
- "effect #3" with one effect: medium (m2 step 120 of 127).
- Props "methods live with the class": low-medium. It's on step 5 of almost every program and suggests props is a class instance.
- `ƒ setState(valor)`: low noise.

---

## 3. Top 7 (ranked by harm to my learning)

1. **Stale closures are shown but never named.** The handler, timer or cleanup reads `n` from an older render. The screen proves it (a dashed "scope 1, n 0" next to a page showing 1), but the words only explain the symptom. Scope numbers don't match render numbers, so I can't make the link myself. Locations: m5 step 63 and step 66 of 69 (`shots/m5-stale-timer-click-069.png`); m1 step 44 of 70 (`shots/m1-double-set-twice-047.png`); effect step 63 of 73 (`shots/effect-click1-062.png`).
2. **The state-update queue is invisible.** For `setN(n+1)` twice, I never see "1, 1 → 1". For the updater form, the moment React feeds `prev = 1` and then `prev = 2` is twelve plain-JS steps with no React sentence. Locations: m1 step 54 of 70; m1 step 78 of 119; m1 steps 91–103 of 119 (`shots/m1-double-set-updater-097.png`).
3. **Keys are never shown or named where the bug happens.** The Components card has no key field. m4 never says "key" in any explanation. The "moved" vs "text changed" contrast lives in the DOM card, which is off-screen at commit time. Locations: m4 step 217 of 266; m4 steps 263–265 of 266 (`shots/m4-index-key-rotate-268.png`); keys step 263 of 264 (`shots/keys-rotate-268.png`, `shots/keys-rotate-269.png`).
4. **"Runs the effects whose dependencies changed" on an effect with no dependencies**, after a click that changed nothing it reads. It teaches a false cause, and no example ever shows an effect being skipped. Locations: m2 step 120 of 127 (`shots/m2-effect-no-deps-other-125.png`); effect step 66 of 73.
5. **"This text is the only thing it touches" said on every one of several changes in one commit.** It's false, and in m4 it hides the actual lesson (nodes stayed, text changed). Locations: renders step 139 and step 140 of 141 (`shots/renders-count-143.png`); m4 steps 263–265 of 266.
6. **Mutation bail-out: the cause is great, but the fix is hidden or wrong, and the mismatch is never shown together.** In m3 the fix is cut off. In mapstate the array fix is offered for a Map. "Memory has 3 items, page shows 1" never appears side by side. Locations: m3 step 40 of 44 (`shots/m3-mutate-add1-043.png`); m3 step 55 of 59 (`shots/m3-mutate-add2-060.png`); mapstate step 49 of 53 (`shots/mapstate-inplace-052.png`); mapstate step 64 of 101.
7. **Function identity is invisible, and memo never fails.** Props and hooks show `ƒ anonymous(name)` with no id, so I can't see "same function" vs "new function", the thing useCallback is for. The broken case (memo plus an inline arrow) never runs. Locations: renders step 103 of 141 and step 138 of 141 (`shots/renders-count-141.png`).

---

## 4. Closing answers

**What would make me recommend it:** if at each of my classic bugs one sentence named the cause where it happens, I'd send it to every teammate. That means "this timer is from render 1, where n was 0", "React runs your two updaters in order: 1 → 2 → 3", "key 0 is still the same Item, so its state stays". The evidence is already on screen: the "Finished, still remembered" scopes, the Components card's `parent`/`skipped` tags, and the `#2 → #10` ids. A "next React step" button plus those sentences would make this the best tool I know for explaining React.

**What would make me close the tab:** pressing Step ten times through event-object plumbing after every click, then finding the moment I came for (m1's updaters, m5's stale read) folded into plain-JS lines with no React word. A screen that says "dependencies changed" when nothing did, or "the only thing it touches" right before a second change, would make me distrust the rest. And the one effect bug I most wanted to see, m2b's loop, won't even step.
