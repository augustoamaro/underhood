import {
  isFunctionValue,
  isReference,
  previewValue,
  type HeapObject,
  type RenderCause,
  type TraceStep,
  type TreeNode,
  type Value,
} from "./events";
import type { Phase } from "./phases";
import { cycleOf } from "./railStops";

/**
 * What happened to a component in the commit the step shows:
 * - mount: it rendered for the first time;
 * - state: its own state asked for the render;
 * - props: its parent rendered and passed it something new;
 * - same: it rendered, and nothing it gets was new;
 * - skipped: memo kept its last result, without calling it;
 * - idle: React did not call it;
 * - waiting: its state asked, and React has not got to it yet.
 */
export type MapStatus =
  "mount" | "state" | "props" | "same" | "skipped" | "idle" | "waiting";

export type MapEntry = {
  status: MapStatus;
  /** Its place in the order React went through the components. */
  order?: number;
  /** React is at it in this very step. */
  now?: boolean;
  cause?: RenderCause;
  /** Its state was set to what it already held: before rendering (early)
      or after, keeping what is below it (late). */
  bailout?: "early" | "late";
};

export type ComponentMap = {
  /** False before the first render. */
  active: boolean;
  /** The components to draw. While React renders, a component it has not
      got to again stays where the last commit left it. */
  tree: TreeNode[];
  /** React is still going through the components of this commit. */
  rendering: boolean;
  entries: Map<string, MapEntry>;
  /** Each component as the commit before left it: what "before" means. */
  before: Map<string, TreeNode>;
  heapBefore: HeapObject[];
  heap: HeapObject[];
  /** In a commit with one batch of updates for one component, how many. */
  waiting?: number;
};

const byId = (nodes: TreeNode[], into = new Map<string, TreeNode>()) => {
  for (const node of nodes) {
    into.set(node.id, node);
    byId(node.children, into);
  }
  return into;
};
export const inside = (node: TreeNode): number =>
  node.children.reduce((n, child) => n + 1 + inside(child), 0);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const statusOf = (cause: RenderCause): MapStatus =>
  cause.kind === "mount"
    ? "mount"
    : cause.kind === "state"
      ? "state"
      : cause.kind === "memo-skip"
        ? "skipped"
        : cause.changed.length
          ? "props"
          : "same";

/**
 * The map of the commit the step at `index` belongs to: which components
 * React called, in what order, and why; which it skipped, and which it left
 * alone. While the page waits, the last commit stays on the map.
 */
export function componentMap(
  steps: TraceStep[],
  phases: (Phase | undefined)[],
  index: number,
): ComponentMap {
  const heap = steps[index]?.state.heap ?? [];
  const cycle = cycleOf(phases, index);
  if (!cycle)
    return {
      active: false,
      tree: steps[index]?.state.react?.tree ?? [],
      rendering: false,
      entries: new Map(),
      before: new Map(),
      heapBefore: [],
      heap,
    };
  const { start, end, live } = cycle;
  const was = steps[start - 1]?.state;
  const entries = new Map<string, MapEntry>();
  let order = 0;
  let waiting: number | undefined;
  for (let i = start; i <= end; i++) {
    const e = steps[i].event;
    if (e.type === "batch") {
      waiting = e.components.length === 1 ? e.updates : undefined;
      for (const c of e.components)
        if (!entries.has(c.id)) entries.set(c.id, { status: "waiting" });
    } else if (e.type === "render" || e.type === "render-skip") {
      entries.set(e.instanceId, {
        status: statusOf(e.cause),
        cause: e.cause,
        order: ++order,
      });
    } else if (e.type === "render-bailout") {
      const entry = entries.get(e.instanceId);
      entries.set(
        e.instanceId,
        e.early
          ? { status: "idle", bailout: "early" }
          : { ...entry, status: "same", bailout: "late" },
      );
    }
  }
  const now = steps[index]?.event;
  if (
    live &&
    (now?.type === "render" ||
      now?.type === "render-skip" ||
      now?.type === "render-bailout")
  )
    entries.get(now.instanceId)!.now = true;
  const rendering =
    live &&
    (phases[index] === "trigger" ||
      phases[index] === "queue" ||
      phases[index] === "render");
  const before = byId(was?.react?.tree ?? []);
  const tree = steps[index].state.react?.tree ?? [];
  return {
    active: true,
    tree: rendering ? withWaiting(tree, was?.react?.tree ?? [], before) : tree,
    rendering,
    entries,
    before,
    heapBefore: was?.heap ?? [],
    heap,
    waiting,
  };
}

