import { describeEvent } from "./describeEvent";
import { isReference, type ExecutionEvent, type RuntimeState } from "./events";

/**
 * What a step's own words name: the variables written as code in its title
 * and explanation, the boxes it calls by `#id` with the variables that reach
 * them, and the boxes the named variables reach. Focus path fades the cards a step does not touch; these
 * stay readable, because the sentence is about them.
 */
export function citedBy(
  event: ExecutionEvent | undefined,
  state: RuntimeState,
): { names: Set<string>; refs: Set<string> } {
  const names = new Set<string>();
  const refs = new Set<string>();
  if (!event) return { names, refs };
  const said = describeEvent(event);
  const text = `${said.title} ${said.detail}`;
  const variables = new Map(
    state.contexts.flatMap((context) =>
      context.variables.map((v) => [v.name, v.value] as const),
    ),
  );
  for (const [, code] of text.matchAll(/`([^`]+)`/g))
    for (const [word] of code.matchAll(/[A-Za-z_$][\w$]*/g))
      if (variables.has(word)) names.add(word);
  // A box the step names brings the variables that reach it: "every
  // variable that holds a reference to it" is about them.
  const boxes = new Set(state.heap.map((object) => object.id));
  for (const [id] of text.matchAll(/#\d+/g)) if (boxes.has(id)) refs.add(id);
  for (const [name, value] of variables)
    if (isReference(value) && refs.has(value.id)) names.add(name);
  for (const name of names) {
    const value = variables.get(name)!;
    if (isReference(value)) refs.add(value.id);
  }
  return { names, refs };
}
