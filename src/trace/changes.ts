import {
  formatValue,
  isFunctionValue,
  type RuntimeState,
  type Value,
} from "./events";

export type Change = { kind: "created" | "changed" | "removed"; text: string };

const same = (a: Value, b: Value) =>
  isFunctionValue(a) && isFunctionValue(b) ? a.id === b.id : Object.is(a, b);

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
  for (const entry of after.console.slice(before.console.length))
    changes.push({
      kind: "created",
      text: `console + ${entry.values.map((v) => formatValue(v)).join(" ") || "empty line"}`,
    });
  return changes;
}
