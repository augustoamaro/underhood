import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import {
  getTransfers,
  journeyAt,
  journeyDuration,
  PICKUP_MS,
  TRAVEL_MS,
  RECEIVE_MS,
} from "../src/animation/animationController";
import { buildRail, pointOnRail } from "../src/animation/railGeometry";

describe("spatial execution choreography", () => {
  it("routes plain assignments from their actual right-hand source", () => {
    const steps = interpret("let x=1; let y=9; x=y; x=4;").steps.filter(
      (s) => s.event.type === "assign",
    );
    expect(getTransfers(steps[0].event, steps[0].state)).toMatchObject([
      { from: "memory-global:y", to: "memory-global:x", value: 9 },
    ]);
    expect(getTransfers(steps[1].event, steps[1].state)).toMatchObject([
      { from: "code-1", to: "memory-global:x", value: 4 },
    ]);
  });
  it("uses a captured value when live memory has changed since the read", () => {
    const step = interpret("let a=1; let b=a++;").steps.find(
      (s) => s.event.type === "declare" && s.event.name === "b",
    )!;
    expect(getTransfers(step.event, step.state)[0]).toMatchObject({
      from: "captured-0",
      fromArea: "evaluation",
      value: 1,
    });
  });
  it("keeps distinct computed operands in distinct result registers", () => {
    const step = interpret("console.log((1+2)*(3+4));")
      .steps.filter((s) => s.event.type === "evaluate")
      .at(-1)!;
    expect(
      getTransfers(step.event, step.state).map((t) => [t.from, t.value]),
    ).toEqual([
      ["evaluated-operand-0", 3],
      ["evaluated-operand-1", 7],
    ]);
  });
  it("evaluates compound assignments before writing their result", () => {
    const steps = interpret("let x=10; x+=5;").steps;
    expect(steps.find((s) => s.event.type === "evaluate")?.event).toMatchObject(
      { resolved: "10 + 5", value: 15 },
    );
    expect(steps.find((s) => s.event.type === "assign")?.event).toMatchObject({
      operator: "+=",
      source: { kind: "evaluation" },
    });
  });
  it("returns implicit undefined from the function's closing line", () => {
    const step = interpret(
      "function noop() {\n}\nconst result=noop();",
    ).steps.find((s) => s.event.type === "return")!;
    expect(getTransfers(step.event)[0]).toMatchObject({
      from: "code-2",
      to: "code-3",
      value: undefined,
    });
  });
  it("shows an update as old value into the evaluator, then the new value into the same binding", () => {
    const event = interpret("let count = 7; count++;").steps.find(
      (s) => s.event.type === "assign",
    )!.event;
    const transfers = getTransfers(event);
    expect(transfers).toHaveLength(2);
    expect(transfers[0]).toMatchObject({
      from: "memory-global:count",
      to: "evaluation-before",
      value: 7,
      fromArea: "memory",
      toArea: "evaluation",
    });
    expect(transfers[1]).toMatchObject({
      from: "evaluation-after",
      to: "memory-global:count",
      value: 8,
      fromArea: "evaluation",
      toArea: "memory",
    });
  });
  it("delivers arguments one by one and does not reveal the second before it arrives", () => {
    const event = interpret(
      "function sum(a,b) { return a+b; } sum(2,3);",
    ).steps.find((s) => s.event.type === "function-enter")!.event;
    const transfers = getTransfers(event);
    expect(transfers.map((t) => t.value)).toEqual([2, 3]);
    expect(journeyAt(0, transfers.length)).toMatchObject({
      phase: "source",
      active: 0,
      delivered: 0,
    });
    expect(journeyAt(PICKUP_MS, transfers.length)).toMatchObject({
      phase: "travel",
      active: 0,
      delivered: 0,
    });
    expect(journeyAt(PICKUP_MS + TRAVEL_MS, transfers.length)).toMatchObject({
      phase: "receive",
      active: 0,
      delivered: 1,
    });
    expect(
      journeyAt(PICKUP_MS + TRAVEL_MS + RECEIVE_MS + 1, transfers.length),
    ).toMatchObject({ phase: "source", active: 1, delivered: 1 });
    expect(
      journeyAt(journeyDuration(transfers.length), transfers.length),
    ).toMatchObject({ phase: "settled", active: 1, delivered: 2 });
  });
  it("keeps console values tied to the actual binding and returns tied to the actual caller", () => {
    const trace = interpret(
      "function double(n) { return n*2; } const answer = double(4); console.log(answer);",
    );
    const consoleEvent = trace.steps.find(
      (s) => s.event.type === "console",
    )!.event;
    expect(getTransfers(consoleEvent)[0]).toMatchObject({
      from: "memory-global:answer",
      fromLabel: "answer",
      toArea: "console",
      value: 8,
    });
    const returnEvent = trace.steps.find(
      (s) => s.event.type === "return",
    )!.event;
    expect(getTransfers(returnEvent)[0]).toMatchObject({
      to: "code-1",
      toArea: "code",
      value: 8,
    });
  });
  it("finishes non-transfer events without inventing a moving value", () => {
    const event = interpret("let n = 1;").steps.at(-1)!.event;
    expect(getTransfers(event)).toEqual([]);
    expect(journeyAt(journeyDuration(0), 0)).toMatchObject({
      delivered: 0,
      phase: "settled",
    });
  });
});

describe("mechanical rails", () => {
  const source = { x: 100, y: 100 };
  const target = { x: 500, y: 250 };
  it("places the packet on the exact same right-angle path as its visible rail", () => {
    const rail = buildRail(source, target, { corridorX: 300 });
    expect(rail.points).toEqual([
      { x: 100, y: 100 },
      { x: 300, y: 100 },
      { x: 300, y: 250 },
      { x: 500, y: 250 },
    ]);
    expect(pointOnRail(rail, 0)).toEqual(source);
    expect(pointOnRail(rail, 1)).toEqual(target);
    expect(pointOnRail(rail, 200 / 550)).toEqual({ x: 300, y: 100 });
    expect(pointOnRail(rail, 275 / 550)).toEqual({ x: 300, y: 175 });
  });
  it("uses the top bus when crossing over an intermediate panel", () => {
    const rail = buildRail(source, target, {
      sourceExitX: 150,
      targetExitX: 450,
      busY: 40,
    });
    expect(rail.points).toContainEqual({ x: 150, y: 40 });
    expect(rail.points).toContainEqual({ x: 450, y: 40 });
    expect(pointOnRail(rail, 1)).toEqual(target);
  });
});
