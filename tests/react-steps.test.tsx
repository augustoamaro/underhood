// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useExecutionSession } from "../src/hooks/useExecutionSession";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import { nextReactStep, skippedBefore } from "../src/trace/reactSteps";
import type { DomNode } from "../src/trace/events";

// In React mode, Step goes from what React does to what it does next: a click
// reaches the request for a new render in a few Steps, not ten (UH-54).
const buttons = (nodes: DomNode[]): DomNode[] =>
  nodes.flatMap((n) => [
    ...(n.tag === "button" ? [n] : []),
    ...buttons(n.children),
  ]);

describe("React steps", () => {
  const clickable = examples.filter((e) => {
    if (!("mode" in e) || e.mode !== "react") return false;
    const page = interpret(e.code, { mode: "react" }).steps.at(-1)!.state.react;
    return buttons(page?.dom ?? []).length > 0;
  });
  it.each(clickable.map((e) => [e.name, e.code]))(
    "%s: from the click to the request in at most 3 Steps",
    (_, code) => {
      const page = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!
        .dom;
      const steps = interpret(code, {
        mode: "react",
        interactions: buttons(page).map((b) => ({
          kind: "click" as const,
          target: b.id,
        })),
      }).steps;
      let at = steps.findIndex((s) => s.event.type === "interaction");
      const asked = steps.findIndex(
        (s, i) => i > at && s.event.type === "state-queue",
      );
      if (asked < 0) return; // a click that sets no state
      let count = 0;
      while (at < asked) {
        at = nextReactStep(steps, at)!;
        count++;
      }
      expect(at).toBe(asked);
      expect(count).toBeLessThanOrEqual(3);
    },
  );
  it("says how many JavaScript steps it went past", () => {
    const code = examples.find((e) => e.name === "State & a click")!.code;
    const page = interpret(code, { mode: "react" }).steps.at(-1)!.state.react!
      .dom;
    const steps = interpret(code, {
      mode: "react",
      interactions: [{ kind: "click", target: buttons(page)[0].id }],
    }).steps;
    const asked = steps.findIndex((s) => s.event.type === "state-queue");
    expect(steps[asked - 11].event.type).toBe("interaction");
    expect(skippedBefore(steps, asked)).toEqual({
      from: asked - 10,
      count: 10,
    });
  });
});

let root: Root;
let session: ReturnType<typeof useExecutionSession>;
function Harness({ code, reactSteps }: { code: string; reactSteps: boolean }) {
  const current = useExecutionSession(
    code,
    false,
    false,
    new Set(),
    false,
    "react",
    reactSteps,
  );
  useLayoutEffect(() => {
    session = current;
  });
  return null;
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: true,
    media,
    addEventListener() {},
    removeEventListener() {},
  }));
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("the session's Step in React mode", () => {
  const code = examples.find((e) => e.name === "State & a click")!.code;
  const clickThenStep = async (reactSteps: boolean) => {
    await act(async () =>
      root.render(createElement(Harness, { code, reactSteps })),
    );
    await act(async () => session.seek(session.trace.steps.length - 1));
    const target = buttons(session.state.react!.dom)[0].id;
    await act(async () => session.interact({ kind: "click", target }));
    expect(session.event?.type).toBe("interaction");
    await act(async () => session.next());
  };
  it("goes from the click to the request in one Step, and Back returns", async () => {
    await clickThenStep(true);
    expect(session.event?.type).toBe("state-queue");
    expect(session.skipped?.count).toBe(10);
    await act(async () => session.previous());
    expect(session.event?.type).toBe("interaction");
  });
  it("stops at every step with React steps off", async () => {
    await clickThenStep(false);
    expect(session.event?.type).toBe("heap-allocate");
    expect(session.skipped).toBeUndefined();
  });
});
