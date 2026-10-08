import { afterAll, expect, it, vi } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import ts from "typescript";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { interpret } from "../../../src/interpreter/interpreter";
import * as values from "../../../src/trace/events";
import { traceTable } from "../../../src/trace/traceTable";
import { BrowserPanel } from "../../../src/visualization/BrowserPanel";
import { ExecutionTimeline } from "../../../src/components/ExecutionTimeline";
import { examples } from "../../../src/examples/examples";
import type { DomNode, Interaction } from "../../../src/trace/events";

// Only the fixed fixtures checked into corpus.json run in the host runtime.
// Underhood still interprets every fixture through its ordinary public entry.
const folder = resolve("docs/evals/2026-10-08");
type Action = {
  kind: "click" | "input" | "submit";
  id: string;
  value?: string;
};
type ReactCase = { id: string; code: string; actions?: Action[] };
const corpus = JSON.parse(
  readFileSync(resolve(folder, "corpus.json"), "utf8"),
) as {
  js: [string, string][];
  react: ReactCase[];
};
type Result = {
  id: string;
  status:
    "match" | "mismatch" | "unsupported" | "runtime-error" | "harness-error";
  steps: number;
  actual?: unknown;
  expected?: unknown;
  error?: unknown;
  phase?: string;
};
const results: {
  js: Result[];
  react: Result[];
  examples: unknown[];
  performance?: unknown;
  ui?: unknown;
} = {
  js: [],
  react: [],
  examples: [],
};
const normalize = (value: unknown): unknown => {
  if (value === undefined) return "<undefined>";
  if (typeof value === "number") {
    if (Object.is(value, -0)) return "<-0>";
    if (!Number.isFinite(value)) return `<${String(value)}>`;
  }
  return value;
};
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const waitForTimers = () =>
  new Promise<void>((resolve) => setTimeout(resolve, 20));
