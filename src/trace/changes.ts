import {
  entryLabel,
  formatValue,
  isCollection,
  isFunctionValue,
  isReference,
  type RuntimeState,
  type Value,
} from "./events";

export type Change = { kind: "created" | "changed" | "removed"; text: string };

const same = (a: Value, b: Value) =>
  (isFunctionValue(a) && isFunctionValue(b)) ||
  (isReference(a) && isReference(b))
    ? a.id === b.id
    : Object.is(a, b);

/**
 * The difference between two states, in a learner's words. A step can move
 * values around without changing anything; then there is nothing to say.
 */
export function describeChanges(
  before: RuntimeState,
  after: RuntimeState,
): Change[] {
  const variables = (state: RuntimeState) =>
    new Map(state.contexts.flatMap((c) => c.variables).map((v) => [v.id, v]));
  const was = variables(before),
    now = variables(after);
  const changes: Change[] = [];
  const frames = new Set(before.stack.map((f) => f.id));
  for (const frame of after.stack)
    if (!frames.has(frame.id))
      changes.push({ kind: "created", text: `stack + ${frame.label}` });
  for (const [id, variable] of now) {
    const old = was.get(id);
    if (!old)
      changes.push({
        kind: "created",
        text: `${variable.name} = ${formatValue(variable.value)}`,
      });
    else if (!same(old.value, variable.value))
      changes.push({
        kind: "changed",
        text: `${variable.name}: ${formatValue(old.value)} → ${formatValue(variable.value)}`,
      });
  }
  const released = [...was.values()].filter((v) => !now.has(v.id));
  if (released.length)
    changes.push({
      kind: "removed",
      text: `${released.map((v) => v.name).join(", ")} released`,
    });
  const remaining = new Set(after.stack.map((f) => f.id));
  for (const frame of before.stack)
    if (!remaining.has(frame.id))
      changes.push({ kind: "removed", text: `stack − ${frame.label}` });
  const boxes = new Map(before.heap.map((o) => [o.id, o]));
  for (const object of after.heap) {
    const old = boxes.get(object.id);
    boxes.delete(object.id);
    if (!old) {
      changes.push({
        kind: "created",
        text: `heap + ${object.id} ${formatValue({ kind: "ref", id: object.id }, after.heap)}`,
      });
      continue;
    }
    if (old === object) continue; // shared copy: untouched
    const previous = new Map(old.entries.map((e) => [e.key, e.value]));
    // A map entry or a set value has no position: `#3 entry "a"`.
    const name = (key: string) =>
      entryLabel(
        object.id,
        key,
        isCollection(object.type) ? object.type : undefined,
      );
    const kept = new Set(object.entries.map((e) => e.key));
    for (const key of previous.keys())
      if (!kept.has(key))
        changes.push({ kind: "removed", text: `${name(key)} removed` });
    for (const entry of object.entries)
      if (!previous.has(entry.key))
        changes.push({
          kind: "created",
          text: `${name(entry.key)} = ${formatValue(entry.value)}`,
        });
      else if (!same(previous.get(entry.key), entry.value))
        changes.push({
          kind: "changed",
          text: `${name(entry.key)}: ${formatValue(previous.get(entry.key))} → ${formatValue(entry.value)}`,
        });
  }
  if (boxes.size)
    changes.push({
      kind: "removed",
      text: `${[...boxes.keys()].join(", ")} unreachable, released`,
    });
  for (const entry of after.console.slice(before.console.length))
    changes.push({
      kind: "created",
      text: `console + ${entry.values.map((v, i) => entry.previews?.[i] ?? formatValue(v)).join(" ") || "empty line"}`,
    });
  return changes;
}
