"use client";
import { version } from "../../package.json";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";

const groups: { title: string; rows: [string, string][] }[] = [
  {
    title: "Running a program",
    rows: [
      ["Step", "Runs exactly one action. A line of code is often several."],
      ["Line", "Runs the rest of the line at once, calls included. Shift + →."],
      ["Play", "Steps for you, waiting for each value to arrive."],
      ["Back", "Goes back. Memory, stack, heap and console go back too."],
      [
        "Breakpoint",
        "Click a line number. Play stops when execution arrives there, and Next stop runs straight to it.",
      ],
      ["Reset", "Beside the example. Starts the run over from the top."],
      ["Predict", "Asks what a step will produce before it runs."],
      [
        "Edit",
        "The pencil on the code card. Nothing you type leaves this tab.",
      ],
    ],
  },
  {
    title: "Reading the screen",
    rows: [
      [
        "Code",
        "Marks the exact code a step is about, then shows what it became.",
      ],
      [
        "Memory",
        "Every scope and its variables. A finished scope that a function still remembers stays, dashed.",
      ],
      [
        "Heap",
        "Arrays and objects. Variables hold arrows to them, not copies.",
      ],
      ["Expression lab", "Values come together and the result appears."],
      ["Call stack", "One frame per call in progress. Last in, first out."],
      ["Console", "What the program printed."],
    ],
  },
  {
    title: "Finding your way",
    rows: [
      ["A value", "Click it in memory to see the steps that produced it."],
      ["Timeline", "Every mark is a step. Click one to go there."],
      ["Focus path", "Fades the cards that are not part of the current step."],
      [
        "Event loop",
        "What is waiting: microtasks first, then timers with their times.",
      ],
      [
        "Canvas",
        "Scroll to zoom, drag the background to pan, drag cards by their title.",
      ],
      [
        "Show card",
        "Choose a readable card, or Overview to see the whole scene. More canvas controls holds Follow and Reset positions. Follow keeps both ends visible during a transfer, then brings the destination closer to read.",
      ],
      [
        "Small screens",
        "Open More actions for sharing and help. Tap the step summary to show its explanation and timeline.",
      ],
    ],
  },
];

/** The cards only React mode has, read as the others are. */
const reactCards: [string, string][] = [
  [
    "Components",
    "Each component that rendered, with its props and hooks. It counts renders and says why the last one happened: mount, its own state, new props, only its parent, or skipped by memo.",
  ],
  ["Browser", "The page as the user sees it. Click and type here."],
  [
    "DOM",
    "The page as a tree of nodes. It marks what the last commit touched.",
  ],
];

/** React's words, each said once, in the order a render meets them. */
const reactWords: [string, string][] = [
  [
    "Component",
    "A function React calls. It returns JSX: a description of the page, not yet the page.",
  ],
  [
    "Props",
    "What a parent passes to a component, as arguments to a function. The component only reads them.",
  ],
  [
    "Hook",
    "A function whose name starts with use, like useState. React keeps a component's hooks in a list and tells them apart by call order.",
  ],
  [
    "State",
    "A value React keeps between renders. Setting it never changes the variable; it asks for another render.",
  ],
  [
    "Commit",
    "Every component renders first. Only then the commit changes the page, touching only what differs.",
  ],
  ["Effect", "Code that runs after the commit, not during the render."],
  [
    "Dependencies",
    "The array after an effect, useMemo or useCallback. When none of its values changed, React skips the work.",
  ],
  [
    "Key",
    "A name for each item of a list. When the list changes order, React tells who is who by it.",
  ],
  [
    "Your turn",
    "When nothing is left to do, the page waits. Click or type in the Browser card: what you did reaches the handler and becomes the next steps. Text inputs send target.value, checkboxes target.checked.",
  ],
  [
    "React steps",
    "While it is pressed, Step and Back stop only where React does something: a click, a request for a render, a render, a hook, a commit, an effect. The step says how many JavaScript steps it went past; Show opens them.",
  ],
  [
    "Replay",
    "Back and Replay repeat what you did. A run records up to 60 interactions; Reset starts a fresh one, and Share opens the program from the beginning.",
  ],
];