const transpile = (code: string) =>
  ts.transpileModule(code, {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
const simulatedLogs = (trace: ReturnType<typeof interpret>) =>
  (trace.steps.at(-1)?.state.console ?? []).map((entry) =>
    entry.values.map(normalize),
  );

afterAll(() => {
  const totals = (rows: Result[]) =>
    Object.fromEntries(
      [
        "match",
        "mismatch",
        "unsupported",
        "runtime-error",
        "harness-error",
      ].map((status) => [
        status,
        rows.filter((r) => r.status === status).length,
      ]),
    );
  writeFileSync(
    resolve(folder, process.env.UNDERHOOD_EVAL_OUTPUT ?? "results.json"),
    JSON.stringify(
      {
        base: execFileSync("git", ["rev-parse", "HEAD"], {
          encoding: "utf8",
        }).trim(),
        node: process.version,
        summary: { js: totals(results.js), react: totals(results.react) },
        ...results,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    JSON.stringify({ js: totals(results.js), react: totals(results.react) }),
  );
  for (const r of [...results.js, ...results.react].filter(
    (r) =>
      r.status === "mismatch" ||
      r.status === "runtime-error" ||
      r.status === "harness-error",
  ))
    console.log(JSON.stringify(r));
});

it("compares the JavaScript corpus with the native runtime", async () => {
  for (const [id, code] of corpus.js) {
    const trace = interpret(code);
    if (trace.error) {
      results.js.push({
        id,
        steps: trace.steps.length,
        status:
          trace.error.kind === "limit" || trace.error.kind === "syntax"
            ? "unsupported"
            : "runtime-error",
        error: trace.error,
      });
      continue;
    }
    const expected: unknown[][] = [];
    const log = (...xs: unknown[]) => expected.push(xs.map(normalize));
    try {
      runInNewContext(
        transpile(code),
        {
          console: { log, info: log, warn: log, error: log, debug: log },
          setTimeout,
          clearTimeout,
          setInterval,
          clearInterval,
        },
        { timeout: 1000 },
      );
      if (/Promise|await|setTimeout|setInterval/.test(code))
        await waitForTimers();
      const actual = simulatedLogs(trace);
      results.js.push({
        id,
        steps: trace.steps.length,
        status: same(actual, expected) ? "match" : "mismatch",
        actual,
        expected,
      });
    } catch (error) {
      results.js.push({
        id,
        steps: trace.steps.length,
        status: "harness-error",
        error: String(error),
      });
    }
  }
  expect(results.js.filter((r) => r.status === "harness-error")).toEqual([]);
});

function findNode(nodes: DomNode[], id: string): DomNode | undefined {
  for (const node of nodes) {
    if (node.attributes.some((a) => a.name === "id" && a.value === id))
      return node;
    const found = findNode(node.children, id);
    if (found) return found;
  }
}
function shape(parent: Node): unknown[] {
  const out: unknown[] = [];
  for (const node of parent.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.textContent) continue;
      if (typeof out.at(-1) === "string")
        out[out.length - 1] = out.at(-1) + node.textContent;
      else out.push(node.textContent);
    } else if (node instanceof HTMLElement) {
      const input = node instanceof HTMLInputElement;
      const field =
        input ||
        node instanceof HTMLSelectElement ||
        node instanceof HTMLTextAreaElement;
      out.push({
        tag: node.localName,
        // Preview-only IDs, data attributes, readOnly, and forced button type
        // isolate this page from the app; compare the live field type instead.
        attributes: Object.fromEntries(
          [...node.attributes]
            .filter(
              ({ name }) =>
                ![
                  "id",
                  "type",
                  "readonly",
                  "data-anchor",
                  "data-dom-node",
                  "data-clickable",
                  "data-focused",
                ].includes(name) &&
                !(input && ["checked", "value"].includes(name)),
            )
            .map(({ name, value }) => [name, value]),
        ),
        ...(field
          ? {
              value: node.value,
              ...(input ? { type: node.type, checked: node.checked } : {}),
            }
          : {}),
        children: shape(node),
      });
    }
  }
  return out;
}

it("compares initial pages and recorded interactions with live React", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  for (const fixture of corpus.react) {
    const { id, code } = fixture;
    const interactions: Interaction[] = [];
    let trace = interpret(code, { mode: "react", interactions });
    if (trace.error) {
      results.react.push({
        id,
        steps: trace.steps.length,
        status:
          trace.error.kind === "limit" || trace.error.kind === "syntax"
            ? "unsupported"
            : "runtime-error",
        error: trace.error,
      });
      continue;
    }
    const reference = document.createElement("div");
    const preview = document.createElement("div");
    document.body.append(reference, preview);
    const realRoot = createRoot(reference);
    const previewRoot = createRoot(preview);
    const expectedLogs: unknown[][] = [];
    let result: Result = { id, steps: trace.steps.length, status: "match" };
    const compare = async (phase: string) => {
      result.steps = trace.steps.length;
      if (trace.error) {
        result = {
          ...result,
          status: "runtime-error",
          error: trace.error,
          phase,
        };
        return;
      }
      await React.act(async () =>
        previewRoot.render(
          React.createElement(BrowserPanel, {
            dom: trace.steps.at(-1)!.state.react!.dom,
            waiting: true,
            onInteract: (action) => interactions.push(action),
          }),
        ),
      );
      const dom = trace.steps.at(-1)!.state.react!.dom;
      // The empty-state hint is app chrome, outside the simulated DOM.
      const actual = {
        page: dom.length ? shape(preview.querySelector(".browser-page")!) : [],
        logs: simulatedLogs(trace),
      };
      const expected = {
        page: shape(reference),
        logs: expectedLogs.map((xs) => [...xs]),
      };
      if (!same(actual, expected))
        result = { ...result, status: "mismatch", actual, expected, phase };
    };
    try {
      await React.act(async () => {
        new Function(
          "React",
          "useState",
          "useEffect",
          "useRef",
          "useReducer",
          "memo",
          "useMemo",
          "useCallback",
          "render",
          "console",
          transpile(code),
        )(
          React,
          React.useState,
          React.useEffect,
          React.useRef,
          React.useReducer,
          React.memo,
          React.useMemo,
          React.useCallback,
          (element: React.ReactElement) => realRoot.render(element),
          { log: (...xs: unknown[]) => expectedLogs.push(xs.map(normalize)) },
        );
      });
      await React.act(waitForTimers);
      await compare("initial");
      for (const [at, action] of (fixture.actions ?? []).entries()) {
        if (result.status !== "match") break;
        const real = reference.querySelector<HTMLElement>(`#${action.id}`)!;
        const simulatedNode = findNode(
          trace.steps.at(-1)!.state.react!.dom,
          action.id,
        )!;
        const simulated = preview.querySelector<HTMLElement>(
          `[data-dom-node="${simulatedNode.id}"]`,
        )!;
        if (!real || !simulated)
          throw new Error(`Missing action target ${action.id}`);
        await React.act(async () => {
          for (const el of [real, simulated]) {
            if (action.kind === "click") el.click();
            else if (action.kind === "submit")
              el.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
              );
            else {
              const prototype =
                el instanceof HTMLSelectElement
                  ? HTMLSelectElement.prototype
                  : el instanceof HTMLTextAreaElement
                    ? HTMLTextAreaElement.prototype
                    : HTMLInputElement.prototype;
              Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(
                el,
                action.value,
              );
              el.dispatchEvent(
                new Event(
                  el instanceof HTMLSelectElement ? "change" : "input",
                  { bubbles: true },
                ),
              );
            }
          }
        });
        trace = interpret(code, { mode: "react", interactions });
        await React.act(waitForTimers);
        await compare(`action-${at + 1}`);
      }
    } catch (error) {
      result = { ...result, status: "harness-error", error: String(error) };
    } finally {
      await React.act(async () => {
        realRoot.unmount();
        previewRoot.unmount();
      });
      reference.remove();
      preview.remove();
    }
    results.react.push(result);
  }
  vi.unstubAllGlobals();
  expect(results.react.filter((r) => r.status === "harness-error")).toEqual([]);
});

