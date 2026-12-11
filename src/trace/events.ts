/** A function is a value like any other. It is plain data, so snapshots stay
    independent; two copies are the same function when their ids match. */
export type FunctionValue = {
  kind: "function";
  id: string;
  name: string;
  params: string[];
};
/** A class is a value too, like a function: its body lives in a table. */
export type ClassValue = {
  kind: "class";
  id: string;
  name: string;
  params: string[];
};
/** What a JSX expression is: a description of something to show, kept in a
    table of its own so a list of <li> does not flood the heap. */
export type ElementValue = { kind: "element"; id: string; tag: string };
/** The two modes never mix: React mode has JSX, hooks and a page. */
export type Mode = "js" | "react";
/** useState, useEffect, useRef, useReducer, useMemo and useCallback, as
    React keeps them. */
export type HookKind =
  "state" | "effect" | "ref" | "reducer" | "memo" | "callback";
export const hookNames: Record<HookKind, string> = {
  state: "useState",
  effect: "useEffect",
  ref: "useRef",
  reducer: "useReducer",
  memo: "useMemo",
  callback: "useCallback",
};
/** A setter or dispatch call that asked for a render, as the program wrote it. */
export type RenderAsk = {
  hook: HookKind;
  index: number;
  line: number;
  /** The call as written, `setCount(count + 1)`, or `setCount(…)` when long. */
  call: string;
  /** What was called: `setCount`. */
  name: string;
};
/** Why a component rendered, or did not. */
export type RenderCause =
  | { kind: "mount" }
  | {
      kind: "state";
      asked: RenderAsk[];
      /** Its parent rendered in the same flush: one render, both causes. */
      parent?: string;
    }
  | {
      kind: "parent";
      parent: string;
      changed: { name: string; before: string; after: string }[];
    }
  | { kind: "memo-skip"; parent: string };
/** The chip on a component in the Components card: why it last rendered. */
export type RenderChip = "mount" | "state" | "props" | "parent" | "skipped";
export const chipOf = (cause: RenderCause): RenderChip =>
  cause.kind === "mount"
    ? "mount"
    : cause.kind === "state"
      ? "state"
      : cause.kind === "memo-skip"
        ? "skipped"
        : cause.changed.length
          ? "props"
          : "parent";
/** A mounted component, as the Components card shows it. */
export type TreeNode = {
  id: string;
  name: string;
  props: { name: string; value: Value }[];
  /** Its hooks, in the order it calls them: that order is their identity.
      `line` is where the hook is called, `name` the variable it goes into. */
  hooks: {
    kind: HookKind;
    value: Value;
    line?: number;
    name?: string;
    /** An effect its last render asked to run after the commit. */
    due?: true;
  }[];
  children: TreeNode[];
  /** How many times it has rendered since it mounted. */
  renders: number;
  cause: RenderChip;
  /** The commit that last rendered it; the card flashes the latest one's. */
  round: number;
};
/** Something the learner did on the page; recorded, so a replay repeats it. */
export type Interaction =
  | { kind: "click"; target: string; value?: string; checked?: boolean }
  | { kind: "submit"; target: string }
  | { kind: "input"; target: string; value: string; checked?: boolean };
/** The simulated page. Text is a node of its own, tagged "#text". */
export type DomNode = {
  id: string;
  tag: string;
  attributes: { name: string; value: string }[];
  text?: string;
  /** What it listens to ("click"): names only, never the program's handler. */
  listeners: string[];
  children: DomNode[];
  /** The component instance whose output made it. */
  owner?: string;
};
/** A node the last commit touched, as the DOM card marks it. */
export type DomTouch = {
  nodeId: string;
  kind: "new" | "text" | "attribute" | "moved";
  /** text: `"0" → "2"`; attribute: `class="on"`. */
  detail?: string;
};
export type Primitive = string | number | boolean | null | undefined;
/** Arrays and objects live in the heap; a variable only holds the way there.
    Two references are the same object when their ids match. */
export type Reference = { kind: "ref"; id: string };
export type Value =
  Primitive | FunctionValue | ClassValue | ElementValue | Reference;
