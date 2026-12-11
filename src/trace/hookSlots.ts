import type { HookKind, TraceStep, TreeNode, Value } from "./events";
import { componentMap, keyOf, valueText } from "./componentMap";
import type { Phase } from "./phases";
import { cycleOf } from "./railStops";

/**
 * What happened to a hook's slot in the commit the step shows:
 * - new: the component's first render made it;
 * - queued: a setter asked for a value, and the render has not read it yet;
 * - updated: the render read the value the setter asked for;
 * - same: the render read it, and it was what it held;
 * - kept: useMemo, useCallback or useEffect found the same dependencies;
 * - recomputed: they changed (or there are none), so it worked again;
 * - scheduled: an effect will run once the page is up to date;
 * - running: the effect runs in this step;
 * - ran: it has run, and how many times;
 * - idle: nothing happened to it in this commit.
 */
export type SlotStatus =
  | "new"
  | "queued"
  | "updated"
  | "same"
  | "kept"
  | "recomputed"
  | "scheduled"
  | "running"
  | "ran"
  | "idle";

export type HookSlot = {
  /** Its place in the component's list of hooks, from 1. */
  number: number;
  kind: HookKind;
  /** The variable its value goes into. */
  name?: string;
  /** What it holds: `0 → 1` when the render changed it. */
  value: string;
  status: SlotStatus;
  /** What happened, in a few words: `queued: count + 1`. */
  note: string;
  /** The step is about this very slot. */
  now: boolean;
  /** Which one it shows, when the component is on the page more than once. */
  who?: string;
};

const flat = (nodes: TreeNode[]): TreeNode[] =>
  nodes.flatMap((n) => [n, ...flat(n.children)]);
const same = (a: Value, b: Value) =>
  typeof a === "object" && a !== null && typeof b === "object" && b !== null
    ? "id" in a && "id" in b && a.id === b.id
    : Object.is(a, b);

/**
 * The slot under each hook call in the code, by line: for the component the
 * step is about, or the one the learner opened on the map, or the last one
 * of its kind React went through.
 */