/**
 * A component starts its render with no children: they come back one by one
 * as React renders them. Until then, the ones it had stay in the drawing, as
 * the last commit left them.
 */
function withWaiting(
  now: TreeNode[],
  was: TreeNode[],
  before: Map<string, TreeNode>,
): TreeNode[] {
  const here = new Set(now.map((n) => n.id));
  return [
    ...now.map((n) => ({
      ...n,
      children: withWaiting(
        n.children,
        before.get(n.id)?.children ?? [],
        before,
      ),
    })),
    ...was.filter((n) => !here.has(n.id)),
  ];
}

/** A value as the map and the lens show it: a function by which one it is,
    since a new one with the same code is still a new one. */
/** A component's key on the map: the first plain value it is given. */
export const keyOf = (node: TreeNode) => {
  const prop = node.props.find(
    (p) =>
      p.name !== "children" &&
      (typeof p.value === "string" || typeof p.value === "number"),
  );
  return prop === undefined ? undefined : String(prop.value);
};
export function valueText(value: Value, heap: HeapObject[]): string {
  if (isFunctionValue(value)) return `ƒ #${value.id.replace(/\D+/g, "")}`;
  return previewValue(value, heap);
}
const same = (a: Value | undefined, b: Value | undefined) =>
  isFunctionValue(a!) && isFunctionValue(b!)
    ? a.id === b.id
    : isReference(a!) && isReference(b!)
      ? a.id === b.id
      : Object.is(a, b);

export type LensRow = {
  kind: "prop" | "state";
  name: string;
  /** Absent on a first render. */
  before?: string;
  after: string;
  changed: boolean;
  /** A new function or box whose contents read the same as the old one. */
  lookalike?: boolean;
};

/** Its props and its state, as the last commit left them and as they are. */
export function lensRows(node: TreeNode, map: ComponentMap): LensRow[] {
  const was = map.before.get(node.id);
  const row = (
    kind: LensRow["kind"],
    name: string,
    then: Value | undefined,
    now: Value,
    known: boolean,
  ): LensRow => {
    const after = valueText(now, map.heap);
    if (!known) return { kind, name, after, changed: false };
    const before =
      then === undefined ? "undefined" : valueText(then, map.heapBefore);
    const changed = !same(then, now);
    return {
      kind,
      name,
      before,
      after,
      changed,
      ...(changed &&
      (isFunctionValue(now) || isReference(now)) &&
      previewValue(then as Value, map.heapBefore) ===
        previewValue(now, map.heap)
        ? { lookalike: true }
        : {}),
    };
  };
  return [
    ...node.props
      .filter((p) => p.name !== "children")
      .map((p) =>
        row(
          "prop",
          p.name,
          was?.props.find((q) => q.name === p.name)?.value,
          p.value,
          !!was,
        ),
      ),
    ...node.hooks.flatMap((h, i) =>
      h.kind === "state" || h.kind === "reducer"
        ? [
            row(
              "state",
              h.name ?? `hook ${i + 1}`,
              was?.hooks[i]?.value,
              h.value,
              !!was,
            ),
          ]
        : [],
    ),
  ];
}

const changes = (rows: LensRow[], kind: LensRow["kind"]) =>
  rows
    .filter((r) => r.kind === kind && r.changed)
    .map((r) => `${r.name} ${r.before} → ${r.after}`)
    .join(" · ");

/** The few words a box carries: why it rendered, or why not. */
export function boxReason(
  node: TreeNode,
  entry: MapEntry | undefined,
  map: ComponentMap,
): string | undefined {
  if (!entry) return undefined;
  const rows = () => lensRows(node, map);
  switch (entry.status) {
    case "mount":
      return "first render";
    case "state":
      return (
        changes(rows(), "state") ||
        (entry.cause?.kind === "state"
          ? entry.cause.asked.map((a) => a.call).join(", ")
          : undefined)
      );
    case "props":
      return (
        changes(rows(), "prop") ||
        (entry.cause?.kind === "parent"
          ? entry.cause.changed.map((c) => c.name).join(", ")
          : undefined)
      );
    case "same":
      return entry.bailout === "late" ? "same state" : "nothing new";
    case "skipped": {
      const n = inside(node);
      return n ? `skipped · ${n} inside not called` : "skipped by memo";
    }
    case "waiting":
      return map.waiting
        ? `${plural(map.waiting, "update")} waiting`
        : "update waiting";
    case "idle":
      return entry.bailout === "early" ? "same value" : undefined;
  }
}

export type Lens = {
  /** The learner's question about the box. */
  question: string;
  /** The answer in two words. */
  answer: string;
  status: MapStatus;
  /** Why, in a sentence or two; inline code in backticks. */
  sentence: string;
  rows: LensRow[];
};

