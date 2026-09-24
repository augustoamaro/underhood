"use client";
import { createElement, type ReactNode } from "react";
import { Globe } from "lucide-react";
import type { DomNode, Interaction } from "../trace/events";

// The page is drawn from the simulated DOM, node by node, by this app: only
// these tags and attributes, never markup the program wrote, and no handler
// of the program is ever attached to anything.
const TAGS = new Set(
  "div span p h1 h2 h3 ul ol li button input label strong em section".split(
    " ",
  ),
);
type Act = ((action: Interaction) => void) | undefined;
function draw(node: DomNode, act: Act, focused?: string): ReactNode {
  if (node.tag === "#text") return node.text;
  if (!TAGS.has(node.tag)) return null;
  const attribute = (name: string) =>
    node.attributes.find((a) => a.name === name)?.value;
  const props: Record<string, unknown> = {
    key: node.id,
    className: attribute("class"),
    id: undefined,
    "data-anchor": `dom-${node.id}`,
    "data-dom-node": node.id,
    // Drawn as focused, never focused for real: that would take the
    // keyboard away from the stepping controls.
    "data-focused": focused === node.id ? true : undefined,
    // A click only records that it happened; the program's handler runs in
    // the interpreter, never here.
    onClick:
      act && node.listeners.includes("click")
        ? (e: { stopPropagation: () => void }) => {
            e.stopPropagation();
            act({ kind: "click", target: node.id });
          }
        : undefined,
    "data-clickable":
      act && node.listeners.includes("click") ? true : undefined,
  };
  if (node.tag === "input") {
    // A controlled input: what it shows is the state. Typing only records
    // what was typed; the program's onChange runs in the interpreter.
    const typing = act && node.listeners.includes("change");
    const checkbox = attribute("type") === "checkbox";
    return createElement("input", {
      ...props,
      onClick: undefined,
      type: checkbox ? "checkbox" : "text",
      value: attribute("value") ?? (checkbox ? undefined : ""),
      checked: checkbox ? attribute("checked") === "true" : undefined,
      disabled: attribute("disabled") === "true",
      placeholder: attribute("placeholder"),
      readOnly: !typing,
      "data-clickable": typing ? true : undefined,
      onChange: typing
        ? (e: { target: { value: string; checked: boolean } }) =>
            act({
              kind: "input",
              target: node.id,
              value: e.target.value,
              ...(checkbox ? { checked: e.target.checked } : {}),
            })
        : undefined,
    });
  }
  if (node.tag === "button")
    return createElement(
      "button",
      { ...props, type: "button", disabled: attribute("disabled") === "true" },
      node.children.map((child) => draw(child, act, focused)),
    );
  return createElement(
    node.tag,
    props,
    node.children.map((child) => draw(child, act, focused)),
  );
}
/** The page React is building: the simulated DOM, drawn for real. */
export function BrowserPanel({
  dom,
  focused,
  waiting,
  interactionLimitReached = false,
  onInteract,
}: {
  dom: DomNode[];
  /** The node a program focused through a ref. */
  focused?: string;
  /** The program is done for now: a click on the page is the next step. */
  waiting: boolean;
  interactionLimitReached?: boolean;
  onInteract: (action: Interaction) => void;
}) {
  const accepting = waiting && !interactionLimitReached;
  const act = accepting ? onInteract : undefined;
  return (
    <section className="panel browser-panel" aria-label="Browser">
      <div className="panel-heading">
        <h2>
          <Globe size={15} /> Browser
        </h2>
        <span className="browser-address">
          {interactionLimitReached
            ? "interaction limit reached"
            : accepting
              ? "your turn"
              : "localhost"}
        </span>
      </div>
      <div
        className="browser-page nodrag nopan"
        data-waiting={accepting}
        data-anchor="browser-page"
      >
        {dom.length === 0 ? (
          <p className="browser-blank">
            A blank page. Nothing is here until React commits.
          </p>
        ) : (
          dom.map((node) => draw(node, act, focused))
        )}
      </div>
    </section>
  );
}
