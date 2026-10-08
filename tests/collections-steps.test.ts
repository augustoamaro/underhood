import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { describeEvent } from "../src/trace/describeEvent";
import { describeChanges } from "../src/trace/changes";
import { predictionFor } from "../src/trace/prediction";
import { getTransfers } from "../src/animation/animationController";

const steps = (code: string) => {
  const trace = interpret(code);
  expect(trace.error).toBeUndefined();
  return trace.steps;
};

describe("Map and Set steps read as entries, never as positions", () => {
  it("describes a Look up that finds the key, and one that does not", () => {
    const all = steps('const m = new Map([["a", 1]]);\nm.get("a");\nm.has("z");');
    const [hit, miss] = all.filter((s) => s.event.type === "lookup");
    expect(describeEvent(hit.event).title).toMatch(/Look up "a" in `#1`: found, `1`/);
    expect(describeEvent(miss.event).title).toMatch(/no entry with the key "z"/i);
  });
  it("names a new entry and a changed one in the step's changes", () => {
    const all = steps('const m = new Map();\nm.set("a", 1);\nm.set("a", 2);');
    const writes = all
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => s.event.type === "property-write");
    const changes = writes.map(({ i }) =>
      describeChanges(all[i - 1].state, all[i].state).map((c) => c.text),
    );
    expect(changes[0]).toContain('#1 entry "a" = 1');
    expect(changes[1]).toContain('#1 entry "a": 1 → 2');
  });
  it("says the pair a loop gets is not drawn", () => {
    const all = steps('const m = new Map([["a", 1]]);\nfor (const [k, v] of m) {}');
    const read = all.find((s) => s.event.type === "property-read" && s.event.pair)!;
    expect(describeEvent(read.event).detail).toMatch(/new \[key, value\] pair each turn; it is not drawn/);
  });
  it("explains why a property of a map is undefined", () => {
    const all = steps('const m = new Map([["a", 1]]);\nm.a;');
    const read = all.find((s) => s.event.type === "property-read" && s.event.line === 2)!;
    expect(describeEvent(read.event).detail).toMatch(/m\.get\("a"\)|get\(key\)/);
  });
  it("sends a found value from its row", () => {
    const all = steps('const m = new Map([["a", 1]]);\nm.get("a");');
    const hit = all.find((s) => s.event.type === "lookup")!;
    expect(getTransfers(hit.event)[0]).toMatchObject({ from: 'heap-#1:"a"' });
  });
  it("asks Predict about a Look up's answer", () => {
    const all = steps('const s = new Set([1]);\ns.has(1);');
    const hit = all.find((s) => s.event.type === "lookup")!;
    expect(predictionFor(hit.event)).toMatchObject({ kind: "boolean", answer: true });
  });
});
