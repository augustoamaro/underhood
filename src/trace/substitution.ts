import { formatValue, type ExecutionEvent } from "./events";

/**
 * What the marked code turns into once this step is done: a name becomes its
 * value, a test becomes its answer, a call becomes what it returned. Reading
 * code is, to a large extent, doing this in your head.
 */
export function substitution(event?: ExecutionEvent): string | undefined {
  switch (event?.type) {
    case "read":
    case "evaluate":
    case "interpolate":
    case "function-exit":
      return formatValue(event.value);
    case "condition":
      return String(event.result);
    default:
      return;
  }
}
