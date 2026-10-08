// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExecutionTimeline } from "../src/components/ExecutionTimeline";
import { interpret } from "../src/interpreter/interpreter";
import type { Trace } from "../src/trace/events";

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function render(trace: Trace, index = -1) {
  await act(async () =>
    root.render(
      createElement(ExecutionTimeline, {
        trace,
        index,
        disabled: false,
        onSeek: () => {},
      }),
    ),
  );
}

async function pointAtLastStep(kind: "focus" | "pointerover") {
  const last = host.querySelector<HTMLButtonElement>(
    ".timeline-tick:last-of-type",
  )!;
  await act(async () => {
    if (kind === "focus") last.focus();
    else last.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
  });
  expect(host.querySelector("[role=tooltip]")).not.toBeNull();
}

describe("execution timeline tooltip", () => {
  it.each(["focus", "pointerover"] as const)(
    "clears a %s tooltip when the next trace has fewer steps",
    async (kind) => {
      await render(interpret("let a=1;let b=2;console.log(a+b);"));
      await pointAtLastStep(kind);
      await expect(
        render(interpret("console.log(1);")),
      ).resolves.toBeUndefined();
      expect(host.querySelector("[role=tooltip]")).toBeNull();
      expect(host.querySelectorAll(".timeline-tick").length).toBeGreaterThan(0);
    },
  );

  it("clears the tooltip when execution becomes empty", async () => {
    await render(interpret("console.log(1);"));
    await pointAtLastStep("focus");
    const empty = interpret("const =");
    expect(empty.steps).toHaveLength(0);
    await expect(render(empty)).resolves.toBeUndefined();
    expect(host.querySelector("[role=tooltip]")).toBeNull();
    expect(host.querySelectorAll(".timeline-tick")).toHaveLength(0);
  });

  it("does not reuse a tooltip from another trace of the same length", async () => {
    const original = interpret("console.log(1);");
    const replacement = interpret("console.log(2);");
    expect(replacement.steps).toHaveLength(original.steps.length);
    await render(original);
    await pointAtLastStep("focus");
    await render(replacement);
    expect(host.querySelector("[role=tooltip]")).toBeNull();
    await render(original);
    expect(host.querySelector("[role=tooltip]")).toBeNull();
  });

  it("keeps the tooltip while seeking within the same trace", async () => {
    const trace = interpret("console.log(1);");
    await render(trace);
    await pointAtLastStep("focus");
    const label = host.querySelector("[role=tooltip]")!.textContent;
    await render(trace, trace.steps.length - 1);
    expect(host.querySelector("[role=tooltip]")!.textContent).toBe(label);
    await act(async () =>
      host
        .querySelector<HTMLButtonElement>(".timeline-tick:last-of-type")!
        .blur(),
    );
    expect(host.querySelector("[role=tooltip]")).toBeNull();
  });
});
