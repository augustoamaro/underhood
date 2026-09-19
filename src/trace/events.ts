/** A function is a value like any other. It is plain data, so snapshots stay
    independent; two copies are the same function when their ids match. */
export type FunctionValue = {
  kind: "function";
  id: string;
  name: string;
  params: string[];
};
export type Primitive = string | number | boolean | null | undefined;
export type Value = Primitive | FunctionValue;
export function isFunctionValue(value: Value): value is FunctionValue {
  return typeof value === "object" && value !== null;
}
export type BindingKind = "let" | "const" | "var" | "parameter" | "function";
export type Source =
  | { kind: "code"; line: number }
  | { kind: "memory"; id: string }
  | { kind: "input"; id: string }
  | { kind: "evaluation" }
  | { kind: "return"; line: number };
export type Evaluated = { value: Value; source: Source };
export type Operand = Evaluated & { label: string };
export type LoopKind = "while" | "for" | "do-while";
export type LoopStage =
  "initialize" | "condition" | "body" | "update" | "back" | "exit";

type EventPayload =
  | {
      type: "input-request";
      requestId: string;
      message: string;
      defaultValue: string;
    }
  | { type: "input-response"; requestId: string; value: string | null }
  | {
      type: "interpolate";
      expression: string;
      segments: string[];
      operands: Operand[];
      value: string;
    }
  | {
      type: "declare";
      name: string;
      value: Value;
      kind: BindingKind;
      variableId: string;
      source: Source;
      /** A `var` announced at the top of its function, before its line runs. */
      hoisted?: boolean;
    }
  | { type: "read"; name: string; value: Value; variableId: string }
  | {
      type: "assign";
      operator: string;
      name: string;
      previousValue: Value;
      value: Value;
      variableId: string;
      source: Source;
    }
  | {
      type: "evaluate";
      expression: string;
      resolved: string;
      value: Value;
      operands: Operand[];
    }
  | {
      type: "condition";
      expression: string;
      resolved: string;
      result: boolean;
      operands: Operand[];
      loopId?: string;
      loopKind?: LoopKind;
      /** The test of a `a ? b : c` expression rather than of a statement. */
      ternary?: boolean;
      /** One `case` being compared with the value of a `switch`. */
      switchCase?: boolean;
    }
  | { type: "branch"; result: boolean; branch: "then" | "else" | "skip" }
  | {
      type:
        | "loop-initialize"
        | "loop-body-enter"
        | "loop-update"
        | "loop-back"
        | "loop-break"
        | "loop-continue"
        | "loop-exit";
      loopId: string;
      loopKind: LoopKind;
      iteration: number;
      /** Where execution goes next: the condition, or a do…while body. */
      conditionLine: number;
      /** Only on loop-exit: a break leaves while the condition still holds. */
      reason?: "condition" | "break";
    }
  | { type: "console"; values: Value[]; sources: Source[]; entryId: string }
  | { type: "function-declare"; name: string; variableId: string }
  | {
      type: "function-call";
      name: string;
      args: Value[];
      sources: Source[];
      frameId: string;
    }
  | {
      type: "function-enter";
      name: string;
      params: {
        name: string;
        value: Value;
        variableId: string;
        source: Source;
      }[];
      frameId: string;
    }
  | {
      type: "return";
      functionName: string;
      value: Value;
      source: Source;
      callerLine: number;
    }
  | {
      type: "function-exit";
      name: string;
      frameId: string;
      callerLine: number;
      /** What the call evaluates to, now that it has returned. */
      value: Value;
    }
  | { type: "scope-exit"; name: string }
  | { type: "throw"; value: Value; source: Source }
  | {
      type: "catch";
      value: Value;
      name?: string;
      variableId?: string;
      /** Calls abandoned on the way from the throw to this catch. */
      unwound: number;
    }
  | { type: "finally" }
  | { type: "switch-break" }
  | { type: "complete" };
export type ExecutionEvent = EventPayload & {
  id: number;
  line: number;
  contextId: string;
  /** Columns of the code this event is about, within its line. */
  span?: { start: number; end: number };
};
export type EventInput = EventPayload & { line: number; contextId?: string };

export type VariableSnapshot = {
  id: string;
  name: string;
  value: Value;
  kind: BindingKind;
  /** For a function value: the context it was created in, and remembers. */
  scopeId?: string;
};
export type ContextSnapshot = {
  id: string;
  name: string;
  /** "closure": a scope whose code has finished but which a function still
      remembers. */
  kind: "global" | "function" | "block" | "closure";
  variables: VariableSnapshot[];
  /** Only for closures: the variables through which it can still be reached. */
  keptAliveBy?: string[];
};
export type StackFrame = {
  id: string;
  name: string;
  label: string;
  callerLine: number;
};
export type ConsoleEntry = { id: string; values: Value[]; line: number };
export type InputRequest = {
  id: string;
  index: number;
  message: string;
  defaultValue: string;
  line: number;
};
export type InputEntry = InputRequest & { value?: string | null };
export type InterpreterOptions = { inputs?: readonly (string | null)[] };
export type RuntimeState = {
  contexts: ContextSnapshot[];
  stack: StackFrame[];
  console: ConsoleEntry[];
  inputs: InputEntry[];
};
export type TraceStep = { event: ExecutionEvent; state: RuntimeState };
export type Trace = {
  steps: TraceStep[];
  error?: { message: string; line?: number };
  pendingInput?: InputRequest;
};
export const initialState: RuntimeState = {
  contexts: [{ id: "global", name: "Global", kind: "global", variables: [] }],
  stack: [{ id: "global", name: "global", label: "global()", callerLine: 1 }],
  console: [],
  inputs: [],
};
export function formatValue(value: Value): string {
  if (isFunctionValue(value))
    return `ƒ ${value.name || "anonymous"}(${value.params.join(", ")})`;
  if (typeof value === "string") return JSON.stringify(value);
  if (Object.is(value, -0)) return "-0";
  return String(value);
}
export function valueType(value: Value): string {
  return value === null
    ? "null"
    : isFunctionValue(value)
      ? "function"
      : typeof value;
}