it("checks every bundled example and measures the table cost without a timing gate", () => {
  for (const example of examples) {
    const trace = interpret(example.code, {
      mode: "mode" in example ? example.mode : "js",
      inputs: ["2", "4", "1"],
    });
    results.examples.push({
      id: example.id,
      mode: "mode" in example ? example.mode : "js",
      steps: trace.steps.length,
      error: trace.error ?? null,
      pendingInput: !!trace.pendingInput,
      pendingInteraction: !!trace.pendingInteraction,
    });
  }
  const oldSource = execFileSync(
    "git",
    ["show", "3fcfbe2^:src/trace/traceTable.ts"],
    { encoding: "utf8" },
  );
  const oldJs = ts.transpileModule(oldSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const baselineModule = { exports: {} as { traceTable: typeof traceTable } };
  new Function("require", "exports", "module", oldJs)(
    () => values,
    baselineModule.exports,
    baselineModule,
  );
  const code =
    "let head=null;for(let i=0;i<180;i++){head={value:i,next:head};}";
  const steps = interpret(code).steps;
  const samples: Record<string, number[]> = {
    interpreter: [],
    table: [],
    tableBeforeFullRows: [],
  };
  const work = {
    interpreter: () => interpret(code),
    table: () => traceTable(steps),
    tableBeforeFullRows: () => baselineModule.exports.traceTable(steps),
  };
  for (let i = 0; i < 5; i++) for (const fn of Object.values(work)) fn();
  for (let i = 0; i < 20; i++)
    for (const [name, fn] of Object.entries(work)) {
      const start = performance.now();
      fn();
      samples[name].push(performance.now() - start);
    }
  const median = (xs: number[]) =>
    [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const measured = traceTable(steps);
  results.performance = {
    fixture: code,
    steps: steps.length,
    rows: measured.rows.length,
    columns: measured.columns.length,
    liveCells: measured.rows.reduce(
      (n, row) => n + Object.keys(row.live).length,
      0,
    ),
    samples,
    medianMs: Object.fromEntries(
      Object.entries(samples).map(([name, xs]) => [name, median(xs)]),
    ),
  };
});

it("records whether a hovered timeline survives a shorter trace", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const caught: string[] = [];
  const timelineRoot = createRoot(host, {
    onUncaughtError: (error) => caught.push(String(error)),
  });
  const timeline = (code: string) =>
    React.createElement(ExecutionTimeline, {
      trace: interpret(code),
      index: -1,
      disabled: false,
      onSeek: () => {},
    });
  try {
    await React.act(async () =>
      timelineRoot.render(timeline("let a=1;let b=2;console.log(a+b);")),
    );
    await React.act(async () =>
      host
        .querySelectorAll("button")
        .item(host.querySelectorAll("button").length - 1)
        .focus(),
    );
    const hadTooltip = !!host.querySelector("[role=tooltip]");
    try {
      await React.act(async () =>
        timelineRoot.render(timeline("console.log(1);")),
      );
    } catch (error) {
      // act surfaces this render error before onUncaughtError on some builds.
      caught.push(String(error));
    }
    results.ui = {
      id: "timeline-shorter-trace",
      hadTooltip,
      status: caught.length ? "crash" : "match",
      actual: caught,
      expected: "No error when the trace shrinks",
      file: "src/components/ExecutionTimeline.tsx:104",
    };
    expect(hadTooltip).toBe(true);
    expect(caught, "a shorter trace must not crash the timeline").toEqual([]);
  } finally {
    await React.act(async () => timelineRoot.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
