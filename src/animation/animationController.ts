import {
  formatValue,
  type ExecutionEvent,
  type Source,
  type Value,
  type RuntimeState,
} from "../trace/events";

export type Area =
  "code" | "memory" | "evaluation" | "stack" | "console" | "input" | "heap";
export const areaLabels: Record<Area, string> = {
  code: "Source code",
  memory: "Memory",
  evaluation: "Expression lab",
  stack: "Call stack",
  console: "Console",
  input: "Program input",
  heap: "Heap",
};
export type Transfer = {
  from: string;
  to: string;
  fromArea: Area;
  toArea: Area;
  fromLabel: string;
  toLabel: string;
  label: string;
  value: Value;
  tone: string;
};
function origin(
  source: Source,
): Pick<Transfer, "from" | "fromArea" | "fromLabel"> {
  switch (source.kind) {
    case "input":
      return {
        from: `input-value-${source.id}`,
        fromArea: "input",
        fromLabel: `Response ${Number(source.id.split("-").at(-1)) + 1}`,
      };
    case "code":
      return {
        from: `code-${source.line}`,
        fromArea: "code",
        fromLabel: `Line ${source.line}`,
      };
    case "return":
      return {
        from: `code-${source.line}`,
        fromArea: "code",
        fromLabel: "Returned value",
      };
    case "memory":
      return {
        from: `memory-${source.id}`,
        fromArea: "memory",
        fromLabel: source.id.slice(source.id.indexOf(":") + 1),
      };
    case "heap":
      return {
        from:
          source.key === undefined
            ? `heap-${source.id}`
            : `heap-${source.id}:${source.key}`,
        fromArea: "heap",
        fromLabel:
          source.key === undefined ? source.id : `${source.id}[${source.key}]`,
      };
    case "evaluation":
      return {
        from: "evaluation-result-cache",
        fromArea: "evaluation",
        fromLabel: "Result",
      };
  }
}
function semanticTransfers(event: ExecutionEvent): Transfer[] {
  const f = formatValue;
  switch (event.type) {
    case "input-request":
      return [
        {
          ...origin({ kind: "code", line: event.line }),
          to: `input-request-${event.requestId}`,
          toArea: "input",
          toLabel: "Question",
          label: "prompt",
          value: event.message,
          tone: "blue",
        },
      ];
    case "input-response":
      return [
        {
          ...origin({ kind: "input", id: event.requestId }),
          to: "evaluation-input",
          toArea: "evaluation",
          toLabel: "Returned input",
          label: event.value === null ? "cancelled" : "string",
          value: event.value,
          tone: "blue",
        },
      ];
    case "declare":
      return [
        {
          ...origin(event.source),
          to: `memory-${event.variableId}`,
          toArea: "memory",
          toLabel: event.name,
          label: event.name,
          value: event.value,
          tone: "violet",
        },
      ];
    case "assign":
      if (event.operator !== "++" && event.operator !== "--") {
        return [
          {
            ...origin(event.source),
            to: `memory-${event.variableId}`,
            toArea: "memory",
            toLabel: event.name,
            label: event.name,
            value: event.value,
            tone: "amber",
          },
        ];
      }
      return [
        {
          from: `memory-${event.variableId}`,
          fromArea: "memory",
          fromLabel: event.name,
          to: "evaluation-before",
          toArea: "evaluation",
          toLabel: "Previous value",
          label: event.name,
          value: event.previousValue,
          tone: "amber",
        },
        {
          from: "evaluation-after",
          fromArea: "evaluation",
          fromLabel: "New value",
          to: `memory-${event.variableId}`,
          toArea: "memory",
          toLabel: event.name,
          label: event.name,
          value: event.value,
          tone: "amber",
        },
      ];
    case "heap-allocate":
      return [
        {
          ...origin({ kind: "code", line: event.line }),
          to: `heap-${event.objectId}`,
          toArea: "heap",
          toLabel: event.objectId,
          label: event.objectType,
          value: event.value,
          tone: "violet",
        },
      ];
    case "property-read":
      return [
        {
          ...origin({ kind: "heap", id: event.objectId, key: event.key }),
          to: "evaluation-read",
          toArea: "evaluation",
          toLabel: "Read value",
          label: `${event.objectId}[${event.key}]`,
          value: event.value,
          tone: "blue",
        },
      ];
    case "property-write":
      return [
        {
          ...origin(event.source),
          to: `heap-${event.objectId}:${event.key}`,
          toArea: "heap",
          toLabel: `${event.objectId}[${event.key}]`,
          label: event.key,
          value: event.value,
          tone: "amber",
        },
      ];
    case "catch":
      return event.variableId
        ? [
            {
              ...origin({ kind: "code", line: event.line }),
              to: `memory-${event.variableId}`,
              toArea: "memory",
              toLabel: event.name ?? "caught value",
              label: "caught",
              value: event.value,
              tone: "amber",
            },
          ]
        : [];
    case "function-declare":
      return [
        {
          ...origin({ kind: "code", line: event.line }),
          to: `memory-${event.variableId}`,
          toArea: "memory",
          toLabel: event.name,
          label: "function",
          value: `${event.name}()`,
          tone: "violet",
        },
      ];
    case "read":
      return [
        {
          from: `memory-${event.variableId}`,
          fromArea: "memory",
          fromLabel: event.name,
          to: "evaluation-read",
          toArea: "evaluation",
          toLabel: "Read value",
          label: event.name,
          value: event.value,
          tone: "blue",
        },
      ];
    case "condition":
    case "evaluate":
    case "interpolate":
      return event.operands.map((operand, i) => ({
        ...origin(operand.source),
        ...(operand.source.kind === "evaluation"
          ? { from: `evaluated-operand-${i}`, fromLabel: operand.label }
          : {}),
        to: `operand-${i}`,
        toArea: "evaluation",
        toLabel: operand.label,
        label: operand.label,
        value: operand.value,
        tone: "blue",
      }));
    case "console":
      return event.values.map((value, i) => ({
        ...origin(event.sources[i]),
        to: `console-${event.entryId}-${i}`,
        toArea: "console",
        toLabel: `Output ${i + 1}`,
        label: typeof value,
        value,
        tone: "green",
      }));
    case "function-call":
      return [
        {
          ...origin({ kind: "code", line: event.line }),
          to: `stack-${event.frameId}`,
          toArea: "stack",
          toLabel: "New frame",
          label: "call",
          value: `${event.name}(${event.args.map((v) => f(v)).join(", ")})`,
          tone: "violet",
        },
      ];
    case "function-enter":
      return event.params.map((p) => ({
        ...origin(p.source),
        to: `memory-${p.variableId}`,
        toArea: "memory",
        toLabel: p.name,
        label: p.name,
        value: p.value,
        tone: "blue",
      }));
    case "return":
      return [
        {
          ...origin(event.source),
          to: `code-${event.callerLine}`,
          toArea: "code",
          toLabel: `Caller · line ${event.callerLine}`,
          label: "return",
          value: event.value,
          tone: "amber",
        },
      ];
    case "loop-back":
      return [
        {
          from: `code-${event.line}`,
          fromArea: "code",
          fromLabel: `End of iteration ${event.iteration}`,
          to: `code-${event.conditionLine}`,
          toArea: "code",
          toLabel:
            event.loopKind === "do-while"
              ? "Run the body again"
              : "Check condition again",
          label: "execution",
          value: "↻",
          tone: "violet",
        },
      ];
    default:
      return [];
  }
}

