import type { TraceStep, TreeNode } from "./events";

/**
 * One of React's ideas: its name, what it means in one line, and the test
 * that finds a step where it happens. The help dialog reads the same list.
 */
export type ReactIdea = {
  id: string;
  name: string;
  definition: string;
  happens: (step: TraceStep) => boolean;
};

const find = (nodes: TreeNode[], id: string): TreeNode | undefined => {
  for (const node of nodes) {
    if (node.id === id) return node;
    const inner = find(node.children, id);
    if (inner) return inner;
  }
};

/** In the order one click meets them, from the setter to the page. */
export const REACT_IDEAS: ReactIdea[] = [
  {
    id: "trigger",
    name: "Triggering a render",
    definition:
      "A setter asks React for another render. The variable does not change yet.",
    happens: ({ event: e }) => e.type === "state-queue" && !e.same,
  },
  {
    id: "batching",
    name: "Batching",
    definition: "Updates asked in one handler become one render.",
    happens: ({ event: e }) => e.type === "batch" && e.updates > 1,
  },
  {
    id: "rendering",
    name: "Rendering",
    definition:
      "React calls a component. It returns JSX: a description of the page, not yet the page.",
    happens: ({ event: e }) => e.type === "render",
  },
  {
    id: "props",
    name: "Props",
    definition:
      "What a parent passes to a component, as arguments to a function. The component only reads them.",
    happens: ({ event: e, state }) =>
      e.type === "render" &&
      ((e.cause.kind === "parent" && e.cause.changed.length > 0) ||
        !!find(state.react?.tree ?? [], e.instanceId)?.props.some(
          (p) => p.name !== "children",
        )),
  },
  {
    id: "slots",
    name: "Hooks are slots",
    definition:
      "React keeps a component's hooks in a list and tells them apart by call order.",
    happens: ({ event: e }) =>
      e.type === "hook-state" || e.type === "effect-run",
  },
  {
    id: "useState",
    name: "useState",
    definition:
      "A value React keeps between renders. Setting it asks for another render.",
    happens: ({ event: e }) => e.type === "hook-state" && !e.hook,
  },
  {
    id: "useReducer",
    name: "useReducer",
    definition:
      "State changed by actions: the reducer works out the next state from the last one.",
    happens: ({ event: e }) => e.type === "hook-state" && e.hook === "reducer",
  },
  {
    id: "useRef",
    name: "useRef",
    definition:
      "A box, { current }, that is the same on every render. Writing to it asks for no render.",
    happens: ({ event: e }) => e.type === "hook-state" && e.hook === "ref",
  },
  {
    id: "useMemo",
    name: "useMemo",
    definition: "A value worked out again only when a dependency changed.",
    happens: ({ event: e }) => e.type === "hook-state" && e.hook === "memo",
  },
  {
    id: "useCallback",
    name: "useCallback",
    definition:
      "The same function on every render, until a dependency changes.",
    happens: ({ event: e }) => e.type === "hook-state" && e.hook === "callback",
  },
  {
    id: "cascade",
    name: "Re-render cascade",
    definition:
      "When a component renders, the ones inside it render too, even with nothing new.",
    happens: ({ event: e }) =>
      e.type === "render" &&
      e.cause.kind === "parent" &&
      e.cause.changed.length === 0,
  },
  {
    id: "local",
    name: "Local state",
    definition:
      "Setting state renders the component that holds it and what is inside it, not the whole page.",
    happens: ({ event: e, state }) =>
      e.type === "render" &&
      e.cause.kind === "state" &&
      !e.cause.parent &&
      !(state.react?.tree ?? []).some((root) => root.id === e.instanceId),
  },
  {
    id: "memo",
    name: "memo",
    definition:
      "A component wrapped in memo is skipped when its props are the same as last time.",
    happens: ({ event: e }) => e.type === "render-skip",
  },
  {
    id: "bailout",
    name: "Bail-out",
    definition:
      "State set to what it already holds: React keeps what it had below.",
    happens: ({ event: e }) => e.type === "render-bailout",
  },
  {
    id: "reconciliation",
    name: "Reconciliation",
    definition:
      "React compares the new description with the last one, to find what differs.",
    happens: ({ event: e }) => e.type === "compare" && !e.first,
  },
  {
    id: "keys",
    name: "Keys",
    definition:
      "A name for each item of a list. When the list changes order, React tells who is who by it.",
    happens: ({ event: e }) => e.type === "dom-move",
  },
  {
    id: "commit",
    name: "Commit",
    definition:
      "Only after every render does the page change, and only where it differs.",
    happens: ({ event: e }) =>
      e.type === "dom-create" ||
      e.type === "dom-text" ||
      e.type === "dom-attribute" ||
      e.type === "dom-move" ||
      e.type === "dom-remove",
  },
  {
    id: "useEffect",
    name: "useEffect",
    definition:
      "Code that runs after the commit, again only when a dependency changed.",
    happens: ({ event: e }) => e.type === "effect-run",
  },
  {
    id: "cleanup",
    name: "Cleanup",
    definition:
      "What an effect returned runs before the effect runs again, or when its component leaves.",
    happens: ({ event: e }) => e.type === "effect-cleanup",
  },
];

/** The first step where each idea happens, once per trace. An idea the
    program never shows is not in it. */
export function ideaSteps(steps: TraceStep[]): Map<string, number> {
  const first = new Map<string, number>();
  steps.forEach((step, i) => {
    for (const idea of REACT_IDEAS)
      if (!first.has(idea.id) && idea.happens(step)) first.set(idea.id, i);
  });
  return first;
}

/**
 * The ideas the program shows, in the list's order: lit when the trace has
 * reached them, and the one that lit last, whose definition is shown.
 */
export function ideasAt(first: Map<string, number>, index: number) {
  const shown = REACT_IDEAS.filter((idea) => first.has(idea.id)).map(
    (idea) => ({ idea, lit: first.get(idea.id)! <= index }),
  );
  let latest: ReactIdea | undefined;
  let at = -1;
  for (const { idea, lit } of shown) {
    const step = first.get(idea.id)!;
    if (lit && step >= at) {
      latest = idea;
      at = step;
    }
  }
  return { shown, latest, lit: shown.filter((s) => s.lit).length };
}
