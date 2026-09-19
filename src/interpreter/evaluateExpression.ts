import {
  formatValue,
  isFunctionValue,
  isReference,
  type Value,
} from "../trace/events";

// Native operators on primitives only. No user code or host objects can reach here.
export function binaryOperation(
  operator: string,
  left: Value,
  right: Value,
): Value {
  // Functions and objects are equal only to themselves.
  const identity = (v: Value) =>
    isFunctionValue(v) || isReference(v) ? `${v.kind}:${v.id}` : undefined;
  if (identity(left) || identity(right)) {
    const same = identity(left) === identity(right);
    if (operator === "===" || operator === "==") return same;
    if (operator === "!==" || operator === "!=") return !same;
    if (operator === "+") return asText(left) + asText(right);
    // Everything else treats them as not-a-number.
    return binaryOperation(
      operator,
      identity(left) ? NaN : left,
      identity(right) ? NaN : right,
    );
  }
  switch (operator) {
    case "+":
      return typeof left === "string" || typeof right === "string"
        ? String(left) + String(right)
        : Number(left) + Number(right);
    case "-":
      return Number(left) - Number(right);
    case "*":
      return Number(left) * Number(right);
    case "/":
      return Number(left) / Number(right);
    case "%":
      return Number(left) % Number(right);
    case "**":
      return Number(left) ** Number(right);
    case "<":
      return typeof left === "string" && typeof right === "string"
        ? left < right
        : Number(left) < Number(right);
    case "<=":
      return typeof left === "string" && typeof right === "string"
        ? left <= right
        : Number(left) <= Number(right);
    case ">":
      return typeof left === "string" && typeof right === "string"
        ? left > right
        : Number(left) > Number(right);
    case ">=":
      return typeof left === "string" && typeof right === "string"
        ? left >= right
        : Number(left) >= Number(right);
    case "===":
      return left === right;
    case "!==":
      return left !== right;
    case "==":
      return left == right;
    case "!=":
      return left != right;
    default:
      throw new Error(`Unsupported operator: ${operator}`);
  }
}
/** String conversion as the interpreter models it. */
export function asText(value: Value): string {
  return isFunctionValue(value) || isReference(value)
    ? formatValue(value)
    : String(value);
}
