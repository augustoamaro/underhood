"use client";
import { createElement, type ReactNode } from "react";
import { Globe } from "lucide-react";
import type { DomNode } from "../trace/events";

// The page is drawn from the simulated DOM, node by node, by this app: only
// these tags and attributes, never markup the program wrote, and no handler
// of the program is ever attached to anything.
const TAGS = new Set(
  "div span p h1 h2 h3 ul ol li button input label strong em section".split(
    " ",
  ),
);
function draw(node: DomNode): ReactNode {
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
  };
  if (node.tag === "input")
    return createElement("input", {
      ...props,
      type: attribute("type") === "checkbox" ? "checkbox" : "text",
      value: attribute("value") ?? "",
      placeholder: attribute("placeholder"),
      readOnly: true,
    });
  if (node.tag === "button")
    return createElement(
      "button",
      { ...props, type: "button", disabled: attribute("disabled") === "true" },
      node.children.map(draw),
    );
  return createElement(node.tag, props, node.children.map(draw));
}
/** The page React is building: the simulated DOM, drawn for real. */
export function BrowserPanel({ dom }: { dom: DomNode[] }) {
  return (
    <section className="panel browser-panel" aria-label="Browser">
      <div className="panel-heading">
        <h2>
          <Globe size={15} /> Browser
        </h2>
        <span className="browser-address">localhost</span>
      </div>
      <div className="browser-page">
        {dom.length === 0 ? (
          <p className="browser-blank">
            A blank page. Nothing is here until React commits.
          </p>
        ) : (
          dom.map(draw)
        )}
      </div>
    </section>
  );
}