/** What each card is, seen as a data structure. */
const structures: [string, string][] = [
  [
    "Stack",
    "The call stack. A call goes on top and its caller waits below; the last one in is the first to finish.",
  ],
  [
    "Queue",
    "The microtasks. They leave in the order they came: first in, first out.",
  ],
  [
    "Priority queue",
    "The timers. The one due earliest goes first, whatever order they were set in.",
  ],
  [
    "Graph",
    "The heap. Variables and boxes point to boxes; a box nothing can reach any more is collected.",
  ],
  [
    "Hash table",
    "A Map or a Set. An entry is found by its key in one step, without walking the others.",
  ],
  [
    "Chain",
    "The scopes in Memory. A name is looked up in its own scope, then in the one around it, out to Global.",
  ],
];
const reactStructures: [string, string][] = [
  [
    "Tree",
    "The Components card and the DOM. A component renders its children, and every node holds its own.",
  ],
  [
    "List",
    "A component's hooks. React tells them apart by call order alone, which is why a hook cannot sit inside an if.",
  ],
];

export function HelpDialog({
  open,
  onClose,
  mode = "js",
}: {
  open: boolean;
  onClose: () => void;
  mode?: "js" | "react";
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog
      className="sheet-dialog shortcuts-dialog help-dialog"
      ref={dialog}
      aria-labelledby="help-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="shortcuts-sheet">
        <header>
          <h2 id="help-title">How it works</h2>
          <button
            className="icon-button"
            aria-label="Close guide"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </header>
        <p className="help-lead">
          JavaScript does more than move from line to line. Underhood slows it
          down into actions you can see: a value is read, travels, and lands.
        </p>
        {[
          ...groups.map((group) =>
            mode === "react" && group.title === "Reading the screen"
              ? { ...group, rows: [...group.rows, ...reactCards] }
              : group,
          ),
          ...(mode === "react"
            ? [{ title: "React mode", rows: reactWords }]
            : []),
          {
            title: "The structures underneath",
            rows:
              mode === "react"
                ? [...structures, ...reactStructures]
                : structures,
          },
        ].map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <dl className="help-rows">
              {group.rows.map(([term, meaning]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{meaning}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        {mode === "react" && (
          <section>
            <h3>What React mode understands</h3>
            <p className="help-scope">
              Components, props and children, fragments, conditionals, lists
              with key, useState (and useState(() =&gt; value)), useEffect,
              useRef (a box, or ref=&#123;…&#125; to reach a node and focus it),
              useReducer, React.memo, useMemo, useCallback, custom hooks,
              React.useState, onClick, onChange and onSubmit (with
              e.preventDefault()), controlled inputs, selects and textareas,
              style objects and &#123;...props&#125;. Disabled inputs do not
              accept changes. Not here yet: context, other events, class
              components. This is a model of React, without concurrent rendering
              or StrictMode&apos;s double render.
            </p>
          </section>
        )}
        <section>
          <h3>What it understands</h3>
          <p className="help-scope">
            let, const, var, primitive values, arrays and objects with their
            methods, this, destructuring and spread, arithmetic, comparisons, if
            / else, switch, the ? : operator, the comma, while, do…while, for,
            for…of, for…in, delete, in, optional chaining (?.), JSON, Map and
            Set, classes (new, methods, extends, super, instanceof), errors as
            objects (TypeError, ReferenceError, RangeError, SyntaxError), break,
            continue, throw, try / catch / finally, setTimeout and setInterval,
            promises, async / await and the event loop, functions (declarations,
            expressions and arrows), default and rest parameters, functions as
            values, closures, console.log, error, warn and info, the everyday
            methods of text and numbers, Math, Number(), String(), parseInt(),
            prompt(), confirm(), alert() and template strings. Basic TypeScript
            annotations are accepted and ignored. Generators and for await are
            not here yet.
          </p>
        </section>
        <p className="help-version">Underhood {version}</p>
      </div>
    </dialog>
  );
}
