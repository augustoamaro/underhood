import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { describeEvent, plain } from "../src/trace/describeEvent";
import type { DomNode, Interaction } from "../src/trace/events";

// React's words say what a box holds, not only where it is (UH-34).
const buttons = (nodes: DomNode[]): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === "button" ? [n] : []),
    ...buttons(n.children),
  ]);
/** Every button clicked, twice over, so state holds new boxes. */
const clicked = (id: string) => {
  const code = examples.find((e) => e.id === id)!.code;
  const done: Interaction[] = [];
  for (let round = 0; round < 2; round++) {
    const page = interpret(code, {
      mode: "react",
      interactions: done,
    }).steps.at(-1)!.state.react!.dom;
    for (const b of buttons(page)) done.push({ kind: "click", target: b.id });
  }
  return interpret(code, { mode: "react", interactions: done }).steps;
};
const reactTypes = new Set(["hook-state", "state-queue"]);

describe("React's words show what a box holds", () => {
  for (const id of ["react-keys", "react-reducer"])
    it(`never says only a heap id in ${id}`, () => {
      const said = clicked(id)
        .filter((s) => reactTypes.has(s.event.type))
        .map((s) => {
          const d = describeEvent(s.event);
          return plain(`${d.title} ${d.detail}`);
        });
      expect(said.length).toBeGreaterThan(0);
      expect(said.filter((t) => /→ #\d+/.test(t))).toEqual([]);
    });
  it("dispatches an action by what it says", () => {
    const dispatch = clicked("react-reducer").find(
      (s) => s.event.type === "state-queue" && s.event.dispatch,
    )!;
    expect(plain(describeEvent(dispatch.event).title)).toContain(
      '{type: "add", text: "bread"}',
    );
  });
});
