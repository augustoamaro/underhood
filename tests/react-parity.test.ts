import { describe, expect, it } from "vitest";
import ts from "typescript";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { interpret } from "../src/interpreter/interpreter";
import { examples } from "../src/examples/examples";
import type { DomNode } from "../src/trace/events";

/** Tags and text only: attribute order and spelling are React's business. */
const shape = (html: string) =>
  html
    .replace(/<(\w+)[^>]*?\/>/g, "<$1></$1>")
    .replace(/<(\w+)[^>]*>/g, "<$1>")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
const html = (nodes: DomNode[]): string =>
  nodes
    .map((n) =>
      n.tag === "#text" ? n.text : `<${n.tag}>${html(n.children)}</${n.tag}>`,
    )
    .join("");

/** The same program, run by the real React. */
function realReact(code: string): string {
  const js = ts.transpileModule(code, {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  let page = "";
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
    js,
  )(
    React,
    React.useState,
    React.useEffect,
    React.useRef,
    React.useReducer,
    React.memo,
    React.useMemo,
    React.useCallback,
    (element: React.ReactElement) => {
      page = renderToStaticMarkup(element);
    },
  );
  return page;
}

describe("the first render, side by side with real React", () => {
  const reactExamples = examples.filter((e) => "mode" in e);
  it("has examples to compare", () => {
    expect(reactExamples.length).toBeGreaterThanOrEqual(6);
  });
  it.each(reactExamples.map((e) => [e.name, e.code] as const))(
    "%s paints the same page",
    (_name, code) => {
      const trace = interpret(code, { mode: "react" });
      expect(trace.error).toBeUndefined();
      expect(html(trace.steps.at(-1)!.state.react!.dom)).toBe(
        shape(realReact(code)),
      );
    },
  );
});