export type Collection = "map" | "set";
export type HeapObject = {
  id: string;
  type: "array" | "object" | Collection;
  /** An instance knows what it is: the box shows `Conta`, not "object". */
  className?: string;
  /** Arrays use "0", "1", … in order; `length` is derived, never stored. A
      map or a set files each entry under the text of its key (`keyText`);
      a map entry also carries the key itself. */
  entries: { key: string; value: Value; entryKey?: Value }[];
};
export const isCollection = (type: HeapObject["type"]): type is Collection =>
  type === "map" || type === "set";
export function isReference(value: Value): value is Reference {
  return typeof value === "object" && value !== null && value.kind === "ref";
}
export function isElementValue(value: Value): value is ElementValue {
  return (
    typeof value === "object" && value !== null && value.kind === "element"
  );
}
export function isClassValue(value: Value): value is ClassValue {
  return typeof value === "object" && value !== null && value.kind === "class";
}
export function isFunctionValue(value: Value): value is FunctionValue {
  return (
    typeof value === "object" && value !== null && value.kind === "function"
  );
}
export type BindingKind = "let" | "const" | "var" | "parameter" | "function";
export type Source =
  | { kind: "code"; line: number }
  | { kind: "memory"; id: string }
  | { kind: "input"; id: string }
  /** A whole object (no key), or one of its entries. */
  | {
      kind: "heap";
      id: string;
      key?: string;
      /** An entry of a map or a set, which has no positions. */
      collection?: Collection;
      /** A map's key rather than its value. */
      part?: "key";
    }
  | { kind: "evaluation" }
  | { kind: "return"; line: number };
export type Evaluated = { value: Value; source: Source };
export type Operand = Evaluated & { label: string };
export type LoopKind = "while" | "for" | "do-while" | "for-of" | "for-in";
export type LoopStage =
  "initialize" | "condition" | "body" | "update" | "back" | "exit";

