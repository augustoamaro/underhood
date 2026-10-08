"use client";
import { createElement, type ReactNode, type MouseEvent } from "react";
import { Globe } from "lucide-react";
import type { DomNode, Interaction } from "../trace/events";
import { domValue } from "../trace/domValue";

// The page is drawn from the simulated DOM, node by node, by this app: only
// these tags and attributes, never markup the program wrote, and no handler
// of the program is ever attached to anything.
const TAGS = new Set(
  (
    "div span p h1 h2 h3 ul ol li button input label strong em section form " +
    "select option textarea"
  ).split(" "),
);
type Act = ((action: Interaction) => void) | undefined;
// What a program's style may change on the simulated page: how things look,
// never where they sit on the screen (position, transform, z-index could lay
// them over this app) and never anything fetched (url(…)).
const SAFE_STYLES = new Set(
  (
    "color backgroundColor fontSize fontWeight fontStyle fontFamily textAlign " +
    "textDecoration textTransform lineHeight letterSpacing whiteSpace " +
    "padding paddingTop paddingRight paddingBottom paddingLeft " +
    "margin marginTop marginRight marginBottom marginLeft " +
    "border borderTop borderRight borderBottom borderLeft borderColor " +
    "borderWidth borderStyle borderRadius width height minWidth maxWidth " +
    "minHeight maxHeight display flexDirection flexWrap alignItems " +
    "justifyContent gap flex flexGrow flexShrink opacity visibility cursor " +
    "listStyle boxShadow outline"
  ).split(" "),
);
function styleOf(css?: string): Record<string, string> | undefined {
  if (!css) return undefined;
  const style: Record<string, string> = {};
  for (const part of css.split(";")) {
    const at = part.indexOf(":");
    if (at < 0) continue;
    const name = part
      .slice(0, at)
      .trim()
      .replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    const value = part.slice(at + 1).trim();
    if (
      SAFE_STYLES.has(name) &&
      !/url\(|expression|javascript:|@import/i.test(value)
    )
      style[name] = value;
  }
  return style;
}
/**
 * `form` is the form this node sits in: a default submit button can act
 * even when the program omitted onSubmit.
 */
function draw(
  node: DomNode,
  act: Act,
  focused?: string,
  form?: string,
  ancestorChange = false,
): ReactNode {
  if (node.tag === "#text") return node.text;
  if (!TAGS.has(node.tag)) return null;
  const attribute = (name: string) =>
    node.attributes.find((a) => a.name === name)?.value;
  const inside = node.tag === "form" ? node.id : form;
  const changes = ancestorChange || node.listeners.includes("change");
  const sends =
    node.tag === "button" && !!form && attribute("type") !== "button";
  const props: Record<string, unknown> = {
    key: node.id,
    className: attribute("class"),
    style: styleOf(attribute("style")),
    id: undefined,
    "data-anchor": `dom-${node.id}`,
    "data-dom-node": node.id,
    // Drawn as focused, never focused for real: that would take the
    // keyboard away from the stepping controls.
    "data-focused": focused === node.id ? true : undefined,
    // A click only records that it happened; the program's handler runs in
    // the interpreter, never here.
    "data-clickable":
      act && (node.listeners.includes("click") || sends) ? true : undefined,
  };
  if (node.tag === "input") {
    // A controlled input: what it shows is the state. Typing only records
    // what was typed; the program's onChange runs in the interpreter.
    const typing = act && changes;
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
        ? (e: { target: { value: string; checked: boolean } }) => {
            // Checkbox click and change belong to one native activation.
            // The root click listener records its edited properties once.
            if (checkbox) return;
            act({
              kind: "input",
              target: node.id,
              value: e.target.value,
              ...(checkbox ? { checked: e.target.checked } : {}),
            });
          }
        : undefined,
    });
  }
  // A select and a textarea are controlled like an input: they show the
  // state, and a choice or typing only records what was done.
  if (node.tag === "select" || node.tag === "textarea") {
    const listening = act && changes;
    return createElement(
      node.tag,
      {
        ...props,
        onClick: undefined,
        value: domValue(node),
        disabled: attribute("disabled") === "true",
        placeholder:
          node.tag === "textarea" ? attribute("placeholder") : undefined,
        readOnly: node.tag === "textarea" ? !listening : undefined,
        "data-clickable": listening ? true : undefined,
        onChange: (e: { target: { value: string } }) => {
          if (listening)
            act({ kind: "input", target: node.id, value: e.target.value });
        },
      },
      node.tag === "select"
        ? node.children.map((child) =>
            draw(child, act, focused, inside, changes),
          )
        : undefined,
    );
  }
  if (node.tag === "option")
    return createElement(
      "option",
      {
        key: node.id,
        value: attribute("value"),
        disabled: attribute("disabled") === "true",
      },
      node.children.map((child) => draw(child, act, focused, inside, changes)),
    );
  if (node.tag === "button")
    return createElement(
      "button",
      { ...props, type: "button", disabled: attribute("disabled") === "true" },
      node.children.map((child) => draw(child, act, focused, inside, changes)),
    );
  if (node.tag === "form")
    // Never sent for real: that would reload this app, not the program's page.
    return createElement(
      "form",
      {
        ...props,
        onSubmit: (e: { preventDefault: () => void }) => e.preventDefault(),
      },
      node.children.map((child) => draw(child, act, focused, inside, changes)),
    );
  return createElement(
    node.tag,
    props,
    node.children.map((child) => draw(child, act, focused, inside, changes)),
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
        onClick={(e: MouseEvent<HTMLDivElement>) => {
          // Native bubbling finds the actual descendant, even when only an
          // ancestor listens. Record it once and keep this app isolated.
          e.stopPropagation();
          if (!act || !(e.target instanceof Element)) return;
          const element = e.target.closest<HTMLElement>("[data-dom-node]");
          const id = element?.dataset.domNode;
          if (!id || !e.currentTarget.contains(element)) return;
          const path = (nodes: DomNode[]): DomNode[] => {
            for (const node of nodes) {
              if (node.id === id) return [node];
              const inner = path(node.children);
              if (inner.length) return [...inner, node];
            }
            return [];
          };
          const nodes = path(dom);
          const button = nodes.find((n) => n.tag === "button");
          const type = button?.attributes.find((a) => a.name === "type")?.value;
          const submits =
            !!button &&
            type !== "button" &&
            type !== "reset" &&
            nodes.some((n) => n.tag === "form");
          const checkbox =
            element instanceof HTMLInputElement && element.type === "checkbox";
          if (
            nodes.some((n) => n.listeners.includes("click")) ||
            submits ||
            (checkbox && nodes.some((n) => n.listeners.includes("change")))
          )
            act({
              kind: "click",
              target: id,
              ...(checkbox
                ? { value: element.value, checked: element.checked }
                : {}),
            });
        }}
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
