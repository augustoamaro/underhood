import { formatValue, isFunctionValue, type Value } from "../trace/events";

// Native operators on primitives only. No user code or host objects can reach here.
export function binaryOperation(
  operator: string,
  left: Value,
  right: Value,
): Value {
  if (isFunctionValue(left) || isFunctionValue(right)) {
    // Two function values are equal only when they are the same function.
    const same =
      isFunctionValue(left) && isFunctionValue(right) && left.id === right.id;
    if (operator === "===" || operator === "==") return same;
    if (operator === "!==" || operator === "!=") return !same;
    if (operator === "+") return asText(left) + asText(right);
    // Everything else treats a function as not-a-number.
    return binaryOperation(
      operator,
      isFunctionValue(left) ? NaN : left,
      isFunctionValue(right) ? NaN : right,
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
  return isFunctionValue(value) ? formatValue(value) : String(value);
}