type EventPayload =
  | {
      type: "input-request";
      requestId: string;
      message: string;
      defaultValue: string;
      kind?: InputKind;
    }
  | {
      type: "input-response";
      requestId: string;
      /** Text for prompt, true or false for confirm, undefined for alert. */
      value: string | boolean | null | undefined;
      kind?: InputKind;
    }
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
  | {
      type: "console";
      values: Value[];
      sources: Source[];
      entryId: string;
      level?: ConsoleLevel;
    }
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
  | {
      type: "heap-allocate";
      /** The class of a new instance, when it has one. */
      className?: string;
      /** A box React or the page makes, not an instance of the program's class. */
      builtin?: "props" | "dom";
      objectId: string;
      objectType: HeapObject["type"];
      value: Reference;
    }
  | {
      type: "property-read";
      objectId: string;
      key: string;
      value: Value;
      /** The code that reads it (`xs[1]`), when a program line does. */
      expression?: string;
      collection?: Collection;
      entryKey?: Value;
      /** A search looks at this entry: is it the value it wants? */
      compared?: { with: Value; equal: boolean };
      /** A map entry a loop takes as `[k, v]`, with no pair box drawn. */
      pair?: boolean;
      /** A map's key rather than its value. */
      part?: "key";
      /** A property of a map or a set (`size`), which is not an entry. */
      propertyOf?: Collection;
    }
  | {
      type: "property-write";
      objectId: string;
      key: string;
      previousValue: Value;
      value: Value;
      source: Source;
      collection?: Collection;
      entryKey?: Value;
    }
  | {
      /** A map or a set finds a key in one step, or finds it missing. */
      type: "lookup";
      objectId: string;
      collection: Collection;
      method: string;
      /** The text the key is filed under, the row it would be in. */
      key: string;
      entryKey: Value;
      found: boolean;
      /** What the call answers: the value, or true / false. */
      value: Value;
    }
  | {
      type: "property-delete";
      objectId: string;
      /** An array loses its last entry; an object loses a property. */
      objectType: HeapObject["type"];
      key: string;
      previousValue: Value;
    }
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
  | {
      /** Work put in a queue: a timer that was set, a reaction lined up. */
      type: "queued";
      queue: "microtask" | "timer";
      label: string;
      due?: number;
      timerId?: string;
    }
  | {
      /** Work taken out of a queue and run; `at` is the clock by then. */
      type: "dequeued";
      queue: "microtask" | "timer";
      label: string;
      at: number;
      moved?: boolean;
    }
  | {
      /** A component runs: the first time, or because something changed. */
      type: "render";
      instanceId: string;
      name: string;
      cause: RenderCause;
      /** Its key is its place in the list, and new props came to the state
          that stayed at that place. */
      placeKey?: string;
    }
  | {
      /** React found the state the same: before rendering (early), or after,
          when it keeps the last output and renders no child. */
      type: "render-bailout";
      instanceId: string;
      name: string;
      early?: true;
    }
  | {
      /** The code that asked for updates is over: React takes them all and
          renders once. */
      type: "batch";
      round: number;
      /** How many setter and dispatch calls asked for this render. */
      updates: number;
      /** The components whose own state asked for it. */
      components: { id: string; name: string }[];
    }
  | {
      /** Before the commit: React compares the new description with the
          page. What differs is filled in from what the commit then touches,
          so the two can never disagree. */
      type: "compare";
      round: number;
      /** The first render: nothing on the page to compare with. */
      first?: true;
      /** The nodes that differ, outermost only: a new node's own children
          are part of it. */
      nodes: string[];
      /** The tags of the nodes that leave. */
      removed: string[];
    }
  | {
      /** React.memo compared the props and kept the last render's output. */
      type: "render-skip";
      instanceId: string;
      name: string;
      cause: Extract<RenderCause, { kind: "memo-skip" }>;
    }
  | {
      type: "hook-state";
      /** The component whose hook it is. */
      instanceId: string;
      index: number;
      value: Value;
      /** A box's contents, short, as the step's words show them. */
      preview?: string;
      first: boolean;
      /** useState when absent. */
      hook?: HookKind;
      /** useMemo, useCallback: the dependencies were the same, nothing ran. */
      kept?: true;
      /** useMemo, useCallback: no dependency list, so every render. */
      everyRender?: true;
    }
  | {
      type: "state-queue";
      name: string;
      instanceId: string;
      index: number;
      value: Value;
      /** What the call was given, as the program wrote it: `c => c + 1`. */
      code?: string;
      /** A box's contents, short, as the step's words show them. */
      preview?: string;
      /** The value it already has, by Object.is: React asks for no render. */
      same?: boolean;
      /** What that same value is, when it is a box: how to make a new one. */
      sameBox?: "array" | "object" | "map" | "set";
      /** useReducer's dispatch: the value is an action, not the new state. */
      dispatch?: boolean;
      /** The same value as the request before it, both worked out from this
          render's `name`, which holds `value`. */
      repeat?: { name: string; value: Value };
      /** A function made in an earlier render: it read an old value. */
      stale?: StaleRead;
      /** The request again as an updater, which reads the newest value:
          `setN(n => n + 1)`. */
      updater?: string;
      /** The box was changed in place after the page last showed it: what the
          page shows, and what the box already holds. */
      carried?: { shown: string; holds: string };
    }
  | {
      type: "interaction";
      kind: "click" | "input" | "submit";
      target: string;
      tag: string;
      typed?: string;
      checked?: boolean;
    }
  | {
      type: "effect-run";
      name: string;
      instanceId: string;
      index: number;
      /** Which effect of its component, counting effects only, and how many. */
      ordinal: number;
      count: number;
      /** Why it is due: the first commit, no dependency list, or one changed. */
      reason: "mount" | "every-render" | "changed";
      /** The dependency that changed, as the program wrote it. */
      changed?: { code: string; before: Value; after: Value };
    }
  | {
      type: "effect-cleanup";
      name: string;
      instanceId: string;
      index: number;
      ordinal: number;
      count: number;
      /** Made by an earlier render: the values it still sees. */
      stale?: StaleRead[];
    }
  | { type: "dom-move"; nodeId: string; tag: string; to: number }
  | { type: "wait-interaction" }
  | { type: "submit-reload"; target: string }
  | { type: "dom-text"; nodeId: string; text: string; previous: string }
  | { type: "dom-attribute"; nodeId: string; name: string; value: string }
  | { type: "dom-remove"; nodeId: string; tag: string }
  | { type: "dom-focus"; nodeId: string; tag: string; blur?: boolean }
  | {
      /** JSX became an element: a description, not yet a thing on the page. */
      type: "element";
      tag: string;
      value: ElementValue;
    }
  | {
      /** Commit: a node appears on the page, with the text it holds. */
      type: "dom-create";
      nodeId: string;
      tag: string;
      text: string;
    }
  | {
      /** A function stepped aside at `await`, leaving the stack free. */
      type: "await";
      name: string;
      value: Value;
    }
  | { type: "complete" }
  /** The program's own error ended it here: nothing after this line runs. */
  | { type: "error"; message: string };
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
/** console.error, warn and info; console.log and debug have none. */
export type ConsoleLevel = "error" | "warn" | "info";
export type ConsoleEntry = {
  id: string;
  values: Value[];
  line: number;
  level?: ConsoleLevel;
  /** How each object looked when it was printed; later changes do not rewrite
      what the console already showed. */
  previews?: (string | undefined)[];
};
/** prompt() asks for text, confirm() for OK or Cancel, alert() only waits. */
export type InputKind = "prompt" | "confirm" | "alert";
export type InputRequest = {
  id: string;
  index: number;
  message: string;
  defaultValue: string;
  line: number;
  /** prompt when absent. */
  kind?: InputKind;
};
export type InputEntry = InputRequest & { value?: string | null };
export type InterpreterOptions = {
  inputs?: readonly (string | null)[];
  mode?: Mode;
  /** React mode: the clicks so far, in order. */
  interactions?: readonly Interaction[];
};
export type RuntimeState = {
  contexts: ContextSnapshot[];
  stack: StackFrame[];
  console: ConsoleEntry[];
  inputs: InputEntry[];
  heap: HeapObject[];
  /** React mode only: the mounted components and the simulated page. */
  react?: {
    tree: TreeNode[];
    dom: DomNode[];
    /** The latest commit: each render() and each flush of state. */
    round: number;
    /** What the latest commit that changed the page changed. */
    touched: { round: number; nodes: DomTouch[]; removed: string[] };
    /** The nodes a ref reached, and the heap box that stands for each. */
    refs: { nodeId: string; box: string }[];
    /** The node the program gave the focus to, with focus(). */
    focused?: string;
  };
  /** Virtual time, and the work the event loop still has to do. */
  clock: { now: number; microtasks: Waiting[]; timers: Waiting[] };
};
/** What is waiting, and when the clock says it is due. */
export type Waiting = { id: string; label: string; due?: number };
export type TraceStep = { event: ExecutionEvent; state: RuntimeState };
export type Trace = {
  steps: TraceStep[];
  /**
   * "runtime": the program failed while it ran; its steps lead up to the
   * failure and end on an "error" step. "syntax": it never ran. "limit": the
   * visualizer cannot show it (unsupported syntax, or a budget ran out).
   */
  error?: {
    message: string;
    line?: number;
    kind: "runtime" | "syntax" | "limit";
  };
  pendingInput?: InputRequest;
  /** React mode: the page is up and waiting for the learner to do something. */
  pendingInteraction?: boolean;
};
export const initialState: RuntimeState = {
  contexts: [{ id: "global", name: "Global", kind: "global", variables: [] }],
  stack: [{ id: "global", name: "global", label: "global()", callerLine: 1 }],
  console: [],
  inputs: [],
  heap: [],
  clock: { now: 0, microtasks: [], timers: [] },
};
/** What a value is, in one word: an instance says its class. */
export function valueLabel(value: Value, heap?: HeapObject[]): string {
  const box = isReference(value)
    ? heap?.find((h) => h.id === value.id)
    : undefined;
  return box?.className ?? valueType(value, heap);
}
/** With the heap at hand an object prints its contents; without it, its address. */
/**
 * The text a map or a set files a key under. Two keys get the same text
 * exactly when SameValueZero calls them equal: `1` and `"1"` differ, `NaN`
 * meets `NaN`, `-0` is `0`, and two boxes are two keys.
 */
