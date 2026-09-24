// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { traceTable, type TraceTable } from "../src/trace/traceTable";
import { TraceTablePanel } from "../src/visualization/TraceTablePanel";

const tableOf = (code: string) => traceTable(interpret(code).steps);
const loop = tableOf(
  "let i = 0, s = 0;\nwhile (i < 3) {\n  s += i;\n  i++;\n}\nconsole.log(s);",
);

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

async function render(
  index: number,
  table: TraceTable = loop,
  onSeek = vi.fn(),
) {
  await act(async () =>
    root.render(createElement(TraceTablePanel, { table, index, onSeek })),
  );
  return onSeek;
}
const bodyRows = () => [...host.querySelectorAll("tbody tr")];
const texts = (row: Element) =>
  [...row.children].map((cell) => cell.textContent);
const names = () =>
  [...host.querySelectorAll("thead tr:last-child th")].map(
    (th) => th.textContent,
  );

describe("Trace table card", () => {
  it("says what it will hold before the first step", async () => {
    await render(-1);
    expect(host.textContent).toContain(
      "Each line the program runs becomes a row here.",
    );
    expect(bodyRows()).toHaveLength(0);
  });

  it("draws only the rows reached, and a column once something is written in it", async () => {
    // Step 0 declares i; s follows at step 1, on the same line.
    await render(0);
    expect(bodyRows()).toHaveLength(1);
    expect(names()).toEqual(["Line", "Check", "i", "Output"]);
    expect(texts(bodyRows()[0])).toEqual(["1", "", "0", ""]);
    await render(1);
    expect(names()).toEqual(["Line", "Check", "i", "s", "Output"]);
    expect(texts(bodyRows()[0])).toEqual(["1", "", "0", "0", ""]);
    // Back at step 0, the row is again only as far as that step.
    await render(0);
    expect(texts(bodyRows()[0])).toEqual(["1", "", "0", ""]);
  });

  it("shows a line's latest write so far when a column is written more than once", async () => {
    const steps = interpret("let a = 1; a = 2; a = 3;").steps;
    const two = steps.findIndex(
      (step) =>
        step.state.contexts[0].variables.find((v) => v.name === "a")?.value ===
        2,
    );
    await render(two, traceTable(steps));
    expect(names()).toEqual(["Line", "Check", "a", "Output"]);
    const a = bodyRows()[0].children[2];
    expect(a.textContent).toBe("2");
    expect(a.hasAttribute("data-current")).toBe(true);
  });

  it("marks the current row and the current value in each column", async () => {
    // The fourth row is `i++` on the first turn: i becomes 1.
    await render(loop.rows[3].last);
    const drawn = bodyRows();
    expect(drawn).toHaveLength(4);
    expect(drawn[3].getAttribute("aria-current")).toBe("step");
    expect(drawn[0].hasAttribute("aria-current")).toBe(false);
    // Columns: Line, Check, i, s, Output.
    const i = (row: Element) => row.children[2];
    expect(i(drawn[3]).hasAttribute("data-current")).toBe(true);
    expect(i(drawn[0]).textContent).toBe("0");
    expect(i(drawn[0]).hasAttribute("data-current")).toBe(false);
  });

  it("seeks to a row's last step from its line, or from anywhere on it", async () => {
    const onSeek = await render(loop.rows.at(-1)!.last);
    act(() => bodyRows()[2].querySelector("button")!.click());
    expect(onSeek).toHaveBeenLastCalledWith(loop.rows[2].last);
    act(() => (bodyRows()[4].children[3] as HTMLElement).click());
    expect(onSeek).toHaveBeenLastCalledWith(loop.rows[4].last);
    expect(onSeek).toHaveBeenCalledTimes(2);
  });

  it("groups columns under the scope they belong to", async () => {
    const add = tableOf(
      "function add(a, b) {\n  return a + b;\n}\nconst r = add(1, 2);\nconst q = add(r, 4);",
    );
    await render(add.rows.at(-1)!.last, add);
    expect(
      [...host.querySelectorAll("thead tr:first-child th")].map((th) => [
        th.textContent,
        th.getAttribute("colspan"),
      ]),
    ).toEqual([
      ["", "2"],
      ["global", "2"],
      ["add()", "2"],
      ["", null],
    ]);
    expect(names()).toEqual(["Line", "Check", "r", "q", "a", "b", "Output"]);
  });

  it("keeps only the last 200 rows of a long run, and says how many are hidden", async () => {
    const long = tableOf(
      "let s = 0;\nfor (let i = 0; i < 400; i++) {\n  s += i;\n}",
    );
    await render(long.rows.at(-1)!.last, long);
    expect(bodyRows()).toHaveLength(200);
    expect(host.textContent).toContain("1003 earlier rows");
  });

  it("carries what a line did not write, faintly, so each row is the whole state", async () => {
    await render(loop.rows.at(-1)!.last);
    // The first condition row (line 2) writes nothing: i and s carry 0.
    const check = bodyRows()[1];
    expect(texts(check)).toEqual(["2", "i < 3 → true", "0", "0", ""]);
    const [i, s] = [check.children[2], check.children[3]];
    expect(i.hasAttribute("data-carried")).toBe(true);
    expect(s.hasAttribute("data-carried")).toBe(true);
    // What a line wrote is not carried.
    const written = bodyRows()[0].children[2];
    expect(written.hasAttribute("data-carried")).toBe(false);
  });
});
