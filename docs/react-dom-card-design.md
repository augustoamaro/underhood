# The DOM card (R14)

Proposed on 2026-09-24. React mode only. The idea was approved the same day
("a card below the Browser card"); this is its design.

## The problem this solves

The Browser card shows the page as the user sees it. What React actually
changes is a tree of nodes, and the lesson of the commit is that it touches
only what differs: one text, one attribute, one node moved. Today that is
told in the steps ("Commit: the text "0" becomes "2"") and by transfers that
land on the rendered page, where a text node or an attribute has no visible
place of its own. The DOM card gives each node a row, so a learner sees
the tree and sees exactly which rows the last commit touched.

## What the learner sees

A card named **DOM**, below the Browser card, the same width. It draws the
page's tree the way a browser's Elements panel does, one row per node,
indented by depth:

```
<div>
  <p>
    "Value: 2"            ← text  "0" → "2"
  <button class="add" onclick>
    "Add 2"
  <input value="ana">     ← ref #7 · focus
```

- **Elements** show the tag and their attributes (`class`, `value`,
  `disabled`…), then the events they listen to, by name (`onclick`), as
  React attaches them.
- **Text nodes** show their text in quotes.
- **What the last commit touched** carries a mark on its row, in the tone
  the step already uses:
  - `new`: created in this commit (green).
  - `text`: the text changed, with `"0" → "2"` (blue).
  - `attribute`: which attribute and its new value (blue).
  - `moved`: a keyed node moved to a new place (amber).
- **Removed nodes** are listed once under the tree, as `removed: <li>, <li>`,
  since they are no longer in it.
- The marks stay until the next commit touches something. The next render
  phase does not clear them: the learner can still look back at them while
  the components run.
- **ref and focus:**
  - A node reached by `ref={…}` shows `ref #7`, the heap box that
    `ref.current` points to. The Heap card already shows that box, so the
    two cards name the same thing.
  - The node that has the focus shows `focus`.
- The header counts the nodes, which the page caps at 60. The footer reads:
  "The page is a tree of nodes. A commit changes only what differs."

## The model

The interpreter already emits `dom-create`, `dom-text`, `dom-attribute`,
`dom-move` and `dom-remove`, and it already knows the commit round (R10's
`reactRound`). It adds one thing to the React snapshot:

```ts
touched: {
  round: number;
  nodes: {
    nodeId: string;
    kind: "new" | "text" | "attribute" | "moved";
    detail?: string;
  }[];
  removed: string[]; // tags, in order
};
```

The list is cleared by the first DOM change of a new round, not when the
round starts. Each `dom-*` emit adds to it. The DOM tree itself is
`react.dom`, which the snapshot already clones, so stepping back shows the
tree and the marks as they were at that step. Refs come from the
interpreter's existing node↔box maps (`domBoxes`); the snapshot gains
`refs: { nodeId: string; box: string }[]`.

The card is a pure component of `react.dom`, `touched`, `refs` and
`focused`. It needs no trace walking.

## Placement

- On the canvas it sits in the React column: `x` equal to the Browser
  card's, and `y` equal to the Browser card's `y` plus its height plus
  `CARD_GAP`.
- It is always there in React mode, and absent in JS·TS mode.
- The camera's React framing includes it.
- Transfers keep landing on the Browser card: the page is where a change is
  seen. The DOM card marks the row instead.

## Testing

- Interpreter:
  - `touched` for each kind: create, text, attribute, move and remove.
  - The marks survive the next render phase and are cleared by the next
    commit's first change.
  - `refs` names the box a ref holds.
  - Stepping back gives the earlier marks.
- Card (jsdom): the rows, the indentation, the marks with their details,
  the removed line, and the ref and focus chips.
- Chrome:
  - The counter: the text row is marked after a click.
  - Keyed rows reordered: `moved`.
  - Refs: the `ref #N` chip matches the Heap card's box.
  - The layout at 1440×900 and 1280×720, with no overlap with the Browser
    card.

## Left out

- Editing the DOM from the card, and hovering a row to highlight the node
  on the page.
- Transfers that land on DOM rows.
- CSS, computed styles, and event listener details beyond their names.
