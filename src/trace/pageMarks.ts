import type { DomNode, TraceStep } from "./events";
import type { Phase } from "./phases";
import { cycleEnd, cycleOf } from "./railStops";

/** A place on the page the commit changes. */
export type PageMark = {
  /** The element to outline: a text change marks the element around it. */
  nodeId: string;
  /** What changes there: `"0" → "1"`, `new <li>`, `leaves`. */
  detail: string;
  /** The commit has already made the change; until then it is dashed. */
  landed: boolean;
};
export type PageMarks = {
  marks: PageMark[];
  /** The page's own word on it: not changed yet, or updated. */
  hint?: "not changed yet" | "page updated";
};

const NONE: PageMarks = { marks: [] };

/** Each node's element: itself, or for a text, the element it sits in. */
export function elementOf(dom: DomNode[]): Map<string, string> {
  const into = new Map<string, string>();
  const walk = (nodes: DomNode[], parent?: string) => {
    for (const node of nodes) {
      const element = node.tag === "#text" ? parent : node.id;
      if (element) into.set(node.id, element);
      walk(node.children, element);
    }
  };
  walk(dom);
  return into;
}
/** Each node's parent, by id. */
function parents(dom: DomNode[], into = new Map<string, string>()) {
  for (const node of dom) {
    for (const child of node.children) into.set(child.id, node.id);
    parents(node.children, into);
  }
  return into;
}

/**
 * From Compare on, what the commit of this cycle changes on the page:
 * dashed while React only knows it, solid once the commit has done it.
 * The first render has nothing to compare with, so nothing is marked.
 */
export function pageMarks(
  steps: TraceStep[],
  phases: (Phase | undefined)[],
  index: number,
): PageMarks {
  const cycle = cycleOf(phases, index);
  if (!cycle) return NONE;
  // The whole commit, also what it has still to do.
  const last = cycleEnd(phases, cycle.end);
  let compare = -1;
  for (let i = cycle.start; i <= last; i++)
    if (steps[i].event.type === "compare") {
      compare = i;
      break;
    }
  const event = steps[compare]?.event;
  if (!event || event.type !== "compare" || event.first || index < compare)
    return NONE;
  // The page before the commit knows every node that is there to outline;
  // the page after, every node the commit made.
  const there = elementOf(steps[compare].state.react?.dom ?? []);
  const where = new Map([
    ...there,
    ...elementOf(steps[last].state.react?.dom ?? []),
  ]);
  const up = parents(steps[last].state.react?.dom ?? []);
  const made = new Set<string>();
  // A node made inside one the commit also made is part of it.
  const inNew = (id: string) => {
    for (let at = up.get(id); at; at = up.get(at))
      if (made.has(at)) return true;
    return false;
  };
  const marks = new Map<string, PageMark>();
  for (let i = compare + 1; i <= last; i++) {
    const e = steps[i].event;
    let id: string | undefined;
    let detail: string | undefined;
    if (e.type === "dom-text") {
      id = e.nodeId;
      detail = `${JSON.stringify(e.previous)} → ${JSON.stringify(e.text)}`;
    } else if (e.type === "dom-attribute") {
      id = e.nodeId;
      detail = `${e.name}="${e.value}"`;
    } else if (e.type === "dom-create") {
      made.add(e.nodeId);
      if (inNew(e.nodeId)) continue;
      id = e.nodeId;
      detail =
        e.tag === "#text" ? `new ${JSON.stringify(e.text)}` : `new <${e.tag}>`;
    } else if (e.type === "dom-remove") {
      id = e.nodeId;
      detail = "leaves";
    } else if (e.type === "dom-move") {
      id = e.nodeId;
      detail = "moves";
    } else continue;
    if (e.type !== "dom-create" && inNew(id)) continue;
    const landed = i <= index;
    let element = where.get(id);
    // A node not made yet is not on the page: until it is, the place it
    // goes into carries the mark.
    if (e.type === "dom-create" && !landed && element && !there.has(element))
      for (element = up.get(id); element && !there.has(element);)
        element = up.get(element);
    if (!element) continue;
    const was = marks.get(element);
    marks.set(element, {
      nodeId: element,
      detail: was ? `${was.detail} · ${detail}` : detail,
      landed: was ? was.landed && landed : landed,
    });
  }
  const list = [...marks.values()];
  const all = list.length > 0 && list.every((m) => m.landed);
  return {
    marks: list,
    hint: !list.length
      ? undefined
      : all
        ? "page updated"
        : list.some((m) => m.landed)
          ? undefined
          : "not changed yet",
  };
}
