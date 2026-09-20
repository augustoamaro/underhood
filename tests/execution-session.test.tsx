// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useExecutionSession } from "../src/hooks/useExecutionSession";

let root: Root;
let host: HTMLDivElement;
let session: ReturnType<typeof useExecutionSession>;
const breakpoints = new Set<number>();

function Harness({
  code,
  mode = "js",
}: {
  code: string;
  mode?: "js" | "react";
}) {
  const current = useExecutionSession(
    code,
    false,
    false,
    breakpoints,
    false,
    mode,
  );
  useLayoutEffect(() => {
    session = current;
  });
  return createElement("button", { id: "session-focus" }, "Focus");
}
async function mount(code: string, mode: "js" | "react" = "js") {
  await act(async () => root.render(createElement(Harness, { code, mode })));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: true,
    media,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() {
      return true;
    },
  }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("keyboard ownership during modal input", () => {
  it.each(["r", "ArrowLeft", "ArrowRight"])(
    "%s cannot change playback from a modal button",
    async (key) => {
      await mount('const age = prompt("Age?"); console.log(age);');
      await act(async () => session.next());
      const before = session.index;
      const dialog = document.createElement("dialog");
      dialog.open = true;
      const button = document.createElement("button");
      button.textContent = "Look around first";
      dialog.append(button);
      document.body.append(dialog);
      button.focus();
      await act(async () =>
        button.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true }),
        ),
      );
      expect(session.index).toBe(before);
      expect(session.pendingInput?.message).toBe("Age?");
      expect(session.playing).toBe(false);
    },
  );
  it("returns arrow-key control to playback after the modal closes", async () => {
    await mount("let n = 1; n++;");
    const button = host.querySelector("button")!;
    await act(async () =>
      button.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      ),
    );
    expect(session.index).toBe(0);
  });
});

describe("the interaction budget", () => {
  it("stops inviting clicks at the limit and reset permits another run", async () => {
    await mount(
      'render(<button onClick={() => console.log("click")}>Click</button>);',
      "react",
    );
    for (let i = 0; i < 60; i++) {
      await act(async () => session.seek(session.trace.steps.length - 1));
      expect(session.waitingForClick).toBe(true);
      const target = session.state.react!.dom[0].id;
      await act(async () => session.interact({ kind: "click", target }));
    }
    await act(async () => session.seek(session.trace.steps.length - 1));
    expect(session.waitingForClick).toBe(false);
    expect(session.interactionLimitReached).toBe(true);
    await act(async () => session.reset());
    expect(session.interactionLimitReached).toBe(false);
    await act(async () => session.seek(session.trace.steps.length - 1));
    expect(session.waitingForClick).toBe(true);
  });
});