export function getTransfers(
  event: ExecutionEvent,
  state?: RuntimeState,
): Transfer[] {
  const bindings = state?.contexts.flatMap((c) => c.variables);
  return semanticTransfers(event).map((transfer, i) => {
    // Update animations intentionally keep the pre-write value in the binding
    // until the second transfer arrives. Other reads may have been captured
    // before a later operand changed the live memory cell.
    const isUpdate =
      event.type === "assign" &&
      (event.operator === "++" || event.operator === "--");
    if (transfer.fromArea === "memory" && bindings && !isUpdate) {
      const binding = bindings.find((b) => `memory-${b.id}` === transfer.from);
      const displayedValue =
        event.type === "assign" && binding?.id === event.variableId
          ? event.previousValue
          : binding?.value;
      if (!binding || !Object.is(displayedValue, transfer.value)) {
        return {
          ...transfer,
          from: `captured-${i}`,
          fromArea: "evaluation",
          fromLabel: `${transfer.fromLabel} (captured)`,
        };
      }
    }
    // Multiple computed console arguments need separate source registers too.
    if (transfer.from === "evaluation-result-cache") {
      return { ...transfer, from: `evaluation-result-cache-${i}` };
    }
    return transfer;
  });
}

export const PICKUP_MS = 450;
export const TRAVEL_MS = 1050;
export const RECEIVE_MS = 350;
export const TRANSFER_MS = PICKUP_MS + TRAVEL_MS + RECEIVE_MS;
export const RESOLVE_MS = 400;
export type JourneyPhase =
  "source" | "travel" | "receive" | "resolve" | "settled";
export type JourneyState = {
  phase: JourneyPhase;
  active: number;
  delivered: number;
  settled: boolean;
};
export function journeyDuration(count: number) {
  return count ? count * TRANSFER_MS + RESOLVE_MS : 650;
}
export function journeyAt(elapsed: number, count: number): JourneyState {
  if (elapsed >= journeyDuration(count))
    return {
      phase: "settled",
      active: Math.max(0, count - 1),
      delivered: count,
      settled: true,
    };
  if (!count || elapsed >= count * TRANSFER_MS)
    return {
      phase: "resolve",
      active: Math.max(0, count - 1),
      delivered: count,
      settled: false,
    };
  const active = Math.min(
    count - 1,
    Math.floor(Math.max(0, elapsed) / TRANSFER_MS),
  );
  const local = Math.max(0, elapsed) - active * TRANSFER_MS;
  const phase =
    local < PICKUP_MS
      ? "source"
      : local < PICKUP_MS + TRAVEL_MS
        ? "travel"
        : "receive";
  return {
    phase,
    active,
    delivered: active + (phase === "receive" ? 1 : 0),
    settled: false,
  };
}
export function travelProgress(elapsed: number, index: number) {
  return Math.max(
    0,
    Math.min(1, (elapsed - index * TRANSFER_MS - PICKUP_MS) / TRAVEL_MS),
  );
}
