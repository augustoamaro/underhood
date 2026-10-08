import {
  formatValue,
  isFunctionValue,
  isReference,
  type ExecutionEvent,
  type Value,
} from "./events";

export type Prediction = {
  kind: "boolean" | "value";
  /** The code whose outcome is being asked for. */
  expression: string;
  answer: Value;
};

/**
 * Steps that produce something new are worth a guess: the answer of a test,
 * the result of a computation, a counter after ++. Steps that only carry a
 * value from one place to another are not; asking there would be noise.
 */
export function predictionFor(event?: ExecutionEvent): Prediction | undefined {
  switch (event?.type) {
    case "condition":
      return event.expression === "no condition"
        ? undefined
        : {
            kind: "boolean",
            expression: event.expression,
            answer: event.result,
          };
    case "evaluate":
    case "interpolate":
      return isFunctionValue(event.value) || isReference(event.value)
        ? undefined
        : {
            // An answer that is true or false is a choice, as for an if.
            kind: typeof event.value === "boolean" ? "boolean" : "value",
            expression: event.expression,
            answer: event.value,
          };
    case "lookup":
      return isFunctionValue(event.value) || isReference(event.value)
        ? undefined
        : {
            kind: typeof event.value === "boolean" ? "boolean" : "value",
            expression: `${event.objectId}.${event.method}(${formatValue(event.entryKey)})`,
            answer: event.value,
          };
    case "property-read":
      // A search looking at one entry is on its way to the answer; the
      // answer is what is worth a guess.
      return isFunctionValue(event.value) ||
        isReference(event.value) ||
        event.compared
        ? undefined
        : {
            kind: typeof event.value === "boolean" ? "boolean" : "value",
            // The code that reads it, when there is some; a read a method
            // makes on its own is named by the box.
            expression: event.expression ?? `${event.objectId}[${event.key}]`,
            answer: event.value,
          };
    case "assign":
      return event.operator === "++" || event.operator === "--"
        ? {
            kind: "value",
            expression: `${event.name} after ${event.name}${event.operator}`,
            answer: event.value,
          }
        : undefined;
    default:
      return;
  }
}

/** Marks what the learner typed against the real value. */
export function checkPrediction(answer: Value, typed: string): boolean {
  const text = typed.trim();
  if (!text) return false;
  const quoted = /^(["'`])(.*)\1$/s.exec(text);
  if (typeof answer === "string") return (quoted ? quoted[2] : text) === answer;
  // Quotes mean text, and text is never equal to a number or a boolean.
  if (quoted) return false;
  if (typeof answer === "number")
    return Number.isNaN(answer)
      ? text === "NaN"
      : text !== "" && Object.is(Number(text), answer);
  return text.toLowerCase() === String(answer);
}