export function keyText(value: Value): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number")
    return Object.is(value, -0) ? "0" : String(value);
  if (isReference(value)) return value.id;
  if (isFunctionValue(value))
    return `ƒ ${value.name || "anonymous"} ${value.id}`;
  if (isClassValue(value)) return `class ${value.name} ${value.id}`;
  if (isElementValue(value)) return `<${value.tag}> ${value.id}`;
  return String(value);
}
/** An entry in words: `#1[0]`, `#2[name]`, `#3 entry "ana"`, `#5 value 2`. */
export function entryLabel(
  objectId: string,
  key: string,
  collection?: Collection,
): string {
  return collection === "map"
    ? `${objectId} entry ${key}`
    : collection === "set"
      ? `${objectId} value ${key}`
      : `${objectId}[${key}]`;
}
/** `Map(2) {"a" => 1}` and `Set(2) {1, 2}`, as the console writes them. */
function collectionText(object: HeapObject, inner: (v: Value) => string) {
  const parts = object.entries.map((e) =>
    object.type === "map"
      ? `${inner(e.entryKey)} => ${inner(e.value)}`
      : inner(e.value),
  );
  return `${object.className}(${object.entries.length}) {${parts.join(", ")}}`;
}
/** A name a function from an earlier render still sees: its value then,
    and the latest render's. */