export function hookSlots(
  steps: TraceStep[],
  phases: (Phase | undefined)[],
  index: number,
  focus?: string | null,
): Map<number, HookSlot> {
  const slots = new Map<number, HookSlot>();
  const map = componentMap(steps, phases, index);
  if (!map.active) return slots;
  const cycle = cycleOf(phases, index)!;
  const heap = map.heap;
  const text = (value: Value) => valueText(value, heap);
  const event = steps[index].event;
  // What each component's hooks did in this commit, step by step.
  type Activity = {
    queued: string[];
    same?: boolean;
    read?: { value: Value; first: boolean; kept?: true; every?: true };
    runs: number;
  };
  const activity = new Map<string, Activity>();
  const of = (id: string, i: number) => {
    const key = `${id}:${i}`;
    let a = activity.get(key);
    if (!a) activity.set(key, (a = { queued: [], runs: 0 }));
    return a;
  };
  // The last component of each kind something happened to, and the order.
  const touched = new Map<string, number>();
  let at = 0;
  // The component whose render is under way, and those whose render is
  // over: only then is it known which effects it asked for.
  let renderingId: string | undefined;
  const done = new Set<string>();
  // The effect whose body, or whose cleanup, runs in this step.
  let running: string | undefined;
  let cleaning: string | undefined;
  for (let i = cycle.start; i <= index && i <= cycle.end; i++) {
    const e = steps[i].event;
    if (
      e.type === "render" ||
      e.type === "render-skip" ||
      e.type === "compare" ||
      e.type === "batch"
    ) {
      if (renderingId) done.add(renderingId);
      renderingId = e.type === "render" ? e.instanceId : undefined;
    }
    if (e.type === "render-bailout") done.add(e.instanceId);
    if (
      e.type === "batch" ||
      e.type === "render" ||
      e.type === "compare" ||
      e.type === "wait-interaction" ||
      e.type === "complete"
    )
      running = cleaning = undefined;
    if (e.type === "state-queue") {
      const a = of(e.instanceId, e.index);
      if (e.same) a.same = true;
      else a.queued.push(e.code ?? text(e.value));
      touched.set(e.instanceId, ++at);
    } else if (e.type === "hook-state") {
      of(e.instanceId, e.index).read = {
        value: e.value,
        first: e.first,
        kept: e.kept,
        every: e.everyRender,
      };
      touched.set(e.instanceId, ++at);
    } else if (e.type === "render" || e.type === "render-skip") {
      touched.set(e.instanceId, ++at);
    } else if (e.type === "effect-run") {
      of(e.instanceId, e.index).runs++;
      running = `${e.instanceId}:${e.index}`;
      cleaning = undefined;
      touched.set(e.instanceId, ++at);
    } else if (e.type === "effect-cleanup") {
      cleaning = `${e.instanceId}:${e.index}`;
      running = undefined;
      touched.set(e.instanceId, ++at);
    }
  }
  if (!cycle.live) running = cleaning = undefined;
  // An effect's runs since the program started, to count them.
  const ran = new Map<string, number>();
  for (let i = 0; i <= index; i++) {
    const e = steps[i].event;
    if (e.type === "effect-run") {
      const key = `${e.instanceId}:${e.index}`;
      ran.set(key, (ran.get(key) ?? 0) + 1);
    }
  }
  const nowId =
    "instanceId" in event && typeof event.instanceId === "string"
      ? event.instanceId
      : undefined;
  const all = flat(map.tree);
  // The components of one kind share their hook lines: pick one to show.
  const kinds = new Map<string, TreeNode[]>();
  for (const node of all) {
    const list = kinds.get(node.name) ?? [];
    list.push(node);
    kinds.set(node.name, list);
  }
  for (const list of kinds.values()) {
    const pick =
      list.find((n) => n.id === nowId) ??
      list.find((n) => n.id === focus) ??
      [...list].sort(
        (a, b) => (touched.get(b.id) ?? 0) - (touched.get(a.id) ?? 0),
      )[0];
    const before = map.before.get(pick.id);
    const entry = map.entries.get(pick.id);
    // Its render in this commit is over, so its effects are decided.
    const rendered = done.has(pick.id) && entry?.status !== "idle";
    const who =
      list.length > 1
        ? (keyOf(pick) ?? `${list.indexOf(pick) + 1} of ${list.length}`)
        : undefined;
    pick.hooks.forEach((hook, i) => {
      if (hook.line === undefined) return;
      const key = `${pick.id}:${i}`;
      const a = activity.get(key);
      const was = before?.hooks[i]?.value;
      const slot: HookSlot = {
        number: i + 1,
        kind: hook.kind,
        name: hook.name,
        // An effect's value is its dependency list, as the code wrote it.
        value:
          hook.kind === "effect"
            ? hook.value === "every render"
              ? "no deps"
              : `deps ${String(hook.value)}`
            : text(hook.value),
        status: "idle",
        note: "",
        now:
          (nowId === pick.id && "index" in event && event.index === i) ||
          running === key ||
          cleaning === key,
        who,
      };
      if (hook.kind === "state" || hook.kind === "reducer") {
        if (a?.read) {
          slot.value = text(a.read.value);
          if (a.read.first) {
            slot.status = "new";
            slot.note = "new slot";
          } else if (was !== undefined && !same(was, a.read.value)) {
            slot.status = "updated";
            slot.value = `${text(was)} → ${text(a.read.value)}`;
            slot.note = "slot updated, value read";
          } else {
            slot.status = "same";
            slot.note = "value read, the same";
          }
        } else if (a?.queued.length) {
          slot.status = "queued";
          slot.note = `queued: ${a.queued.join(", then ")}`;
        } else if (a?.same) {
          slot.status = "kept";
          slot.note = "same value: nothing queued";
        }
      } else if (hook.kind === "memo" || hook.kind === "callback") {
        const what = hook.kind === "memo" ? "value" : "function";
        if (a?.read) {
          slot.value = text(a.read.value);
          if (a.read.first) {
            slot.status = "new";
            slot.note =
              hook.kind === "memo" ? "worked out, kept" : "made, kept";
          } else if (a.read.kept) {
            slot.status = "kept";
            slot.note = `deps same → same ${what}`;
          } else {
            slot.status = "recomputed";
            slot.note = a.read.every
              ? `no deps → new ${what} every render`
              : hook.kind === "memo"
                ? "deps changed → recomputed"
                : "deps changed → new function";
          }
        }
      } else if (hook.kind === "effect") {
        const runs = ran.get(key) ?? 0;
        if (cleaning === key) {
          slot.status = "running";
          slot.note = "cleaning up the last run";
        } else if (running === key) {
          slot.status = "running";
          slot.note = "running now";
        } else if (a?.runs) {
          slot.status = "ran";
          slot.note = `ran · ${runs}×`;
        } else if (rendered && hook.due) {
          slot.status = "scheduled";
          slot.note =
            entry?.status === "mount"
              ? "first render → runs after commit"
              : hook.value === "every render"
                ? "no deps → runs after commit"
                : "deps changed → runs after commit";
        } else if (rendered) {
          slot.status = "kept";
          slot.note = "deps same → won't run";
        } else if (runs) {
          slot.note = `ran · ${runs}×`;
        }
      } else if (a?.read?.first) {
        slot.status = "new";
        slot.note = "new box";
      }
      slots.set(hook.line, slot);
    });
  }
  return slots;
}
