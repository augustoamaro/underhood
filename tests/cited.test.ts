import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { citedBy } from "../src/trace/cited";
import { describeEvent, plain } from "../src/trace/describeEvent";

// Focus path fades what the step does not touch, but not what its own
// words name (UH-50).
const reference = interpret(examples.find((e) => e.id === "reference")!.code);

describe("what a step's words cite", () => {
  it("names list and same, and the box they reach, at same[2] = 3", () => {
    // Step 10 on screen: the sentence names the box and "every variable
    // that holds a reference to it".
    const step = reference.steps[9];
    const said = describeEvent(step.event);
    expect(plain(said.title)).toBe("Set #1[2] to 3.");
    const cited = citedBy(step.event, step.state);
    expect([...cited.names].sort()).toEqual(["list", "same"]);
    expect([...cited.refs]).toEqual(["#1"]);
  });
  it("cites only names that are variables right now", () => {
    for (const step of reference.steps) {
      const variables = new Set(
        step.state.contexts.flatMap((c) => c.variables.map((v) => v.name)),
      );
      for (const name of citedBy(step.event, step.state).names)
        expect(variables.has(name)).toBe(true);
    }
  });
  it("does not light another variable on a step about one", () => {
    // Read `list`: same reaches the same box, but the sentence is not about it.
    expect([
      ...citedBy(reference.steps[6].event, reference.steps[6].state).names,
    ]).toEqual(["list"]);
  });
  it("cites nothing before the program starts", () => {
    expect(citedBy(undefined, reference.steps[0].state).names.size).toBe(0);
  });
});