export type StaleRead = { name: string; was: Value; now: Value };
/** A box as a short line of what it holds, boxes inside included, as the
    console prints it: `[{id: 1, text: "milk"}]`, not `→ #17`. Past a few
    dozen characters it is cut, since the Heap card has the rest. */
export function previewValue(value: Value, heap: HeapObject[]): string {
  return shortText(consoleText(value, heap));
}
export const shortText = (text: string) =>
  text.length > 48 ? `${text.slice(0, 47)}…` : text;
export function formatValue(value: Value, heap?: HeapObject[]): string {
  if (isReference(value)) {
    const object = heap?.find((h) => h.id === value.id);
    if (!object) return `→ ${value.id}`;
    // One level deep: what is inside an inner object is one arrow away.
    const inner = (v: Value) => formatValue(v);
    if (isCollection(object.type)) return collectionText(object, inner);
    const entries = object.entries
      .map((e) => `${e.key}: ${inner(e.value)}`)
      .join(", ");
    return object.type === "array"
      ? `[${object.entries.map((e) => inner(e.value)).join(", ")}]`
      : `${object.className ? `${object.className} ` : ""}{${entries}}`;
  }
  if (isClassValue(value)) return `class ${value.name}`;
  if (isElementValue(value)) return `<${value.tag}>`;
  if (isFunctionValue(value))
    return `ƒ ${value.name || "anonymous"}(${value.params.join(", ")})`;
  if (typeof value === "string") return JSON.stringify(value);
  if (Object.is(value, -0)) return "-0";
  return String(value);
}
/**
 * A value as the console prints it. Memory and the heap show one level and an
 * arrow, because the arrows are drawn; the console is what the program
 * printed, so it shows what is inside, as console.log does: five levels
 * down, and a box met again inside itself as [Circular].
 */
export function consoleText(
  value: Value,
  heap: HeapObject[],
  depth = 1,
  path = new Set<string>(),
): string {
  const object = isReference(value)
    ? heap.find((h) => h.id === value.id)
    : undefined;
  if (!object) return formatValue(value);
  const name = object.className ? `${object.className} ` : "";
  if (path.has(object.id)) return "[Circular]";
  if (depth > 5)
    return object.type === "array"
      ? "[…]"
      : isCollection(object.type)
        ? `${object.className}(${object.entries.length}) {…}`
        : `${name}{…}`;
  path.add(object.id);
  const inner = (v: Value) => consoleText(v, heap, depth + 1, path);
  const text = isCollection(object.type)
    ? collectionText(object, inner)
    : object.type === "array"
      ? `[${object.entries.map((e) => inner(e.value)).join(", ")}]`
      : `${name}{${object.entries.map((e) => `${e.key}: ${inner(e.value)}`).join(", ")}}`;
  path.delete(object.id);
  return text;
}
export function valueType(value: Value, heap?: HeapObject[]): string {
  if (isReference(value))
    return heap?.find((h) => h.id === value.id)?.type ?? "object";
  return value === null
    ? "null"
    : isClassValue(value)
      ? "class"
      : isElementValue(value)
        ? "element"
        : isFunctionValue(value)
          ? "function"
          : typeof value;
}
