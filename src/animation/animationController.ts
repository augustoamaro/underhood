import {
  entryLabel,
  formatValue,
  type ExecutionEvent,
  type Source,
  type Value,
  type RuntimeState,
} from "../trace/events";
import { attributeValue } from "../trace/domValue";

export type Area =
  | "code"
  | "memory"
  | "evaluation"
  | "stack"
  | "console"
  | "input"
  | "heap"
  | "loop"
  | "components"
  | "browser";
export const areaLabels: Record<Area, string> = {
  code: "Source code",
  memory: "Memory",
  evaluation: "Expression lab",
  stack: "Call stack",
  console: "Console",
  input: "Program input",
  heap: "Heap",
  loop: "Event loop",
  components: "Components",
  browser: "Browser",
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
            : `heap-${source.id}:${source.key}${source.part === "key" ? ":key" : ""}`,
        fromArea: "heap",
        fromLabel:
          source.key === undefined
            ? source.id
            : entryLabel(source.id, source.key, source.collection),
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
    case "interaction":
      return [
        {
          from: `dom-${event.target}`,
          fromArea: "browser",
          fromLabel: `<${event.tag}>`,
          to: `code-${event.line}`,
          toArea: "code",
          toLabel: `Handler · line ${event.line}`,
          label:
            event.kind === "click"
              ? "onClick"
              : event.kind === "submit"
                ? "onSubmit"
                : "onChange",
          value:
            event.kind === "input"
              ? (event.checked ?? event.typed)
              : event.kind,
          tone: "blue",
        },
      ];
    // React mode: a render goes to the Components card, a commit to the page.
    case "render":
      return [
        {
          ...origin({ kind: "code", line: event.line }),
          to: `component-${event.instanceId}`,
          toArea: "components",
          toLabel: `<${event.name}>`,
          label: "render",
          value: event.name,
          tone: "violet",
        },
      ];
    case "dom-create":
      return [
        {
          ...origin({ kind: "code", line: event.line }),
          to: `dom-${event.nodeId}`,
          toArea: "browser",
          toLabel: `<${event.tag}>`,
          label: "commit",
          value: event.text || `<${event.tag}>`,
          tone: "green",
        },
      ];
    case "dom-text":
    case "dom-attribute":
    case "dom-move":
    case "dom-focus":
    case "dom-remove":
      return [
        {
          ...origin({ kind: "code", line: event.line }),
          to: "browser-page",
          toArea: "browser",
          toLabel: "Page",
          // Focus is a call on the node itself, not something React commits.
          label: event.type === "dom-focus" ? "focus" : "commit",
          value:
            event.type === "dom-text"
              ? event.text
              : event.type === "dom-attribute"
                ? attributeValue(event.name, event.value)
                : `<${event.tag}>`,
          tone: event.type === "dom-remove" ? "rose" : "green",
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
    case "lookup":
      return [
        {
          // From the row that holds the key, or from the box when none does.
          ...origin(
            event.found
              ? {
                  kind: "heap",
                  id: event.objectId,
                  key: event.key,
                  collection: event.collection,
                }
              : { kind: "heap", id: event.objectId },
          ),
          to: "evaluation-read",
          toArea: "evaluation",
          toLabel: "Look up",
          label: entryLabel(event.objectId, event.key, event.collection),
          value: event.value,
          tone: "blue",
        },
      ];
    case "property-read":
      return [
        {
          ...origin({
            kind: "heap",
            id: event.objectId,
            key: event.key,
            collection: event.collection,
            ...(event.part ? { part: event.part } : {}),
          }),
          to: "evaluation-read",
          toArea: "evaluation",
          toLabel: "Read value",
          label: entryLabel(event.objectId, event.key, event.collection),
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
          toLabel: entryLabel(event.objectId, event.key, event.collection),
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
    // Going back up a loop moves no value: the code card shows it, in its gutter.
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
/** The trip when nothing has been measured yet, and the pace of every trip. */
export const TRAVEL_MS = 1050;
export const RECEIVE_MS = 350;
export const TRANSFER_MS = PICKUP_MS + TRAVEL_MS + RECEIVE_MS;
export const RESOLVE_MS = 400;
/**
 * A value moves at a steady pace, so a far card takes longer to reach instead
 * of making the value fly. At a fixed time per trip a rail across the canvas
 * went by too fast to read what was travelling on it; slowing the whole
 * program down to follow one long trip is what the speed control is not for.
 */
const PIXELS_PER_SECOND = 340;
export const MIN_TRAVEL_MS = 900;
export const MAX_TRAVEL_MS = 3600;
export function travelMsFor(railLength: number): number {
  if (!Number.isFinite(railLength)) return TRAVEL_MS;
  return Math.max(
    MIN_TRAVEL_MS,
    Math.min(MAX_TRAVEL_MS, (railLength / PIXELS_PER_SECOND) * 1000),
  );
}
export type JourneyPhase =
  "source" | "travel" | "receive" | "resolve" | "settled";
export type JourneyState = {
  phase: JourneyPhase;
  active: number;
  delivered: number;
  settled: boolean;
};
/** How long each transfer of a step travels; a bare count means the default. */
export type Travels = number | readonly number[];
const each = (travels: Travels): readonly number[] =>
  typeof travels === "number"
    ? Array.from({ length: travels }, () => TRAVEL_MS)
    : travels;
const transferMs = (travel: number) => PICKUP_MS + travel + RECEIVE_MS;
/** When transfer `index` starts, counted from the beginning of the step. */
const startOf = (list: readonly number[], index: number) =>
  list.slice(0, index).reduce((sum, travel) => sum + transferMs(travel), 0);
export function journeyDuration(travels: Travels) {
  const list = each(travels);
  return list.length ? startOf(list, list.length) + RESOLVE_MS : 650;
}
export function journeyAt(elapsed: number, travels: Travels): JourneyState {
  const list = each(travels);
  const count = list.length;
  if (elapsed >= journeyDuration(list))
    return {
      phase: "settled",
      active: Math.max(0, count - 1),
      delivered: count,
      settled: true,
    };
  if (!count || elapsed >= startOf(list, count))
    return {
      phase: "resolve",
      active: Math.max(0, count - 1),
      delivered: count,
      settled: false,
    };
  const now = Math.max(0, elapsed);
  let active = 0;
  while (active < count - 1 && now >= startOf(list, active + 1)) active++;
  const local = now - startOf(list, active);
  const phase =
    local < PICKUP_MS
      ? "source"
      : local < PICKUP_MS + list[active]
        ? "travel"
        : "receive";
  return {
    phase,
    active,
    delivered: active + (phase === "receive" ? 1 : 0),
    settled: false,
  };
}
export function travelProgress(
  elapsed: number,
  index: number,
  travels?: Travels,
) {
  const list = each(travels ?? index + 1);
  const travel = list[index] ?? TRAVEL_MS;
  return Math.max(
    0,
    Math.min(1, (elapsed - startOf(list, index) - PICKUP_MS) / travel),
  );
}
