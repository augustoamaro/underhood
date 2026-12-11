import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import {
  applySubstitutions,
  lineSubstitutions,
} from "../src/trace/substitution";
import type { DomNode, TraceStep } from "../src/trace/events";

// The code card swaps values in, never the names the learner wrote (UH-53).
const lineAt = (code: string, steps: TraceStep[], index: number) => {
  const line = code.split("\n")[steps[index].event.line - 1];
  return applySubstitutions(line, lineSubstitutions(steps, index, true));
};
/** The last step a run spends on a line. */
const lastOn = (steps: TraceStep[], line: number, after = 0) =>
  steps.findLastIndex((s, i) => i >= after && s.event.line === line);

describe("names stay as the learner wrote them", () => {
  it("keeps a name that reaches a box, with the box beside it", () => {
    const code = examples.find((e) => e.id === "reference")!.code;
    const { steps } = interpret(code);
    const write = steps.findIndex((s) => s.event.type === "property-write");
    expect(lineAt(code, steps, write)).toBe("same[2] = 3;");
    expect(lineSubstitutions(steps, write, true)).toContainEqual({
      start: 0,
      end: 4,
      text: "#1",
      keep: true,
    });
  });
  it("keeps a function's name and swaps only its argument", () => {
    const code = readFileSync(
      "docs/evals/2026-10-17-react-learning/programs/m1-double-set.jsx",
      "utf8",
    );
    const first = interpret(code, { mode: "react" }).steps.at(-1)!;
    const buttons = (nodes: DomNode[]): DomNode[] =>
      nodes.flatMap((n) => [
        ...(n.tag === "button" ? [n] : []),
        ...buttons(n.children),
      ]);
    const [addTwice] = buttons(first.state.react!.dom);
    const { steps } = interpret(code, {
      mode: "react",
      interactions: [{ kind: "click", target: addTwice.id }],
    });
    const click = steps.findIndex((s) => s.event.type === "interaction");
    const sixth = lastOn(steps, 6, click);
    const before = steps.findLastIndex(
      (s, i) => i < sixth && s.event.line === 6 && s.event.type === "evaluate",
    );
    expect(lineAt(code, steps, before)).toBe("    setN(1);");
    expect(lineAt(code, steps, before)).not.toContain("ƒ");
  });
});
