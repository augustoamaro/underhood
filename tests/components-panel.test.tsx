// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TreeNode } from "../src/trace/events";
import { ComponentsPanel } from "../src/visualization/ComponentsPanel";

const node = (over: Partial<TreeNode>): TreeNode => ({
  id: "instance-1",
  name: "Row",
  props: [],
  hooks: [],
  children: [],
  renders: 1,
  cause: "mount",
  round: 1,
  ...over,
});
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
const show = (tree: TreeNode[], round: number) =>
  act(async () => root.render(createElement(ComponentsPanel, { tree, round })));

describe("the Components card", () => {
  it("shows how many times each component rendered, and why the last time", async () => {
    await show([node({ renders: 3, cause: "props" })], 4);
    expect(host.querySelector(".component-renders")!.textContent).toBe("×3");
    const chip = host.querySelector(".component-cause")!;
    expect(chip.textContent).toBe("props");
    expect(chip.getAttribute("data-cause")).toBe("props");
  });
  it("flashes only what rendered in the latest commit", async () => {
    await show(
      [
        node({ id: "a", round: 4, cause: "state" }),
        node({ id: "b", round: 2, cause: "parent" }),
        node({ id: "c", round: 4, cause: "skipped" }),
      ],
      4,
    );
    const flashing = [...host.querySelectorAll(".component-node")].map((n) =>
      n.hasAttribute("data-flash"),
    );
    expect(flashing).toEqual([true, false, false]);
  });
});
