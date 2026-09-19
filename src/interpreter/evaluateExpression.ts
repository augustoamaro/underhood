import type { Value } from "../trace/events";

// Native operators on primitives only. No user code or host objects can reach here.
export function binaryOperation(
  operator: string,
  left: Value,
  right: Value,
): Value {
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
