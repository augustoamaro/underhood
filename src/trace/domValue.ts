import type { DomNode } from "./events";

/** The value property is not always the value attribute (option/select). */
export function domValue(node: DomNode): string {
  const attribute = (name: string) =>
    node.attributes.find((a) => a.name === name)?.value;
  const text = (dom: DomNode): string =>
    dom.tag === "#text" ? (dom.text ?? "") : dom.children.map(text).join("");
  if (node.tag === "option")
    return (
      attribute("value") ??
      text(node)
        .replace(/[\t\n\f\r ]+/g, " ")
        .replace(/^ | $/g, "")
    );
  if (node.tag === "select") {
    const options = (nodes: DomNode[]): DomNode[] =>
      nodes.flatMap((dom) =>
        dom.tag === "option" ? [dom] : options(dom.children),
      );
    const choices = options(node.children);
    const selected =
      choices.find((option) => domValue(option) === attribute("value")) ??
      choices.find(
        (option) =>
          !option.attributes.some(
            (a) => a.name === "disabled" && a.value === "true",
          ),
      );
    return selected ? domValue(selected) : "";
  }
  return (
    attribute("value") ??
    (node.tag === "input" && attribute("type") === "checkbox"
      ? "on"
      : node.tag === "textarea"
        ? text(node)
        : "")
  );
}

/** Properties React sets as true or false, never as text. */
const BOOLEAN_PROPS = new Set([
  "checked",
  "disabled",
  "selected",
  "readOnly",
  "required",
  "multiple",
  "hidden",
]);
/** A committed attribute as the program wrote it: `checked` is a boolean. */
export function attributeValue(name: string, value: string): string | boolean {
  return BOOLEAN_PROPS.has(name) && (value === "true" || value === "false")
    ? value === "true"
    : value;
}