const pathTo = (nodes: TreeNode[], id: string): TreeNode[] | undefined => {
  for (const node of nodes) {
    if (node.id === id) return [node];
    const below = pathTo(node.children, id);
    if (below) return [node, ...below];
  }
};

/** Why the component with `id` rendered in the commit the map shows, or why
    it did not. */
export function lensFor(
  tree: TreeNode[],
  id: string,
  map: ComponentMap,
): Lens | undefined {
  const path = pathTo(tree, id);
  if (!path) return undefined;
  const node = path.at(-1)!;
  const parent = path.at(-2);
  const entry = map.entries.get(id);
  const status = entry?.status ?? "idle";
  const rows = lensRows(node, map);
  const name = `\`${node.name}\``;
  const from = parent ? `Its parent, \`${parent.name}\`,` : "`render()`";
  const lens = (question: string, answer: string, sentence: string): Lens => ({
    question,
    answer,
    status,
    sentence,
    rows,
  });
  switch (status) {
    case "mount":
      return lens(
        `Why did ${node.name} render?`,
        "First render",
        "It is new on the page: React calls it for the first time, to learn what it shows.",
      );
    case "state": {
      const cause = entry!.cause;
      const asked =
        cause?.kind === "state"
          ? cause.asked.map((a) => `\`${a.call}\``).join(" and ")
          : "";
      return lens(
        `Why did ${node.name} render?`,
        "Own state",
        cause?.kind === "state" && cause.parent
          ? `Its own state changed (${asked}), and its parent, \`${cause.parent}\`, rendered too. React calls it once for both.`
          : `Its own state changed: ${asked} asked for it.`,
      );
    }
    case "props": {
      const changed = rows.filter((r) => r.kind === "prop" && r.changed);
      const first = changed[0];
      const said =
        changed.length === 1 && first
          ? `${from} passed a new \`${first.name}\`: \`${first.before}\` became \`${first.after}\`.`
          : `${from} passed new props: ${changed.map((r) => `\`${r.name}\``).join(", ")}.`;
      const look = changed.find((r) => r.lookalike);
      return lens(
        `Why did ${node.name} render?`,
        "New props",
        look
          ? `${said} ${
              look.after.startsWith("ƒ")
                ? "A new function is a new prop, even when it does the same thing."
                : "A new box is a new prop, even with the same contents."
            }`
          : said,
      );
    }
    case "same":
      return lens(
        `Why did ${node.name} render?`,
        "Nothing new",
        entry!.bailout === "late"
          ? "Its state was set to the value it already held. React called it, found nothing new, and kept what is below it."
          : `${from} rendered, so React called ${name} too, with the same props as last time. Nothing it gets is new.`,
      );
    case "skipped": {
      const n = inside(node);
      return lens(
        `Why was ${node.name} skipped?`,
        "Skipped by memo",
        `It is wrapped in \`memo\`, and its props are the same as last time, so React kept its last result without calling it.${
          n
            ? ` The ${n === 1 ? "one" : n} inside ${n === 1 ? "was" : "were"} not called either.`
            : ""
        }`,
      );
    }
    case "waiting":
      return lens(
        `Why will ${node.name} render?`,
        "Own state",
        "Its own state changed, so it renders in this pass. React hasn't got here yet.",
      );
    case "idle": {
      if (map.rendering && !entry)
        return lens(
          `Why didn't ${node.name} render?`,
          "Not yet",
          "React hasn't got here yet.",
        );
      if (entry?.bailout === "early")
        return lens(
          `Why didn't ${node.name} render?`,
          "Not called",
          "Its state was set to the value it already held, so React did not call it.",
        );
      const skipped = path
        .slice(0, -1)
        .reverse()
        .find((n) => map.entries.get(n.id)?.status === "skipped");
      if (skipped)
        return lens(
          `Why didn't ${node.name} render?`,
          "Not called",
          `It is inside \`${skipped.name}\`, which \`memo\` skipped: React did not go in.`,
        );
      const kept = path
        .slice(0, -1)
        .reverse()
        .find((n) => map.entries.get(n.id)?.bailout === "late");
      if (kept)
        return lens(
          `Why didn't ${node.name} render?`,
          "Not called",
          `It is inside \`${kept.name}\`, which rendered with the same state: React kept everything below it.`,
        );
      return lens(
        `Why didn't ${node.name} render?`,
        "Not called",
        "Nothing asked it to: its own state did not change, and no component above it rendered.",
      );
    }
  }
}
