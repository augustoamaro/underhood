import * as t from "@babel/types";
import {
  errorTypeOf,
  errorTypes,
  parseCode,
  InterpreterError,
  ToolLimitError,
  unsupported,
} from "../parser/parseCode";
import { Environment } from "./environment";
import { domValue } from "../trace/domValue";
import { asText, binaryOperation } from "./evaluateExpression";
import {
  conversions,
  drawsFor,
  models,
  namespaces,
  numberMethods,
  stringMethods,
} from "./primitives";
import {
  type Collection,
  type HookKind,
  type InputKind,
  type ConsoleLevel,
  consoleText,
  formatValue,
  previewValue,
  shortText,
  entryLabel,
  hookNames,
  isClassValue,
  isCollection,
  keyText,
  isElementValue,
  isFunctionValue,
  isReference,
  type ClassValue,
  type DomNode,
  type Interaction,
  type DomTouch,
  type ElementValue,
  type FunctionValue,
  type HeapObject,
  type Reference,
  type RenderAsk,
  type RenderCause,
  type StaleRead,
  chipOf,
  type Evaluated,
  type EventInput,
  type Operand,
  type Primitive,
  type RuntimeState,
  type Source,
  type Trace,
  type TreeNode,
  type TraceStep,
  type Value,
  type InputRequest,
  type InterpreterOptions,
  type LoopKind,
} from "../trace/events";

/** A heap object while the program runs; snapshots hold frozen copies. */
type HeapBox = {
  id: string;
  type: HeapObject["type"];
  /** An instance knows its class, by name for the card and by id for lookup. */
  className?: string;
  classId?: string;
  entries: Map<string, Value>;
  /** A map's keys, filed under the same text as its entries. */
  keys?: Map<string, Value>;
};
type Call = t.CallExpression | t.OptionalCallExpression;
type Member = t.MemberExpression | t.OptionalMemberExpression;
/** Where an optional chain stopped: the null or undefined a `?.` met. */
type Stop = { stopped: Evaluated; link: t.Node };
/** One item of a walk: a value, and the read that took it, if any. */
type WalkItem = Evaluated & {
  read?: {
    objectId: string;
    key: string;
    collection?: Collection;
    part?: "key";
  };
  /** A map entry: JavaScript hands over a new [key, value] pair. */
  pair?: { objectId: string; key: Evaluated; value: Evaluated };
};
/** What for…of, a spread or a constructor goes through, read live. */
type Walk = { walked: Evaluated; next: () => WalkItem | undefined };
/** What one JSX expression described: kept in a table, not in the heap. */
type ElementRecord = {
  type: string | FunctionValue;
  tag: string;
  key?: string;
  /** The key is written as one name: `key={i}`. */
  bareKey?: true;
  /** Each key in its list is its place, 0, 1, 2: what `key={i}` gives. */
  indexKey?: true;
  props: [string, Value][];
  children: (ElementValue | string | number)[];
  /** How many empty places ({cond && <B />} while cond is false) stood
      right before each child, and, at children.length, after the last. React
      keeps those places, so what follows keeps its own. */
  holes?: number[];
  node: t.Node;
};
/** The description once every component in it has run. `from` is what stood
    in the same place last render, when it can be kept; `place` is where an
    unkeyed child stood among its siblings, empty places counted. */
type Rendered = { place?: number } & (
  | { kind: "text"; text: string; dom?: DomNode; from?: Rendered }
  | {
      kind: "host";
      record: ElementRecord;
      children: Rendered[];
      dom?: DomNode;
      from?: Rendered;
    }
  /** Its output is always read from the instance: a component that renders
      again on its own replaces it there, not in its parent's list. */
  | { kind: "component"; instance: Instance }
);
/** A mounted component: what React keeps for it between renders. */
type Instance = {
  node: TreeNode;
  record: ElementRecord;
  /** What the JSX named: the component, or memo's wrapper around it. */
  type: FunctionValue;
  /** What runs: the component itself. */
  fn: FunctionValue;
  hooks: {
    kind: HookKind;
    value: Value;
    pending: Value[];
    /** An effect: what to run, what it depends on, what it left to clean. */
    fn?: FunctionValue;
    deps?: Value[];
    cleanup?: FunctionValue;
    due?: boolean;
    /** Why the effect is due, told when it runs. */
    reason?: "mount" | "every-render" | "changed";
    changed?: { code: string; before: Value; after: Value };
    /** State: the name the last request since the render worked from. */
    readName?: string;
  }[];
  cursor: number;
  dirty: boolean;
  /** What its own setters and dispatches asked for since it last rendered. */
  asked: RenderAsk[];
  rendered: Rendered[];
  /** The scopes each render called its hooks from, oldest render first: a
      function made in one still sees that render's values. */
  scopes: Environment[][];
  /** What each state box held when the page last showed it, as text. */
  shown: (string | undefined)[];
  /** Where each hook is called, by its place in the list. */
  hookLines: number[];
  /** The variable each hook's result goes into, when it goes into one. */
  hookNames: (string | undefined)[];
};
/** As many components as the map holds on one screen (UH-58). */
const COMPONENT_LIMIT = 50;
/** As many nodes as the page and the DOM card hold. */
const PAGE_NODE_LIMIT = 150;
/** What may appear on the simulated page; everything else is refused by name. */
const TAGS = new Set(
  (
    "div span p h1 h2 h3 ul ol li button input label strong em section form " +
    "select option textarea"
  ).split(" "),
);
const ATTRIBUTES = new Set(
  "className id type value placeholder checked disabled style".split(" "),
);
const LISTENERS = new Set(["onClick", "onChange", "onSubmit"]);
/** JSX text as React reads it: lines trimmed, empty ones dropped, joined. */
function jsxText(raw: string): string {
  const lines = raw.split(/\r\n|\n|\r/);
  return lines
    .map((line, i) => {
      let text = line.replace(/\t/g, " ");
      if (i > 0) text = text.replace(/^ +/, "");
      if (i < lines.length - 1) text = text.replace(/ +$/, "");
      return text;
    })
    .filter((line, i) => line || (lines.length === 1 && i === 0))
    .join(" ");
}
/** What a function paused at `await` hands to whoever is driving it. */
type Pause = { awaited: Value; name: string; node: t.Node };
/**
 * A step of the interpreter. It runs on a stack of its own, so a function can
 * stop at `await` and be carried on later, which is what the event loop needs.
 */
type Run<T> = Generator<Pause, T, Evaluated>;
/** An async call that has been paused: its run, and the state it left. */
type Coroutine = {
  run: Run<Evaluated>;
  name: string;
  frames: RuntimeState["stack"];
  environment: Environment;
  base: number;
};
type ClassInfo = {
  id: string;
  name: string;
  parentId?: string;
  environment: Environment;
  constructorFn?: FunctionValue;
  methods: Map<string, FunctionValue>;
  fields: t.ClassProperty[];
  /** JavaScript's own: an error carries a message, a promise settles, a
      node of the page can take the focus. */
  builtin?: "error" | "promise" | "dom" | "props" | Collection;
};

/** A key JavaScript treats as a whole number: an array index. */
const isIndex = (key: string) =>
  /^(0|[1-9]\d*)$/.test(key) && Number(key) < 4294967295;
/** An object lists whole-number keys first, smallest first, then the rest in
    the order they arrived. That is the order for…in and Object.keys see. */
function jsOrder(entries: [string, Value][]): [string, Value][] {
  const numbered = entries.filter(([key]) => isIndex(key));
  if (!numbered.length) return entries;
  numbered.sort((a, b) => Number(a[0]) - Number(b[0]));
  return [...numbered, ...entries.filter(([key]) => !isIndex(key))];
}
/** `+=` computes with `+`; `??=` decides with `??`. */
const operatorOf = (assignment: string) => assignment.slice(0, -1);
const logical = (assignment: string) =>
  ["??=", "||=", "&&="].includes(assignment);
/** The same value, as a box sees it: references and functions by identity. */
/** The names an expression reads now; a function inside it reads later. */
function readNames(node: t.Node, out: string[] = []): string[] {
  if (t.isIdentifier(node)) out.push(node.name);
  else if (t.isMemberExpression(node)) {
    readNames(node.object, out);
    if (node.computed) readNames(node.property, out);
  } else if (t.isObjectProperty(node)) {
    if (node.computed) readNames(node.key, out);
    readNames(node.value, out);
  } else if (!t.isFunction(node))
    for (const key of t.VISITOR_KEYS[node.type] ?? []) {
      const child = (node as unknown as Record<string, unknown>)[key];
      for (const one of Array.isArray(child) ? child : [child])
        if (one && typeof one === "object" && "type" in one)
          readNames(one as t.Node, out);
    }
  return out;
}
const sameValue = (a: Value, b: Value) =>
  (isReference(a) && isReference(b)) ||
  (isFunctionValue(a) && isFunctionValue(b)) ||
  (isElementValue(a) && isElementValue(b))
    ? a.id === b.id
    : Object.is(a, b);
/**
 * Merge sort: stable, like JavaScript's own, and it asks few questions, which
 * matters when every question is a call the learner watches. `after(a, b)`
 * says whether a belongs after b.
 */
function* mergeSort<T>(
  list: T[],
  after: (a: T, b: T) => Run<boolean>,
): Run<T[]> {
  if (list.length < 2) return list;
  const middle = list.length >> 1;
  const left = yield* mergeSort(list.slice(0, middle), after);
  const right = yield* mergeSort(list.slice(middle), after);
  const out: T[] = [];
  while (left.length && right.length)
    out.push(
      (yield* after(left[0], right[0])) ? right.shift()! : left.shift()!,
    );
  return [...out, ...left, ...right];
}

/** A trace longer than this is more than anyone will step through. */
export const MAX_EVENTS = 5_000;
const MAX_OPERATIONS = 50_000;
const MAX_OBJECTS = 200;
const MAX_ENTRIES = 100;
/** CSS properties that take a bare number: React adds no px to these. */
const UNITLESS = new Set([
  "opacity",
  "fontWeight",
  "lineHeight",
  "zIndex",
  "flex",
  "flexGrow",
  "flexShrink",
  "order",
  "zoom",
]);
/** The class a node of the page belongs to, as a browser names it. */
const DOM_CLASSES: Record<string, string> = {
  div: "HTMLDivElement",
  span: "HTMLSpanElement",
  p: "HTMLParagraphElement",
  h1: "HTMLHeadingElement",
  h2: "HTMLHeadingElement",
  h3: "HTMLHeadingElement",
  ul: "HTMLUListElement",
  ol: "HTMLOListElement",
  li: "HTMLLIElement",
  button: "HTMLButtonElement",
  input: "HTMLInputElement",
  label: "HTMLLabelElement",
  form: "HTMLFormElement",
  select: "HTMLSelectElement",
  option: "HTMLOptionElement",
  textarea: "HTMLTextAreaElement",
};
/** What console can do: log and debug print plainly, the rest with a level. */
const consoleLevels: Record<string, ConsoleLevel | undefined> = {
  log: undefined,
  debug: undefined,
  info: "info",
  warn: "warn",
  error: "error",
};
const hooks = (n: number) => `${n} hook${n === 1 ? "" : "s"}`;
/** An interval nobody clears runs this many times before the run stops. */
const MAX_INTERVAL_RUNS = 20;
const MAX_TEXT = 4096;
const tooBig =
  "Value size limit reached (4,096 characters). Use a smaller string.";
const tooLong = `This program runs for more than ${MAX_EVENTS.toLocaleString("en-US")} steps, which is more than the visualizer can show. Try smaller numbers, or check the loop’s stopping condition if you expected it to end sooner.`;

class ReturnSignal {
  constructor(public result: Evaluated) {}
}
class BreakSignal {}
/** A value thrown by the program, on its way to the nearest catch. */
class ThrowSignal {
  constructor(
    public value: Value,
    public line: number,
    public depth: number,
  ) {}
}
class ContinueSignal {}
class InputSignal {}
type LoopFrame = {
  loopId: string;
  loopKind: LoopKind;
  conditionLine: number;
  iteration: number;
};

export class Interpreter {
  private steps: TraceStep[] = [];
  private global = new Environment("global", "Global", "global");
  private environment = this.global;
  private environments = [this.global];
  private stack: RuntimeState["stack"] = [
    { id: "global", name: "global", label: "global()", callerLine: 1 },
  ];
  private console: RuntimeState["console"] = [];
  private inputs: RuntimeState["inputs"] = [];
  // Output and input history only grow, so consecutive snapshots share one
  // frozen copy until the next change. Long traces stay small this way.
  private consoleCopy?: RuntimeState["console"];
  private inputsCopy?: RuntimeState["inputs"];
  private pendingInput?: InputRequest;
  private loops: LoopFrame[] = [];
  // What an unlabelled break would leave, innermost last.
  private breakables: ("loop" | "switch")[] = [];
  // How many try blocks with a catch the execution is currently inside.
  private catching = 0;
  // What a function value stands for: its code and the scope it was born in.
  private functionTable = new Map<
    string,
    {
      /** A function of the program: its code and the scope it was born in. */
      node?: t.Function;
      environment?: Environment;
      /** The class a method belongs to, which is where `super` starts. */
      homeClassId?: string;
      /** memo(Component): the component this wrapper stands for. */
      memoOf?: FunctionValue;
      /** `resolve`, `reject`: the interpreter's own, with no body to step. */
      native?: (args: Operand[], node: t.Node, receiver?: Value) => Evaluated;
    }
  >();
  // What a class value stands for: its constructor, its methods, its fields,
  // the scope it was born in, and the class it extends.
  private classTable = new Map<string, ClassInfo>();
  // The constructors running right now, innermost last: `super(...)` and the
  // fields of a class need to know which one they belong to.
  private constructing: { info: ClassInfo; instance: Reference }[] = [];
  // The functions running right now, so `super.m()` finds its home class.
  private running: string[] = [];
  // Scopes whose code has finished but which a function still remembers.
  private retained: Environment[] = [];
  private nameHint?: string;
  /** The call a declaration is about to store, and the name it stores it
      under: `const [count, setCount] = useState(0)` names the hook `count`. */
  private declaring?: { call: t.Node; name: string };
  private thisUsers = new WeakMap<t.Function, boolean>();
  // Arrays and objects. Variables and entries hold references into here.
  private heap = new Map<string, HeapBox>();
  private heapSerial = 0;
  // Values the interpreter itself holds while a loop runs: `for (x of [1, 2])`
  // walks an array no variable points to, and it must outlive its turns.
  private holding: Value[] = [];
  // Virtual time and the two queues: nothing here ever waits for real.
  private now = 0;
  private timers: {
    id: string;
    due: number;
    order: number;
    label: string;
    fn: FunctionValue;
    args: Operand[];
    /** setInterval: queued again this long after each run. */
    every?: number;
    /** How many times an interval has run: one nobody stops is cut short. */
    runs?: number;
  }[] = [];
  /** Timers cleared while running, so an interval is not queued again. */
  private cleared = new Set<string>();
  private microtasks: {
    id: string;
    label: string;
    run: () => void;
    fn?: FunctionValue;
  }[] = [];
  private clockCopy?: RuntimeState["clock"];
  // React mode: what JSX described, the mounted components, and the page.
  private elements = new Map<string, ElementRecord>();
  private reactTree: TreeNode[] = [];
  // Each render() and each flush of state is one commit; the card lights
  // up what rendered in the latest.
  private reactRound = 0;
  private commitMarks = {
    round: 0,
    nodes: [] as DomTouch[],
    removed: [] as string[],
  };
  private reactDom: DomNode[] = [];
  private domSites = new Map<string, t.Node>();
  private reactCopy?: RuntimeState["react"];
  private rootRendered: Rendered[] = [];
  private instances: Instance[] = [];
  private rendering?: Instance;
  // What last render's description no longer has: it leaves the page first.
  private removals: Rendered[] = [];
  /** Effects of components that left the page: cleaned up after the commit,
      with the other effects, as React does. */
  private leaving: { instance: Instance; index: number }[] = [];
  private listeners = new Map<
    string,
    {
      click?: FunctionValue;
      change?: FunctionValue;
      submit?: FunctionValue;
      node: t.Node;
      tag: string;
    }
  >();
  // What each promise box knows: its state, its value, and who is waiting.
  private promises = new Map<
    string,
    {
      state: "pending" | "fulfilled" | "rejected";
      value: Value;
      handled: boolean;
      reactions: {
        onFulfilled?: FunctionValue;
        onRejected?: FunctionValue;
        onFinally?: FunctionValue;
        result: Reference;
        node: t.Node;
      }[];
    }
  >();
  // Snapshots share an object's copy until that object changes.
  private heapCopies = new Map<string, HeapObject>();
  private heapList?: HeapObject[];
  private serial = 0;
  private operations = 0;
  constructor(
    private code: string,
    private options: InterpreterOptions = {},
  ) {}
  private random = drawsFor("");
  run(): Trace {
    this.random = drawsFor(this.code);
    let parsed = false;
    try {
      const ast = parseCode(this.code, this.options.mode);
      parsed = true;
      // A tutorial's imports and exports mean nothing here: what is exported
      // is simply declared, and what is imported already exists.
      if (this.options.mode === "react")
        ast.program.body = ast.program.body.flatMap((s): t.Statement[] =>
          t.isImportDeclaration(s)
            ? []
            : t.isExportDefaultDeclaration(s)
              ? t.isFunctionDeclaration(s.declaration)
                ? [s.declaration]
                : []
              : t.isExportNamedDeclaration(s)
                ? s.declaration
                  ? [s.declaration as t.Statement]
                  : []
                : [s],
        );
      this.hoistVars(ast.program.body);
      this.prepare(ast.program.body);
      for (const statement of ast.program.body)
        this.drain(this.statement(statement));
      this.runEventLoop();
      if (this.options.mode === "react" && this.drain(this.interactions())) {
        this.unhandledRejection();
        return { steps: this.steps, pendingInteraction: true };
      }
      this.unhandledRejection();
      this.emit({ type: "complete", line: this.steps.at(-1)?.event.line ?? 1 });
      return { steps: this.steps };
    } catch (error) {
      if (error instanceof InputSignal)
        return { steps: this.steps, pendingInput: this.pendingInput };
      const e = error as InterpreterError;
      const failure =
        error instanceof ThrowSignal
          ? {
              message: `Uncaught ${this.thrownAs(error.value)}. Nothing caught what this line threw.`,
              line: error.line,
            }
          : { message: e.message, line: e.line };
      if (error instanceof ToolLimitError)
        return { steps: this.steps, error: { ...failure, kind: "limit" } };
      if (!parsed)
        return { steps: this.steps, error: { ...failure, kind: "syntax" } };
      // The program's own error: its steps lead up to it, and the last one
      // shows where it stopped, in the state of that moment (still inside the
      // call that failed), not after everything unwound.
      const last = this.steps.at(-1);
      const line = failure.line ?? last?.event.line ?? 1;
      this.steps.push({
        event: {
          type: "error",
          line,
          message: failure.message,
          id: this.steps.length + 1,
          contextId: last?.event.contextId ?? "global",
        },
        state: last?.state ?? this.snapshot(),
      });
      return {
        steps: this.steps,
        error: { ...failure, line, kind: "runtime" },
      };
    }
  }
  private line(node: t.Node) {
    return node.loc?.start.line ?? 1;
  }
  /** Columns within the event's line, when the code sits on that one line. */
  private span(line: number, node?: t.Node) {
    const loc = node?.loc;
    if (!loc || loc.start.line !== line || loc.end.line !== line) return;
    return { start: loc.start.column, end: loc.end.column };
  }
  private bodyLine(node: t.Statement) {
    return this.line(
      t.isBlockStatement(node) && node.body.length ? node.body[0] : node,
    );
  }
  private text(node: t.Node) {
    return this.code.slice(node.start ?? 0, node.end ?? 0);
  }
  /** What a setter or dispatch was given, as the program wrote it. */
  private argumentCode(node: t.Node): { code?: string } {
    const given = t.isCallExpression(node) ? node.arguments[0] : undefined;
    return given ? { code: this.text(given) } : {};
  }
  private tick(node: t.Node) {
    if (++this.operations > MAX_OPERATIONS)
      throw new ToolLimitError(tooLong, this.line(node));
  }
  private snapshot(): RuntimeState {
    return {
      contexts: [
        ...this.environments
          .map((e) => e.snapshot())
          .filter((e) => e.kind !== "block" || e.variables.length > 0),
        ...this.retained.map((e) => ({
          ...e.snapshot(),
          kind: "closure" as const,
          keptAliveBy: this.keepers(e),
        })),
      ].map((context) => ({
        ...context,
        variables: context.variables.map((v) =>
          isFunctionValue(v.value)
            ? {
                ...v,
                scopeId: this.functionTable.get(v.value.id)?.environment?.id,
              }
            : v,
        ),
      })),
      stack: this.stack.map((s) => ({ ...s })),
      console: (this.consoleCopy ??= this.console.map((e) => ({
        ...e,
        values: [...e.values],
      }))),
      inputs: (this.inputsCopy ??= this.inputs.map((e) => ({ ...e }))),
      heap: this.heapSnapshot(),
      react:
        this.options.mode === "react"
          ? (this.reactCopy ??= {
              tree: structuredClone(this.reactTree),
              dom: structuredClone(this.reactDom),
              round: this.reactRound,
              touched: {
                round: this.commitMarks.round,
                nodes: this.commitMarks.nodes.map((m) => ({ ...m })),
                removed: [...this.commitMarks.removed],
              },
              refs: [...this.domBoxes].map(([nodeId, box]) => ({
                nodeId,
                box: box.id,
              })),
              ...(this.reactFocus ? { focused: this.reactFocus } : {}),
            })
          : undefined,
      clock: (this.clockCopy ??= {
        now: this.now,
        microtasks: this.microtasks.map((m) => ({ id: m.id, label: m.label })),
        timers: [...this.timers]
          .sort((a, b) => a.due - b.due || a.order - b.order)
          .map((t) => ({ id: t.id, label: t.label, due: t.due })),
      }),
    };
  }
  /** `at` is the code the event is about; the panel marks exactly that. */
  private emit(event: EventInput, at?: t.Node) {
    if (this.steps.length >= MAX_EVENTS) {
      // Most of the run went into searching arrays entry by entry: say so.
      const compared = this.steps.filter(
        (s) => s.event.type === "property-read" && s.event.compared,
      ).length;
      throw new ToolLimitError(
        compared * 2 > this.steps.length
          ? `${tooLong} Most of them compare entries one by one, looking for a value: a Set finds a value in one step.`
          : tooLong,
        event.line,
      );
    }
    if ("value" in event) this.checkValue(event.value, event.line);
    const state = this.snapshot();
    // React's words name what a box holds, not where it is.
    const preview =
      (event.type === "hook-state" || event.type === "state-queue") &&
      isReference(event.value)
        ? { preview: previewValue(event.value, state.heap) }
        : {};
    this.steps.push({
      event: {
        ...event,
        ...preview,
        id: this.steps.length + 1,
        contextId: event.contextId ?? this.environment.id,
        span: this.span(event.line, at),
      },
      state,
    });
  }
  private prepare(statements: t.Statement[]) {
    for (const statement of statements) {
      if (t.isVariableDeclaration(statement) && statement.kind !== "var")
        for (const declaration of statement.declarations) {
          for (const name of Object.keys(
            t.getBindingIdentifiers(declaration.id),
          ))
            this.environment.reserve(
              name,
              statement.kind as "let" | "const",
              this.line(declaration),
            );
        }
      // A class name exists from the start of its block, like let: using it
      // before the class statement is an error, not an unknown name.
      if (t.isClassDeclaration(statement) && statement.id)
        this.environment.reserve(
          statement.id.name,
          "let",
          this.line(statement),
        );
      if (t.isFunctionDeclaration(statement) && statement.id) {
        const name = statement.id.name;
        const binding = this.environment.registerFunction(
          name,
          this.makeFunction(statement, name),
          this.line(statement),
        );
        this.emit({
          type: "function-declare",
          name,
          variableId: binding.id,
          line: this.line(statement),
        });
      }
    }
  }
  private read(node: t.Identifier): Evaluated {
    // JavaScript's own error classes, made when a program first names one.
    if (
      (errorTypes as readonly string[]).includes(node.name) &&
      !this.hasBinding(node.name)
    )
      return {
        value: this.errorClass(node.name),
        source: { kind: "code", line: this.line(node) },
      };
    if (node.name === "Promise" && !this.hasBinding("Promise"))
      return {
        value: this.promiseClass(),
        source: { kind: "code", line: this.line(node) },
      };
    if (
      (node.name === "Map" || node.name === "Set") &&
      !this.hasBinding(node.name)
    )
      return {
        value: this.collectionClass(node.name),
        source: { kind: "code", line: this.line(node) },
      };
    if (
      ["undefined", "NaN", "Infinity"].includes(node.name) &&
      !this.hasBinding(node.name)
    ) {
      return {
        value:
          node.name === "undefined"
            ? undefined
            : node.name === "NaN"
              ? NaN
              : Infinity,
        source: { kind: "code", line: this.line(node) },
      };
    }
    const binding = this.environment.resolve(node.name, this.line(node));
    this.emit(
      {
        type: "read",
        line: this.line(node),
        name: node.name,
        value: binding.value,
        variableId: binding.id,
      },
      node,
    );
    return { value: binding.value, source: { kind: "memory", id: binding.id } };
  }
  /** A `var` belongs to the whole function, wherever in it the line sits. */
  private hoistVars(statements: t.Statement[]) {
    const visit = (node: t.Node | null | undefined): void => {
      if (!node || t.isFunction(node)) return;
      if (t.isVariableDeclaration(node) && node.kind === "var") {
        for (const name of node.declarations.flatMap((d) =>
          Object.keys(t.getBindingIdentifiers(d.id)),
        )) {
          const declaration = node;
          const binding = this.environment.hoistVar(name);
          if (binding)
            this.emit({
              type: "declare",
              line: this.line(declaration),
              name: binding.name,
              value: undefined,
              kind: "var",
              variableId: binding.id,
              source: { kind: "code", line: this.line(declaration) },
              hoisted: true,
            });
        }
        return;
      }
      for (const key of t.VISITOR_KEYS[node.type] ?? []) {
        const child = (node as unknown as Record<string, unknown>)[key];
        for (const n of Array.isArray(child) ? child : [child])
          if (n && typeof n === "object" && "type" in n) visit(n as t.Node);
      }
    };
    statements.forEach(visit);
  }
  /** A class declaration becomes a value; its body goes into the class table. */
  private *makeClass(node: t.ClassDeclaration): Run<ClassValue> {
    // The parser refuses a class with no name.
    const name = node.id!.name;
    const parent = node.superClass
      ? (yield* this.evaluate(node.superClass)).value
      : undefined;
    if (node.superClass && !isClassValue(parent))
      throw new InterpreterError(
        `${this.text(node.superClass)} is not a class, so ${name} cannot extend it.`,
        this.line(node),
        "TypeError",
      );
    const base = isClassValue(parent)
      ? this.classTable.get(parent.id)?.builtin
      : undefined;
    if (base === "map" || base === "set")
      unsupported(node, `a class that extends ${(parent as ClassValue).name}`);
    const id = `class-${this.serial++}`;
    const info: ClassInfo = {
      id,
      name,
      parentId: isClassValue(parent) ? parent.id : undefined,
      environment: this.environment,
      methods: new Map(),
      fields: [],
    };
    for (const member of node.body.body) {
      if (t.isClassProperty(member)) {
        info.fields.push(member);
        continue;
      }
      if (!t.isClassMethod(member)) return unsupported(member);
      const key = (member.key as t.Identifier).name;
      const fn = this.makeFunction(
        member,
        member.kind === "constructor" ? `new ${name}` : key,
      );
      this.functionTable.get(fn.id)!.homeClassId = id;
      if (member.kind === "constructor") info.constructorFn = fn;
      else info.methods.set(key, fn);
    }
    this.classTable.set(id, info);
    return {
      kind: "class",
      id,
      name,
      params: info.constructorFn?.params ?? [],
    };
  }
  /**
   * Runs one of the interpreter's own steps to the end. Only an async
   * function's body may pause, and its own driver holds it; a pause that
   * reaches here is an `await` where JavaScript does not allow one.
   */
  private drain<T>(run: Run<T>): T {
    const step = run.next();
    if (!step.done)
      throw new InterpreterError(
        "await only works inside an async function.",
        this.line(step.value.node),
        "SyntaxError",
      );
    return step.value;
  }
  /**
   * Carries an async function on: one step of its run, up to the next
   * `await` or to its end. While it waits, its frames leave the stack — the
   * program is free to do anything else — and they come back when it does.
   */
  private carryOn(
    coroutine: Coroutine,
    promise: Reference,
    sent: Evaluated | undefined,
    thrown: Value | undefined,
    node: t.Node,
  ) {
    const outerEnvironment = this.environment;
    const outerFrames = this.stack.length;
    // Back where it was: its own frames on top, its own scope.
    this.stack.push(...coroutine.frames);
    this.environment = coroutine.environment;
    let step;
    try {
      step = thrown
        ? coroutine.run.throw(
            new ThrowSignal(thrown, this.line(node), this.stack.length),
          )
        : coroutine.run.next(sent as Evaluated);
    } catch (signal) {
      this.stack.length = outerFrames;
      this.environment = outerEnvironment;
      if (signal instanceof ThrowSignal) {
        this.settle(promise, "rejected", signal.value, node);
        return;
      }
      if (
        signal instanceof InterpreterError &&
        !(signal instanceof ToolLimitError)
      ) {
        this.settle(promise, "rejected", signal.message, node);
        return;
      }
      throw signal;
    }
    if (step.done) {
      this.stack.length = outerFrames;
      this.environment = outerEnvironment;
      this.settle(promise, "fulfilled", step.value.value, node);
      return;
    }
    // Paused at an await: put its frames aside and free the stack.
    coroutine.frames = this.stack.slice(outerFrames);
    coroutine.environment = this.environment;
    this.stack.length = outerFrames;
    this.environment = outerEnvironment;
    const { awaited, name } = step.value;
    this.emit(
      { type: "await", line: this.line(step.value.node), name, value: awaited },
      step.value.node,
    );
    const record = isReference(awaited)
      ? this.promises.get(awaited.id)
      : undefined;
    const back = (value: Value, failed: boolean) =>
      this.carryOn(
        coroutine,
        promise,
        failed
          ? undefined
          : { value, source: { kind: "code", line: this.line(node) } },
        failed ? value : undefined,
        node,
      );
    if (!record) {
      // `await 1` still waits one turn of the queue, as JavaScript does.
      this.queueMicrotask(`${name}()`, step.value.node, () =>
        back(awaited, false),
      );
      return;
    }
    record.handled = true;
    const reaction = {
      onFulfilled: this.makeNative("resume", ["value"], (args) => {
        back(args[0]?.value, false);
        return {
          value: undefined,
          source: { kind: "code", line: this.line(node) },
        };
      }),
      onRejected: this.makeNative("fail", ["reason"], (args) => {
        back(args[0]?.value, true);
        return {
          value: undefined,
          source: { kind: "code", line: this.line(node) },
        };
      }),
      result: this.makePromise(node),
      node: step.value.node,
    };
    if (record.state === "pending") record.reactions.push(reaction);
    else this.scheduleReaction(record, reaction, step.value.node);
  }
  // ---- React mode ------------------------------------------------------
  /** JSX is an expression; its value describes what should be on the page. */
  private *jsx(node: t.JSXElement | t.JSXFragment): Run<Evaluated> {
    const line = this.line(node);
    let type: ElementRecord["type"] = "fragment";
    let tag = "";
    let key: string | undefined;
    let bareKey = false;
    const props: [string, Value][] = [];
    if (t.isJSXElement(node)) {
      const name = node.openingElement.name as t.JSXIdentifier;
      tag = name.name;
      if (/^[a-z]/.test(tag)) type = tag;
      else {
        // A capital letter means a component: a name looked up like any other.
        const held = this.read({
          ...t.identifier(tag),
          ...name,
          type: "Identifier",
        } as t.Identifier).value;
        if (!isFunctionValue(held))
          throw new InterpreterError(
            `<${tag}> is not a component: ${tag} is ${formatValue(held, this.heapSnapshot())}.`,
            line,
          );
        type = held;
      }
      // A later attribute replaces an earlier one of the same name, whether
      // written out or spread from an object: <B {...p} a={2} /> ends with 2.
      const set = (name: string, value: Value) => {
        if (name === "key") return void (key = this.toText(value));
        const at = props.findIndex(([prop]) => prop === name);
        if (at >= 0) props.splice(at, 1);
        props.push([name, value]);
      };
      for (const attribute of node.openingElement.attributes) {
        if (t.isJSXSpreadAttribute(attribute)) {
          const spread = (yield* this.evaluate(attribute.argument)).value;
          const box = isReference(spread)
            ? this.heap.get(spread.id)
            : undefined;
          if (box && box.type !== "array")
            for (const [name, value] of box.entries) set(name, value);
          else if (spread != null)
            throw new InterpreterError(
              `Only an object can be spread into JSX; ${this.text(attribute.argument)} is ${formatValue(spread, this.heapSnapshot())}.`,
              line,
              "TypeError",
            );
          continue;
        }
        const value: Value = !attribute.value
          ? true
          : t.isStringLiteral(attribute.value)
            ? attribute.value.value
            : t.isJSXExpressionContainer(attribute.value) &&
                !t.isJSXEmptyExpression(attribute.value.expression)
              ? (yield* this.evaluate(attribute.value.expression)).value
              : undefined;
        const name = (attribute.name as t.JSXIdentifier).name;
        if (name === "key")
          bareKey =
            t.isJSXExpressionContainer(attribute.value) &&
            t.isIdentifier(attribute.value.expression);
        set(name, value);
      }
    }
    const children: ElementRecord["children"] = [];
    const holes: number[] = [];
    let gap = 0;
    const push = (child: ElementValue | string | number) => {
      holes[children.length] = gap;
      gap = 0;
      children.push(child);
    };
    // An array is a list of its own: an empty item in it is no place here.
    const add = (value: Value, own = true): void => {
      if (typeof value === "string" || typeof value === "number") push(value);
      else if (isElementValue(value)) push(value);
      else if (value == null || typeof value === "boolean") {
        if (own) gap++;
      } else {
        const box = isReference(value) ? this.heap.get(value.id) : undefined;
        // An array of elements, as .map() gives, is each of them in turn.
        if (box?.type === "array") {
          const items = [...box.entries.values()];
          const records = items.map((item) =>
            isElementValue(item) ? this.elements.get(item.id) : undefined,
          );
          // key={i} from .map((item, i) => …): each key is only a place.
          if (records.every((r, i) => r?.bareKey && r.key === String(i)))
            for (const r of records) r!.indexKey = true;
          return items.forEach((item) => add(item, false));
        }
        throw new InterpreterError(
          `${formatValue(value, this.heapSnapshot())} is not valid as a React child. Show one of its values instead.`,
          line,
        );
      }
    };
    for (const child of node.children) {
      if (t.isJSXText(child)) {
        const text = jsxText(child.value);
        if (text) push(text);
      } else if (t.isJSXExpressionContainer(child)) {
        if (!t.isJSXEmptyExpression(child.expression))
          add((yield* this.evaluate(child.expression)).value);
      } else if (t.isJSXElement(child) || t.isJSXFragment(child))
        add((yield* this.jsx(child)).value);
    }
    const value: ElementValue = {
      kind: "element",
      id: `element-${this.serial++}`,
      tag: tag || "fragment",
    };
    this.elements.set(value.id, {
      type,
      tag,
      key,
      props,
      children,
      node,
      ...(bareKey ? { bareKey: true as const } : {}),
      ...(gap || holes.some(Boolean)
        ? { holes: [...holes, gap].map((n) => n ?? 0) }
        : {}),
    });
    if (tag) this.emit({ type: "element", line, tag, value }, node);
    return { value, source: { kind: "evaluation" } };
  }
  /** render(<App />): every component runs first; only then the page changes. */
  private *reactRender(call: t.CallExpression): Run<Evaluated> {
    const line = this.line(call);
    const given = call.arguments[0]
      ? (yield* this.evaluate(call.arguments[0])).value
      : undefined;
    if (!isElementValue(given))
      throw new InterpreterError(
        `render() needs an element, like render(<App />); it got ${formatValue(given, this.heapSnapshot())}.`,
        line,
      );
    this.reactTree = [];
    this.reactRound++;
    this.rootRendered = yield* this.renderList(
      [given],
      this.reactTree,
      this.rootRendered,
      undefined,
    );
    yield* this.commit(line);
    yield* this.flushRenders();
    return { value: undefined, source: { kind: "code", line } };
  }
  /**
   * The render phase. Each child is paired with what stood in its place last
   * time: the same component keeps its instance (and so its state), the same
   * tag keeps its node. What cannot be paired is on its way out.
   */
  private *renderList(
    children: readonly (ElementValue | string | number)[],
    tree: TreeNode[],
    old: Rendered[],
    /** The component whose render gave these; none at the root. */
    parent: string | undefined,
    shared?: { at: number; used: Set<Rendered> },
    holes?: readonly number[],
  ): Run<Rendered[]> {
    const pairing = shared ?? { at: 0, used: new Set<Rendered>() };
    const keyOf = (r: Rendered) =>
      r.kind === "host"
        ? r.record.key
        : r.kind === "component"
          ? r.instance.record.key
          : undefined;
    // A key says who is who; without one, the place in the list does, empty
    // places counted.
    const take = (key?: string): Rendered | undefined => {
      if (key !== undefined) {
        const found = old.find((r) => !pairing.used.has(r) && keyOf(r) === key);
        if (found) pairing.used.add(found);
        return found;
      }
      const place = pairing.at++;
      const found = old.find(
        (r) =>
          r.place === place && !pairing.used.has(r) && keyOf(r) === undefined,
      );
      if (found) pairing.used.add(found);
      return found;
    };
    const out: Rendered[] = [];
    for (const [i, child] of children.entries()) {
      pairing.at += holes?.[i] ?? 0;
      if (!isElementValue(child)) {
        const before = take();
        const from = before?.kind === "text" ? before : undefined;
        if (before && !from) this.removals.push(before);
        out.push({
          kind: "text",
          text: String(child),
          from,
          place: pairing.at - 1,
        });
        continue;
      }
      const record = this.elements.get(child.id)!;
      if (record.type === "fragment") {
        out.push(
          ...(yield* this.renderList(
            record.children,
            tree,
            old,
            parent,
            pairing,
            record.holes,
          )),
        );
        continue;
      }
      const before = take(record.key);
      // Each unkeyed child keeps its place, for the next render to pair.
      const place = record.key === undefined ? pairing.at - 1 : undefined;
      if (typeof record.type === "string") {
        if (!TAGS.has(record.type))
          return unsupported(
            record.node,
            `<${record.type}> on the page; the tags here are ${[...TAGS].join(", ")}`,
          );
        for (const [name, value] of record.props) {
          if (!ATTRIBUTES.has(name) && !LISTENERS.has(name) && name !== "ref")
            return unsupported(record.node, `the ${name} attribute`);
          const box = isReference(value) ? this.heap.get(value.id) : undefined;
          if (
            name === "style" &&
            value != null &&
            (!box || box.type === "array")
          )
            throw new InterpreterError(
              `The style prop expects an object, like style={{ color: "red" }}; it got ${formatValue(value, this.heapSnapshot())}.`,
              this.line(record.node),
              "TypeError",
            );
        }
        const from =
          before?.kind === "host" && before.record.tag === record.tag
            ? before
            : undefined;
        if (before && !from) this.removals.push(before);
        out.push({
          kind: "host",
          record,
          from,
          place,
          children: yield* this.renderList(
            record.children,
            tree,
            from?.children ?? [],
            parent,
            undefined,
            record.holes,
          ),
        });
        continue;
      }
      const kept =
        before?.kind === "component" &&
        before.instance.type.id === record.type.id
          ? before.instance
          : undefined;
      if (before && !kept) this.removals.push(before);
      // memo: nothing of its own asked, and every prop the same, so React
      // keeps last render's output, down to the page nodes.
      if (
        kept &&
        !kept.dirty &&
        this.memoOf(record.type) &&
        this.sameProps(kept.node.props, record)
      ) {
        kept.record = record;
        kept.node.cause = "skipped";
        kept.node.round = this.reactRound;
        tree.push(kept.node);
        this.reactCopy = undefined;
        this.emit(
          {
            type: "render-skip",
            line: this.line(record.node),
            instanceId: kept.node.id,
            name: record.tag,
            cause: { kind: "memo-skip", parent: parent ?? "render()" },
          },
          record.node,
        );
        out.push({ kind: "component", instance: kept, place });
        continue;
      }
      out.push({
        ...(yield* this.renderInstance(kept, record, tree, parent)),
        place,
      });
    }
    pairing.at += holes?.[children.length] ?? 0;
    if (!shared) this.removals.push(...old.filter((r) => !pairing.used.has(r)));
    return out;
  }
  /** One component runs: the first time, or again with what React kept. */
  private *renderInstance(
    kept: Instance | undefined,
    record: ElementRecord,
    tree: TreeNode[],
    parent: string | undefined,
  ): Run<Rendered> {
    const props = this.propsOf(record);
    const instance: Instance = kept ?? {
      node: {
        id: `instance-${this.serial++}`,
        name: record.tag,
        props: [],
        hooks: [],
        children: [],
        renders: 0,
        cause: "mount",
        round: this.reactRound,
      },
      record,
      type: record.type as FunctionValue,
      fn:
        this.memoOf(record.type as FunctionValue) ??
        (record.type as FunctionValue),
      hooks: [],
      cursor: 0,
      dirty: false,
      asked: [],
      rendered: [],
      scopes: [],
      shown: [],
      hookLines: [],
      hookNames: [],
    };
    if (!kept) {
      if (this.instances.length >= COMPONENT_LIMIT)
        throw new ToolLimitError(
          `This page has more than ${COMPONENT_LIMIT} components, which is more than the visualizer can show.`,
          this.line(record.node),
        );
      this.instances.push(instance);
    }
    // Why: what its own setters asked for, else its parent, with what the
    // props it still holds say about the new ones.
    const cause: RenderCause = !kept
      ? { kind: "mount" }
      : kept.asked.length
        ? {
            kind: "state",
            asked: kept.asked.splice(0),
            ...(parent ? { parent } : {}),
          }
        : {
            kind: "parent",
            parent: parent ?? "render()",
            changed: this.changedProps(kept.node.props, props),
          };
    // key={i}: new props came to the component at that place, and the state
    // it kept stays with the place, not with the item.
    const placeKey =
      kept &&
      cause.kind === "parent" &&
      cause.changed.length > 0 &&
      record.indexKey &&
      kept.hooks.some((h) => h.kind === "state" || h.kind === "reducer")
        ? record.key
        : undefined;
    instance.record = record;
    instance.node.renders++;
    instance.node.cause = chipOf(cause);
    instance.node.round = this.reactRound;
    instance.node.props = props.map(([name, value]) => ({ name, value }));
    const childrenBefore = instance.node.children;
    const stateBefore = instance.hooks.map((h) => h.value);
    instance.node.children = [];
    instance.cursor = 0;
    instance.dirty = false;
    tree.push(instance.node);
    this.reactCopy = undefined;
    this.emit(
      {
        type: "render",
        line: this.line(record.node),
        instanceId: instance.node.id,
        name: record.tag,
        cause,
        ...(placeKey !== undefined ? { placeKey } : {}),
      },
      record.node,
    );
    const bag = this.allocate("object", props, record.node, {
      id: "",
      name: "props",
      environment: this.environment,
      methods: new Map(),
      fields: [],
      builtin: "props",
    });
    const outer = this.rendering;
    this.rendering = instance;
    instance.scopes.push([]);
    let answer: Evaluated;
    try {
      answer = yield* this.callFunction(
        record.node as unknown as Call,
        instance.fn,
        [bag],
      );
    } finally {
      this.rendering = outer;
    }
    if (instance.cursor < instance.hooks.length) {
      // The component's own return, the last one emitted, is where it left.
      const left = this.steps.findLast((s) => s.event.type === "return");
      throw new InterpreterError(
        `Rendered fewer hooks than expected. This may be caused by an accidental early return statement. React keeps the hooks of ${instance.node.name} in a list, in the order they are called: the last render called ${hooks(instance.hooks.length)}, and this one stopped after ${instance.cursor}. Call hooks at the top of the component, before any return.`,
        left?.event.line ?? this.line(record.node),
      );
    }
    instance.node.hooks = instance.hooks.map((h, i) => ({
      kind: h.kind,
      value:
        h.kind !== "effect"
          ? h.value
          : h.deps
            ? `[${h.deps.map((d) => formatValue(d)).join(", ")}]`
            : "every render",
      line: instance.hookLines[i],
      ...(instance.hookNames[i] ? { name: instance.hookNames[i] } : {}),
      ...(h.kind === "effect" && h.due ? { due: true as const } : {}),
    }));
    this.reactCopy = undefined;
    // React's bail-out: rendered for its own state alone, and every state
    // came out the same, so it keeps what it returned last time and no child
    // renders. Its effects do not run either.
    if (
      kept &&
      !parent &&
      cause.kind === "state" &&
      instance.hooks.every(
        (h, i) =>
          (h.kind !== "state" && h.kind !== "reducer") ||
          sameValue(h.value, stateBefore[i]),
      )
    ) {
      instance.node.children = childrenBefore;
      for (const h of instance.hooks) if (h.kind === "effect") h.due = false;
      this.emit(
        {
          type: "render-bailout",
          line: this.line(record.node),
          instanceId: instance.node.id,
          name: record.tag,
        },
        record.node,
      );
      return { kind: "component", instance };
    }
    // What the page will show of each state box, to tell later whether one
    // was changed in place without a render.
    if (
      instance.hooks.some((h) => h.kind === "state" && isReference(h.value))
    ) {
      const heap = this.heapSnapshot();
      instance.shown = instance.hooks.map((h) =>
        h.kind === "state" && isReference(h.value)
          ? consoleText(h.value, heap)
          : undefined,
      );
    }
    const shown = answer.value;
    const children =
      typeof shown === "string" ||
      typeof shown === "number" ||
      isElementValue(shown)
        ? [shown]
        : [];
    instance.rendered = yield* this.renderList(
      children,
      instance.node.children,
      instance.rendered,
      record.tag,
    );
    return { kind: "component", instance };
  }
  /** Last render's props against this element's, as React.memo compares. */
  private sameProps(
    before: { name: string; value: Value }[],
    record: ElementRecord,
  ): boolean {
    // Several children are a new array on every render, as in React.
    if (record.children.length > 1) return false;
    const next: [string, Value][] = record.children.length
      ? record.props.filter(([name]) => name !== "children")
      : [...record.props];
    if (record.children.length === 1)
      next.push(["children", record.children[0]]);
    return (
      before.length === next.length &&
      next.every(([name, value]) =>
        before.some((p) => p.name === name && sameValue(p.value, value)),
      )
    );
  }
  /** memo(Row): a function standing for Row that renders only for new props. */
  private *memo(call: t.CallExpression): Run<Evaluated> {
    const line = this.line(call);
    if (call.arguments.length > 1)
      unsupported(
        call.arguments[1],
        "memo's second argument, a comparison of its own; memo compares each prop with Object.is",
      );
    const [given] = yield* this.evaluateArguments(call.arguments);
    const inner = given?.value;
    if (!isFunctionValue(inner) || this.isNative(inner.id))
      throw new InterpreterError(
        `memo needs a component, like memo(Row); it got ${formatValue(inner, this.heapSnapshot())}.`,
        line,
        "TypeError",
      );
    const wrapper = this.makeNative(inner.name, inner.params, (_args, node) => {
      throw new InterpreterError(
        `${inner.name} is wrapped in memo: render it as <${inner.name} />, not as a call.`,
        this.line(node),
      );
    });
    this.functionTable.get(wrapper.id)!.memoOf = inner;
    return { value: wrapper, source: { kind: "code", line } };
  }
  private memoOf(fn: FunctionValue): FunctionValue | undefined {
    return this.functionTable.get(fn.id)?.memoOf;
  }
  /** What a component receives: its attributes, and its children as one. */
  private propsOf(record: ElementRecord): [string, Value][] {
    // Children written inside the tags win over a children attribute.
    const props = record.children.length
      ? record.props.filter(([name]) => name !== "children")
      : [...record.props];
    if (record.children.length === 1)
      props.push(["children", record.children[0]]);
    else if (record.children.length > 1)
      props.push([
        "children",
        this.allocate(
          "array",
          record.children.map((c, i): [string, Value] => [String(i), c]),
          record.node,
        ).value,
      ]);
    return props;
  }
  /** The props that differ from last render, compared as React.memo would. */
  private changedProps(
    before: { name: string; value: Value }[],
    after: [string, Value][],
  ): { name: string; before: string; after: string }[] {
    const was = (name: string) => before.find((p) => p.name === name)?.value;
    const is = (name: string) => after.find(([n]) => n === name)?.[1];
    const names = new Set([
      ...before.map((p) => p.name),
      ...after.map(([n]) => n),
    ]);
    const changed = [...names].filter((n) => !sameValue(was(n), is(n)));
    if (!changed.length) return [];
    const heap = this.heapSnapshot();
    return changed.map((name) => ({
      name,
      before: formatValue(was(name), heap),
      after: formatValue(is(name), heap),
    }));
  }
  /** A setter call as the step names it: short enough to read in a title. */
  /** Where a name comes from among the component's renders, walking out
      from a scope: which render, counted from the oldest, and its value. */
  private renderRead(instance: Instance, from: Environment, name: string) {
    for (let e: Environment | undefined = from; e; e = e.parent) {
      const binding = e.bindings.get(name);
      if (!binding) continue;
      const at = instance.scopes.findIndex((list) => list.includes(e));
      return at < 0 || !binding.initialized
        ? undefined
        : { at, value: binding.value };
    }
  }
  /** A name of a render that is not the latest, with what the latest has,
      when the two differ: what a function made back then still sees. */
  private staleRead(
    instance: Instance,
    name: string,
    read: { at: number; value: Value },
  ): StaleRead | undefined {
    if (read.at === instance.scopes.length - 1) return;
    const now = instance.scopes
      .at(-1)!
      .find((e) => e.bindings.get(name)?.initialized)
      ?.bindings.get(name)!.value;
    const was = read.value;
    if (now === undefined && was !== undefined) return;
    if (isFunctionValue(was) || isFunctionValue(now)) return;
    const differs =
      isReference(was) && isReference(now)
        ? was.id !== now.id &&
          consoleText(was, this.heapSnapshot()) !==
            consoleText(now, this.heapSnapshot())
        : !sameValue(was, now);
    return differs ? { name, was, now } : undefined;
  }
  /** What a setter call's argument read of the component's renders. */
  private requestRead(instance: Instance, node: t.Node) {
    const call = t.isCallExpression(node) ? node : undefined;
    const argument = call?.arguments[0];
    if (!call || !argument || !t.isExpression(argument)) return;
    if (t.isFunction(argument)) return;
    for (const name of readNames(argument)) {
      const read = this.renderRead(instance, this.environment, name);
      if (!read) continue;
      const text = this.text(argument);
      return {
        name,
        was: read.value,
        latest: read.at === instance.scopes.length - 1,
        stale: this.staleRead(instance, name, read),
        updater:
          text.length <= 24 && !text.includes("\n")
            ? `${this.text(call.callee)}(${name} => ${text})`
            : undefined,
      };
    }
  }
  /** A copy asked for while the old box holds more than the page shows: it
      was changed in place, and the copy takes that change along. */
  private carried(
    instance: Instance,
    index: number,
    next: Value,
    same: boolean,
  ) {
    const slot = instance.hooks[index];
    const before = instance.shown[index];
    if (same || slot.pending.length || before === undefined) return;
    if (!isReference(next) || !isReference(slot.value)) return;
    if (next.id === slot.value.id) return;
    const holds = consoleText(slot.value, this.heapSnapshot());
    return holds === before
      ? undefined
      : { shown: shortText(before), holds: shortText(holds) };
  }
  private asking(
    hook: HookKind,
    index: number,
    node: t.Node,
    fallback: string,
  ): RenderAsk {
    const call = t.isCallExpression(node) ? node : undefined;
    const name = call ? this.text(call.callee) : fallback;
    const written = call ? this.text(call) : `${fallback}(…)`;
    return {
      hook,
      index,
      // A timer calls a setter from no line of its own.
      line: call ? this.line(call) : (this.steps.at(-1)?.event.line ?? 1),
      name,
      call:
        written.length <= 40 && !written.includes("\n")
          ? written
          : `${name}(…)`,
    };
  }
  /**
   * The next slot in the component's list of hooks. React tells hooks apart
   * by the order of the calls alone: the first render makes the list, and
   * every later render must walk the same list, one call per slot.
   */
  private nextHook(instance: Instance, kind: HookKind, call: t.Node) {
    const index = instance.cursor++;
    instance.hookLines[index] = this.line(call);
    if (this.declaring?.call === call)
      instance.hookNames[index] = this.declaring.name;
    // Keep the scope it runs in, so a function made in this render can later
    // be told apart from one made by another.
    const scopes = instance.scopes.at(-1);
    if (scopes && !scopes.includes(this.environment))
      scopes.push(this.environment);
    const first = index >= instance.hooks.length;
    const name = instance.node.name;
    if (first && instance.node.renders > 1)
      throw new InterpreterError(
        `Rendered more hooks than during the previous render. React keeps the hooks of ${name} in a list, in the order they are called: the last render called ${hooks(instance.hooks.length)}, and this one calls hook number ${index + 1}. Call hooks at the top of the component, never inside an if, a loop or after an early return.`,
        this.line(call),
      );
    const was = instance.hooks[index]?.kind;
    if (!first && was !== kind && !this.warnedOrder.has(name)) {
      // React only warns, once per component, and carries on: the slot
      // keeps what the other hook left there.
      this.warnedOrder.add(name);
      this.log(
        [
          {
            value: `React has detected a change in the order of Hooks called by ${name}. This will lead to bugs and errors if not fixed. Hook number ${index + 1} was ${hookNames[was]} in the previous render and is ${hookNames[kind]} in this one, so ${hookNames[kind]} reads what ${hookNames[was]} kept.`,
            source: { kind: "code", line: this.line(call) },
          },
        ],
        call,
        "error",
      );
    }
    return { index, first };
  }
  private warnedOrder = new Set<string>();
  /**
   * useState: a slot per call, in order. The argument is worked out on every
   * render, as any JavaScript argument is, but counts only on the first; a
   * function there is the lazy form, called on the first render only.
   */
  private *useState(call: t.CallExpression): Run<Evaluated> {
    const line = this.line(call);
    const instance = this.rendering;
    if (!instance)
      throw new InterpreterError(
        "useState only works inside a component, while it renders.",
        line,
      );
    const { index, first } = this.nextHook(instance, "state", call);
    const given = call.arguments[0]
      ? (yield* this.evaluate(call.arguments[0])).value
      : undefined;
    if (first) {
      const initial = isFunctionValue(given)
        ? (yield* this.callFunction(call, given, [])).value
        : given;
      const slot: Instance["hooks"][number] = {
        kind: "state",
        value: initial,
        pending: [],
      };
      // Made once: the same function on every render, as React promises,
      // so a child given it sees the same prop.
      slot.fn = this.makeNative("setState", ["value"], (args, node) => {
        if (this.rendering)
          throw new InterpreterError(
            `${instance.node.name} sets its state while it renders, which asks for another render, and another. Set state in a handler instead.`,
            this.line(node),
          );
        const next = args[0]?.value;
        // React's own shortcut: with nothing else asked for yet, a value that
        // is the same as the current one (Object.is) needs no render. An array
        // changed in place is still the same array.
        const same =
          !slot.pending.length &&
          !isFunctionValue(next) &&
          sameValue(next, slot.value);
        // What the request was worked out from, and whether it went wrong
        // the classic ways: a value from an earlier render, the same value
        // asked twice, a box changed in place before the copy.
        const read = this.requestRead(instance, node);
        const last = slot.pending.at(-1);
        const repeat =
          !same &&
          read?.latest &&
          slot.readName === read.name &&
          slot.pending.length > 0 &&
          !isFunctionValue(next) &&
          !isFunctionValue(last) &&
          sameValue(next, last as Value)
            ? { name: read.name, value: read.was }
            : undefined;
        const carried = this.carried(instance, index, next, same);
        if (!same) {
          slot.pending.push(next);
          slot.readName = read?.name;
          instance.dirty = true;
          instance.asked.push(this.asking("state", index, node, "setState"));
        }
        this.emit(
          {
            type: "state-queue",
            line: this.line(node),
            name: instance.node.name,
            instanceId: instance.node.id,
            index,
            value: next,
            ...this.argumentCode(node),
            ...(same ? { same: true } : {}),
            ...(same && isReference(next)
              ? { sameBox: this.boxKind(next) }
              : {}),
            ...(repeat ? { repeat } : {}),
            ...(read?.stale ? { stale: read.stale } : {}),
            ...((repeat || read?.stale) && read?.updater
              ? { updater: read.updater }
              : {}),
            ...(carried ? { carried } : {}),
          },
          node,
        );
        return {
          value: undefined,
          source: { kind: "code", line: this.line(node) },
        };
      });
      instance.hooks.push(slot);
    }
    const slot = instance.hooks[index];
    // What was asked for since the last render, one after the other.
    slot.readName = undefined;
    for (const next of slot.pending.splice(0))
      slot.value = isFunctionValue(next)
        ? (yield* this.callFunction(call, next, [
            { value: slot.value, source: { kind: "code", line } },
          ])).value
        : next;
    this.emit(
      {
        type: "hook-state",
        line,
        instanceId: instance.node.id,
        index,
        value: slot.value,
        first,
      },
      call,
    );
    return this.allocate(
      "array",
      [
        ["0", slot.value],
        ["1", slot.fn!],
      ],
      call,
    );
  }
  /**
   * useReducer: like useState, but what the program sends is an action.
   * dispatch only queues it; on the next render the reducer this render was
   * given works out the new state, one action at a time, as ordinary calls.
   * dispatch is the same function on every render, as in React.
   */
  private *useReducer(call: t.CallExpression): Run<Evaluated> {
    const line = this.line(call);
    const instance = this.rendering;
    if (!instance)
      throw new InterpreterError(
        "useReducer only works inside a component, while it renders.",
        line,
      );
    const [reducer, initialArg, init] = yield* this.evaluateArguments(
      call.arguments,
    );
    if (!isFunctionValue(reducer?.value))
      throw new InterpreterError(
        `useReducer needs a function, (state, action) => next state; it got ${formatValue(reducer?.value, this.heapSnapshot())}.`,
        line,
        "TypeError",
      );
    const { index, first } = this.nextHook(instance, "reducer", call);
    if (first) {
      const initial = isFunctionValue(init?.value)
        ? (yield* this.callFunction(call, init.value, [initialArg])).value
        : initialArg?.value;
      const slot: Instance["hooks"][number] = {
        kind: "reducer",
        value: initial,
        pending: [],
      };
      slot.fn = this.makeNative("dispatch", ["action"], (args, node) => {
        if (this.rendering)
          throw new InterpreterError(
            `${instance.node.name} dispatches while it renders, which asks for another render, and another. Dispatch in a handler instead.`,
            this.line(node),
          );
        slot.pending.push(args[0]?.value);
        instance.dirty = true;
        instance.asked.push(this.asking("reducer", index, node, "dispatch"));
        this.emit(
          {
            type: "state-queue",
            line: this.line(node),
            name: instance.node.name,
            instanceId: instance.node.id,
            index,
            value: args[0]?.value,
            ...this.argumentCode(node),
            dispatch: true,
          },
          node,
        );
        return {
          value: undefined,
          source: { kind: "code", line: this.line(node) },
        };
      });
      instance.hooks.push(slot);
    }
    const slot = instance.hooks[index];
    for (const action of slot.pending.splice(0))
      slot.value = (yield* this.callFunction(call, reducer.value, [
        { value: slot.value, source: { kind: "code", line } },
        { value: action, source: { kind: "code", line } },
      ])).value;
    this.emit(
      {
        type: "hook-state",
        line,
        instanceId: instance.node.id,
        index,
        value: slot.value,
        first,
        hook: "reducer",
      },
      call,
    );
    return this.allocate(
      "array",
      [
        ["0", slot.value],
        ["1", slot.fn!],
      ],
      call,
    );
  }
  /** Every component whose state was set renders again, once, then the page. */
  /**
   * What was asked for while code ran: React takes every update together,
   * renders each component that asked, parent first, then commits once and
   * runs the effects. An effect that asks for more starts the next round.
   */
  private *flushRenders(): Run<void> {
    for (let round = 0; this.instances.some((i) => i.dirty); round++) {
      if (round >= 25)
        // A render cannot set state here (that throws), so what loops is
        // an effect: React's own message for it.
        throw new ToolLimitError(
          "Maximum update depth exceeded. An effect sets state after every render, so React renders again, and again. Give the effect a dependency list, or keep its dependencies from changing on every render.",
        );
      const asking = this.instances.filter((i) => i.dirty);
      this.reactRound++;
      const [first] = asking;
      this.emit(
        {
          type: "batch",
          // Where the component is used, as its render and compare say.
          line: this.line(first.record.node),
          round: this.reactRound,
          updates: asking.reduce((n, i) => n + i.asked.length, 0),
          components: asking.map((i) => ({
            id: i.node.id,
            name: i.node.name,
          })),
        },
        first.record.node,
      );
      for (const dirty of asking) yield* this.eagerState(dirty);
      let rendered = false;
      // A parent that renders a child that asked renders it then, once.
      for (
        let instance = this.instances.find((i) => i.dirty);
        instance;
        instance = this.instances.find((i) => i.dirty)
      ) {
        const parent =
          this.parentOf(instance.node, this.reactTree) ?? this.reactTree;
        const at = parent.indexOf(instance.node);
        yield* this.renderInstance(instance, instance.record, [], undefined);
        if (at >= 0) parent[at] = instance.node;
        rendered = true;
      }
      if (rendered) yield* this.commit(this.line(first.record.node));
    }
  }
  /**
   * The commit: React compares the new description with the page, then
   * changes only what differs, and runs the effects that are due. The whole
   * tree is walked, so siblings that rendered in one round land together; a
   * part that did not render matches the page already and is left alone.
   */
  private *commit(line: number): Run<void> {
    const nodes: string[] = [];
    const removed: string[] = [];
    this.emit({
      type: "compare",
      line,
      round: this.reactRound,
      ...(this.reactDom.length ? {} : { first: true as const }),
      nodes,
      removed,
    });
    yield* this.applyRemovals();
    this.patch(this.rootRendered, this.reactDom, 0);
    // The step keeps these arrays: what the commit touched, it now shows.
    if (this.commitMarks.round === this.reactRound) {
      const made = new Set(
        this.commitMarks.nodes
          .filter((m) => m.kind === "new")
          .map((m) => m.nodeId),
      );
      for (const mark of this.commitMarks.nodes)
        if (
          !nodes.includes(mark.nodeId) &&
          !this.domPath(mark.nodeId)
            .slice(1)
            .some((up) => made.has(up.id))
        )
          nodes.push(mark.nodeId);
      removed.push(...this.commitMarks.removed);
    }
    yield* this.runEffects();
  }
  /**
   * React's early bail-out: an update to a hook with nothing else queued is
   * worked out at once. When every update of a component gives back the
   * state it already has, the component is not rendered at all.
   */
  private *eagerState(instance: Instance): Run<void> {
    let same = true;
    for (const slot of instance.hooks) {
      if (!slot.pending.length) continue;
      const [next] = slot.pending;
      if (
        slot.kind !== "state" ||
        slot.pending.length > 1 ||
        !isFunctionValue(next)
      ) {
        same = false;
        continue;
      }
      const line = this.line(instance.record.node);
      const worked = (yield* this.callFunction(
        instance.record.node as unknown as Call,
        next,
        [{ value: slot.value, source: { kind: "code", line } }],
      )).value;
      // Worked out once: the render uses the value, not the updater again.
      slot.pending = [worked];
      if (!sameValue(worked, slot.value)) same = false;
    }
    if (!same) return;
    for (const slot of instance.hooks) slot.pending = [];
    instance.dirty = false;
    instance.asked = [];
    this.emit(
      {
        type: "render-bailout",
        line: this.line(instance.record.node),
        instanceId: instance.node.id,
        name: instance.node.name,
        early: true,
      },
      instance.record.node,
    );
  }
  private parentOf(node: TreeNode, tree: TreeNode[]): TreeNode[] | undefined {
    for (const n of tree) {
      if (n === node) return tree;
      const inner = this.parentOf(node, n.children);
      if (inner) return inner;
    }
  }
  /** Where a component's output sits on the page. */
  private locate(rendered: Rendered[]): {
    container: DomNode[];
    index: number;
  } {
    const first = (list: Rendered[]): DomNode | undefined => {
      for (const r of list) {
        const dom = r.kind === "component" ? first(r.instance.rendered) : r.dom;
        if (dom) return dom;
      }
    };
    const dom = first(rendered);
    const search = (
      container: DomNode[],
    ): { container: DomNode[]; index: number } | undefined => {
      const index = dom ? container.indexOf(dom) : -1;
      if (index >= 0) return { container, index };
      for (const n of container) {
        const inner = search(n.children);
        if (inner) return inner;
      }
    };
    return search(this.reactDom) ?? { container: this.reactDom, index: 0 };
  }
  /** What the new description no longer has leaves the page first. */
  private *applyRemovals(): Run<void> {
    for (const item of this.removals.splice(0)) yield* this.drop(item);
  }
  private *drop(item: Rendered): Run<void> {
    if (item.kind === "component") {
      // Leaving the page: what its effects left behind is cleaned up once
      // the commit is over.
      for (const [index, hook] of item.instance.hooks.entries())
        if (hook.cleanup) this.leaving.push({ instance: item.instance, index });
      this.instances = this.instances.filter((i) => i !== item.instance);
      for (const child of item.instance.rendered) yield* this.drop(child);
      return;
    }
    const dom = item.dom;
    if (!dom) return;
    if (item.kind === "host")
      for (const child of item.children)
        if (child.kind === "component") yield* this.drop(child);
    const forget = (n: DomNode): void => {
      this.listeners.delete(n.id);
      this.domSites.delete(n.id);
      this.detachRef(n, item);
      n.children.forEach(forget);
    };
    forget(dom);
    const { container, index } = this.locate([item]);
    if (container[index] !== dom) return;
    container.splice(index, 1);
    this.reactCopy = undefined;
    if (item.kind === "host") {
      this.touch(undefined);
      this.commitMarks.removed.push(dom.tag);
    }
    if (item.kind === "host")
      this.emit({
        type: "dom-remove",
        line: this.line(item.record.node),
        nodeId: dom.id,
        tag: dom.tag,
      });
  }
  /** useEffect: noted during the render, run only after the commit. */
  /**
   * useRef: a box of its own, { current }, made on the first render and the
   * same box on every render after. Writing to current asks for no render.
   */
  private *useRef(call: t.CallExpression): Run<Evaluated> {
    const line = this.line(call);
    const instance = this.rendering;
    if (!instance)
      throw new InterpreterError(
        "useRef only works inside a component, while it renders.",
        line,
      );
    const { index, first } = this.nextHook(instance, "ref", call);
    const given = call.arguments[0]
      ? (yield* this.evaluate(call.arguments[0])).value
      : undefined;
    if (first) {
      const box = this.allocate("object", [["current", given]], call);
      instance.hooks.push({ kind: "ref", value: box.value, pending: [] });
    }
    const slot = instance.hooks[index];
    this.emit(
      {
        type: "hook-state",
        line,
        instanceId: instance.node.id,
        index,
        value: slot.value,
        first,
        hook: "ref",
      },
      call,
    );
    return {
      value: slot.value,
      source: { kind: "heap", id: (slot.value as Reference).id },
    };
  }
  private *useEffect(call: t.CallExpression): Run<Evaluated> {
    const line = this.line(call);
    const instance = this.rendering;
    if (!instance)
      throw new InterpreterError(
        "useEffect only works inside a component, while it renders.",
        line,
      );
    const args = yield* this.evaluateArguments(call.arguments);
    const fn = args[0]?.value;
    if (!isFunctionValue(fn))
      throw new InterpreterError(
        "useEffect needs a function to run after the render.",
        line,
      );
    const deps = this.depsOf(args[1]?.value);
    const { index } = this.nextHook(instance, "effect", call);
    const slot = instance.hooks[index];
    if (!slot)
      instance.hooks.push({
        kind: "effect",
        value: undefined,
        pending: [],
        fn,
        deps,
        due: true,
        reason: "mount",
      });
    else {
      // Same dependencies as last render: nothing to do this time.
      const same = this.sameDeps(deps, slot.deps);
      slot.changed = undefined;
      slot.reason = deps ? "changed" : "every-render";
      if (deps && slot.deps && !same) {
        const at = deps.findIndex((d, i) => !sameValue(d, slot.deps![i]));
        const list = call.arguments[1];
        const written =
          at >= 0 && t.isArrayExpression(list) ? list.elements[at] : null;
        if (written)
          slot.changed = {
            code: this.text(written),
            before: slot.deps[at],
            after: deps[at],
          };
      }
      slot.fn = fn;
      slot.deps = deps;
      slot.due = !same;
    }
    return { value: undefined, source: { kind: "code", line } };
  }
  /** What kind of box a reference points to, to say how to make a new one. */
  private boxKind(value: Reference): "array" | "object" | "map" | "set" {
    const type = this.heap.get(value.id)?.type;
    return type === "array" || type === "map" || type === "set"
      ? type
      : "object";
  }
  /** A dependency list's values; undefined when there is no array. */
  private depsOf(value: Value): Value[] | undefined {
    const list = isReference(value) ? this.heap.get(value.id) : undefined;
    return list?.type === "array" ? [...list.entries.values()] : undefined;
  }
  /** The same dependencies as last render, one by one with Object.is. */
  private sameDeps(deps?: Value[], last?: Value[]): boolean {
    return (
      !!deps &&
      !!last &&
      deps.length === last.length &&
      deps.every((d, i) => sameValue(d, last[i]))
    );
  }
  /**
   * useMemo and useCallback: one slot each, kept while the dependencies are
   * the same. useMemo keeps what its function returned, calling it only when
   * it must; useCallback keeps the function itself.
   */
  private *useMemo(
    call: t.CallExpression,
    kind: "memo" | "callback",
  ): Run<Evaluated> {
    const line = this.line(call);
    const name = kind === "memo" ? "useMemo" : "useCallback";
    const instance = this.rendering;
    if (!instance)
      throw new InterpreterError(
        `${name} only works inside a component, while it renders.`,
        line,
      );
    const args = yield* this.evaluateArguments(call.arguments);
    const fn = args[0]?.value;
    if (!isFunctionValue(fn))
      throw new InterpreterError(
        kind === "memo"
          ? "useMemo needs a function that works the value out, like useMemo(() => a + b, [a, b])."
          : "useCallback needs the function to keep, like useCallback(() => …, [a]).",
        line,
        "TypeError",
      );
    const deps = this.depsOf(args[1]?.value);
    const { index, first } = this.nextHook(instance, kind, call);
    if (first) instance.hooks.push({ kind, value: undefined, pending: [] });
    const slot = instance.hooks[index];
    const kept = !first && this.sameDeps(deps, slot.deps);
    if (!kept) {
      slot.value =
        kind === "memo" ? (yield* this.callFunction(call, fn, [])).value : fn;
      slot.deps = deps;
    }
    this.emit(
      {
        type: "hook-state",
        line,
        instanceId: instance.node.id,
        index,
        value: slot.value,
        first,
        hook: kind,
        ...(kept ? { kept: true as const } : {}),
        ...(!deps ? { everyRender: true as const } : {}),
      },
      call,
    );
    return { value: slot.value, source: { kind: "code", line } };
  }
  /** Which effect of its component this hook is, counting effects only. */
  private effectCount(instance: Instance, index: number) {
    const effects = instance.hooks
      .map((hook, i) => (hook.kind === "effect" ? i : -1))
      .filter((i) => i >= 0);
    return { ordinal: effects.indexOf(index) + 1, count: effects.length };
  }
  private *cleanUp(instance: Instance, index: number): Run<void> {
    const hook = instance.hooks[index];
    const cleanup = hook.cleanup!;
    hook.cleanup = undefined;
    const node = instance.record.node;
    // Made by an earlier render, it still sees that render's values.
    const made = this.functionTable.get(cleanup.id);
    const stale: StaleRead[] = [];
    if (made?.node && made.environment)
      for (const name of new Set(readNames(made.node.body))) {
        const read = this.renderRead(instance, made.environment, name);
        const old = read && this.staleRead(instance, name, read);
        if (old) stale.push(old);
      }
    this.emit(
      {
        type: "effect-cleanup",
        line: this.line(node),
        name: instance.node.name,
        instanceId: instance.node.id,
        index,
        ...this.effectCount(instance, index),
        ...(stale.length ? { stale } : {}),
      },
      node,
    );
    yield* this.callFunction(node as unknown as Call, cleanup, []);
  }
  /** The page is up to date: now the effects that are due, in order. */
  private *runEffects(): Run<void> {
    // Refs attached before children were patched now see the complete page.
    for (const [id] of this.domBoxes) {
      const dom = this.findDom(id);
      if (dom) this.domBox(dom, this.domSites.get(id)!);
    }
    for (const { instance, index } of this.leaving.splice(0))
      yield* this.cleanUp(instance, index);
    for (const instance of [...this.instances])
      for (const [index, hook] of instance.hooks.entries()) {
        if (hook.kind !== "effect" || !hook.due || !hook.fn) continue;
        hook.due = false;
        if (hook.cleanup) yield* this.cleanUp(instance, index);
        const node = instance.record.node;
        this.emit(
          {
            type: "effect-run",
            line: this.line(node),
            name: instance.node.name,
            instanceId: instance.node.id,
            index,
            ...this.effectCount(instance, index),
            reason: hook.reason ?? "mount",
            ...(hook.changed ? { changed: hook.changed } : {}),
          },
          node,
        );
        const left = yield* this.callFunction(
          node as unknown as Call,
          hook.fn,
          [],
        );
        if (isFunctionValue(left.value)) hook.cleanup = left.value;
      }
  }
  private attributesOf(record: ElementRecord) {
    return record.props
      .filter(
        ([name, value]) =>
          ATTRIBUTES.has(name) && !(name === "style" && value == null),
      )
      .map(([name, value]) => ({
        name: name === "className" ? "class" : name,
        value: name === "style" ? this.cssText(value) : this.toText(value),
      }));
  }
  /**
   * style={{ fontSize: 20 }} as React writes it: font-size: 20px. A plain
   * number gets px, except where CSS takes a bare number (opacity…).
   */
  private cssText(value: Value): string {
    const box = isReference(value) ? this.heap.get(value.id) : undefined;
    if (!box) return "";
    return [...box.entries]
      .filter(([, v]) => v != null && typeof v !== "boolean")
      .map(([name, v]) => {
        const property = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
        const text =
          typeof v === "number" && v !== 0 && !UNITLESS.has(name)
            ? `${v}px`
            : this.toText(v);
        return `${property}: ${text}`;
      })
      .join("; ");
  }
  private listen(dom: DomNode, record: ElementRecord) {
    this.domSites.set(dom.id, record.node);
    if (this.domBoxes.has(dom.id)) this.domBox(dom, record.node);
    const handler = (name: string) => {
      const value = record.props.find(([prop]) => prop === name)?.[1];
      return isFunctionValue(value) ? value : undefined;
    };
    const click = handler("onClick");
    const change = handler("onChange");
    const submit = handler("onSubmit");
    dom.listeners = [
      ...(click ? ["click"] : []),
      ...(change ? ["change"] : []),
      ...(submit ? ["submit"] : []),
    ];
    if (click || change || submit)
      this.listeners.set(dom.id, {
        click,
        change,
        submit,
        node: record.node,
        tag: dom.tag,
      });
    else this.listeners.delete(dom.id);
  }
  /** A kept node that is not where the new description wants it moves there. */
  private moveTo(
    container: DomNode[],
    dom: DomNode,
    index: number,
    node?: t.Node,
  ) {
    if (container[index] === dom) return;
    const from = container.indexOf(dom);
    if (from < 0) return;
    container.splice(from, 1);
    container.splice(index, 0, dom);
    this.reactCopy = undefined;
    if (node) this.touch(dom.id, "moved");
    if (node)
      this.emit(
        {
          type: "dom-move",
          line: this.line(node),
          nodeId: dom.id,
          tag: dom.tag,
          to: index,
        },
        node,
      );
  }
  /** A commit's change, for the DOM card. The first change of a new commit
      clears the last one's marks, so they last through the next renders. */
  private touch(
    nodeId: string | undefined,
    kind?: DomTouch["kind"],
    detail?: string,
  ) {
    if (this.commitMarks.round !== this.reactRound)
      this.commitMarks = { round: this.reactRound, nodes: [], removed: [] };
    this.reactCopy = undefined;
    if (!nodeId || !kind) return;
    const marks = this.commitMarks.nodes;
    // New says it all; a second change of the same kind adds to the first.
    if (marks.some((m) => m.nodeId === nodeId && m.kind === "new")) return;
    const same = marks.find((m) => m.nodeId === nodeId && m.kind === kind);
    if (same && detail && kind === "attribute")
      same.detail = `${same.detail}, ${detail}`;
    else if (same) same.detail = detail;
    else marks.push({ nodeId, kind, ...(detail ? { detail } : {}) });
  }
  /** The commit phase: make the page match, touching only what differs. */
  private patch(
    rendered: Rendered[],
    container: DomNode[],
    at: number,
    owner?: string,
    /** The element a text sits in: its line is where the text is written. */
    host?: t.Node,
  ): number {
    let index = at;
    for (const item of rendered) {
      if (item.kind === "component") {
        index = this.patch(
          item.instance.rendered,
          container,
          index,
          item.instance.node.id,
          host,
        );
        continue;
      }
      const line = item.kind === "host" ? this.line(item.record.node) : 1;
      if (item.kind === "text") {
        // A subtree memo kept is already on the page: its nodes only move.
        const dom = item.from?.kind === "text" ? item.from.dom : item.dom;
        if (dom) {
          item.dom = dom;
          this.moveTo(container, dom, index);
          if (dom.text !== item.text) {
            const previous = dom.text ?? "";
            dom.text = item.text;
            this.touch(
              dom.id,
              "text",
              `${JSON.stringify(previous)} → ${JSON.stringify(item.text)}`,
            );
            this.emit(
              {
                type: "dom-text",
                line: host
                  ? this.line(host)
                  : (this.steps.at(-1)?.event.line ?? 1),
                nodeId: dom.id,
                text: item.text,
                previous,
              },
              host,
            );
          }
        } else {
          item.dom = {
            id: `dom-${this.serial++}`,
            tag: "#text",
            attributes: [],
            text: item.text,
            listeners: [],
            children: [],
            ...(owner ? { owner } : {}),
          };
          container.splice(index, 0, item.dom);
          this.touch(item.dom.id, "new");
        }
        item.from = undefined;
        index++;
        continue;
      }
      const kept = item.from?.kind === "host" ? item.from.dom : item.dom;
      if (kept) {
        item.dom = kept;
        this.moveTo(container, kept, index, item.record.node);
        const next = this.attributesOf(item.record);
        // Against what the node had before this commit, every one that differs.
        const before = kept.attributes;
        for (const a of next)
          if (before.find((b) => b.name === a.name)?.value !== a.value) {
            kept.attributes = next;
            this.touch(kept.id, "attribute", `${a.name}="${a.value}"`);
            this.emit(
              {
                type: "dom-attribute",
                line,
                nodeId: kept.id,
                name: a.name,
                value: a.value,
              },
              item.record.node,
            );
          }
        kept.attributes = next;
        this.listen(kept, item.record);
        this.patch(item.children, kept.children, 0, owner, item.record.node);
      } else {
        if (this.countDom(this.reactDom) >= PAGE_NODE_LIMIT)
          throw new ToolLimitError(
            `This page has more than ${PAGE_NODE_LIMIT} nodes, which is more than the visualizer can show.`,
            line,
          );
        const node: DomNode = {
          id: `dom-${this.serial++}`,
          tag: item.record.tag,
          attributes: this.attributesOf(item.record),
          listeners: [],
          children: [],
          ...(owner ? { owner } : {}),
        };
        item.dom = node;
        container.splice(index, 0, node);
        this.listen(node, item.record);
        this.attachRef(item.record, node);
        // Its own text arrives with it; the elements inside come one by one.
        const texts = item.children.filter((c) => c.kind === "text");
        this.patch(texts, node.children, 0, owner, item.record.node);
        this.touch(node.id, "new");
        this.emit(
          {
            type: "dom-create",
            line,
            nodeId: node.id,
            tag: node.tag,
            text: texts.map((c) => (c.kind === "text" ? c.text : "")).join(""),
          },
          item.record.node,
        );
        let inner = 0;
        for (const c of item.children) {
          if (c.kind === "text") inner++;
          else
            inner = this.patch(
              [c],
              node.children,
              inner,
              owner,
              item.record.node,
            );
        }
      }
      item.from = undefined;
      index++;
    }
    return index;
  }
  private countDom(nodes: DomNode[]): number {
    return nodes.reduce((n, node) => n + 1 + this.countDom(node.children), 0);
  }
  /** The native target first, then the hosts above it, before any render. */
  private domPath(id: string, nodes = this.reactDom): DomNode[] {
    for (const node of nodes) {
      if (node.id === id) return [node];
      const inner = this.domPath(id, node.children);
      if (inner.length) return [...inner, node];
    }
    return [];
  }
  /** React dispatches a single event, and batches all of its handlers. */
  private *dispatchInteraction(
    action: Interaction,
    nativeEdit?: { value: string; checked?: boolean },
    deferFlush = false,
  ): Run<boolean> {
    const path = this.domPath(action.target);
    const targetDom = path[0];
    if (!targetDom || targetDom.tag === "#text") return false;
    const disabled = (dom: DomNode) =>
      ["button", "input", "select", "textarea"].includes(dom.tag) &&
      dom.attributes.some((a) => a.name === "disabled" && a.value === "true");
    if (disabled(targetDom)) return false;
    if (
      action.kind === "click" &&
      !nativeEdit &&
      targetDom.tag === "input" &&
      targetDom.attributes.some(
        (a) => a.name === "type" && a.value === "checkbox",
      )
    ) {
      const target = this.domBox(targetDom, this.domSites.get(targetDom.id)!);
      const edit = {
        value: action.value ?? domValue(targetDom),
        checked:
          action.checked ??
          !targetDom.attributes.some(
            (a) => a.name === "checked" && a.value === "true",
          ),
      };
      this.holding.push(target.value);
      try {
        const prevented = yield* this.dispatchInteraction(action, edit, true);
        yield* this.dispatchInteraction(
          { kind: "input", target: action.target, ...edit },
          edit,
          true,
        );
        yield* this.flushRenders();
        this.restoreControl(action.target);
        return prevented;
      } finally {
        this.holding.pop();
      }
    }
    const edited = nativeEdit ?? (action.kind === "input" ? action : undefined);
    const kind = action.kind === "input" ? "change" : action.kind;
    const handlers = path.flatMap((dom) => {
      const listener = this.listeners.get(dom.id);
      const fn = listener?.[kind];
      return listener && fn && !(kind === "click" && disabled(dom))
        ? [{ dom, listener, fn }]
        : [];
    });
    let prevented = false;
    let stopped = false;
    if (handlers.length) {
      const { listener, fn } = handlers[0];
      const node = listener.node;
      // The interaction travels to the callback itself, which can be declared
      // away from its JSX listener. Modeled natives have no source body.
      const handler = this.functionTable.get(fn.id)?.node ?? node;
      this.emit(
        {
          type: "interaction",
          line: this.line(handler),
          kind: action.kind,
          target: action.target,
          tag: targetDom.tag,
          typed: action.kind === "input" ? action.value : undefined,
          ...(edited?.checked !== undefined ? { checked: edited.checked } : {}),
        },
        handler,
      );
      const target = this.domBox(
        targetDom,
        this.domSites.get(targetDom.id) ?? node,
      );
      const targetBox = this.heap.get((target.value as Reference).id)!;
      if (edited) {
        this.setProperty(
          targetBox,
          "value",
          {
            value: edited.value,
            source: { kind: "code", line: this.line(node) },
          },
          node,
          true,
        );
        if (edited.checked !== undefined)
          this.setProperty(
            targetBox,
            "checked",
            {
              value: edited.checked,
              source: { kind: "code", line: this.line(node) },
            },
            node,
            true,
          );
      }
      // Every event can cancel what the browser would do by itself.
      const preventDefault = this.makeNative("preventDefault", [], (_a, at) => {
        prevented = true;
        this.setProperty(
          eventBox,
          "defaultPrevented",
          { value: true, source: { kind: "code", line: this.line(at) } },
          at,
        );
        return {
          value: undefined,
          source: { kind: "code", line: this.line(at) },
        };
      });
      const stopPropagation = this.makeNative(
        "stopPropagation",
        [],
        (_a, at) => {
          stopped = true;
          return {
            value: undefined,
            source: { kind: "code", line: this.line(at) },
          };
        },
      );
      const isDefaultPrevented = this.makeNative(
        "isDefaultPrevented",
        [],
        (_a, at) => ({
          value: prevented,
          source: { kind: "code", line: this.line(at) },
        }),
      );
      const isPropagationStopped = this.makeNative(
        "isPropagationStopped",
        [],
        (_a, at) => ({
          value: stopped,
          source: { kind: "code", line: this.line(at) },
        }),
      );
      const event = this.allocate(
        "object",
        [
          ["type", action.kind === "input" ? "change" : action.kind],
          ["target", target.value],
          ["currentTarget", null],
          ["defaultPrevented", false],
          ["preventDefault", preventDefault],
          ["stopPropagation", stopPropagation],
          ["isDefaultPrevented", isDefaultPrevented],
          ["isPropagationStopped", isPropagationStopped],
        ],
        node,
      );
      const eventBox = this.heap.get((event.value as Reference).id)!;
      this.holding.push(event.value);
      try {
        for (const { dom, listener, fn } of handlers) {
          if (stopped) break;
          // The input was already edited by the native action: do not reset
          // its properties from the old controlled attributes here.
          const current =
            dom === targetDom ? target : this.domBox(dom, listener.node);
          this.setProperty(eventBox, "currentTarget", current, listener.node);
          yield* this.callFunction(listener.node as unknown as Call, fn, [
            event,
          ]);
        }
      } finally {
        this.setProperty(
          eventBox,
          "currentTarget",
          { value: null, source: { kind: "code", line: this.line(node) } },
          node,
        );
        this.holding.pop();
      }
    }
    // Default submission also happens when the program omitted onSubmit.
    if (action.kind === "submit" && !prevented)
      this.emit({
        type: "submit-reload",
        line: this.line(this.domSites.get(targetDom.id)!),
        target: action.target,
      });
    if (!deferFlush) {
      yield* this.flushRenders();
      if (edited) this.restoreControl(action.target);
    }
    // A submit button's default follows its click, unless that click was
    // canceled. The preview records only the click: student code decides
    // whether this default action happens, entirely inside the interpreter.
    if (action.kind === "click" && !prevented && !deferFlush) {
      const active = this.domPath(action.target);
      const button = active.find((dom) => dom.tag === "button");
      const type = button?.attributes.find((a) => a.name === "type")?.value;
      const form = button
        ? active
            .slice(active.indexOf(button) + 1)
            .find((dom) => dom.tag === "form")
        : undefined;
      if (
        button &&
        !disabled(button) &&
        type !== "button" &&
        type !== "reset" &&
        form
      )
        yield* this.dispatchInteraction({ kind: "submit", target: form.id });
    }
    return prevented;
  }
  /** Restore controlled fields after the whole native event batch. */
  private restoreControl(id: string) {
    const live = this.findDom(id);
    if (
      this.domBoxes.has(id) &&
      live?.attributes.some((a) => a.name === "value" || a.name === "checked")
    )
      this.domBox(live, this.domSites.get(id)!);
  }
  /** What the learner did, in order; then the page waits for the next thing. */
  private *interactions(): Run<boolean> {
    for (const action of this.options.interactions ?? []) {
      yield* this.dispatchInteraction(action);
      this.runEventLoop();
      // Nothing is in flight now: keep state, handlers and effects, and let
      // discarded events and render temporaries leave the heap.
      this.sweep();
    }
    const submits = (nodes: DomNode[], form = false): boolean =>
      nodes.some(
        (dom) =>
          (form &&
            dom.tag === "button" &&
            !dom.attributes.some(
              (a) =>
                (a.name === "disabled" && a.value === "true") ||
                (a.name === "type" &&
                  (a.value === "button" || a.value === "reset")),
            )) ||
          submits(dom.children, form || dom.tag === "form"),
      );
    if (!this.listeners.size && !submits(this.reactDom)) return false;
    this.emit({
      type: "wait-interaction",
      line: this.steps.at(-1)?.event.line ?? 1,
    });
    return true;
  }
  // ---- the event loop -------------------------------------------------
  private touchedClock() {
    this.clockCopy = undefined;
  }
  /** A function the interpreter itself provides, callable by the program. */
  private makeNative(
    name: string,
    params: string[],
    call: (args: Operand[], node: t.Node, receiver?: Value) => Evaluated,
  ): FunctionValue {
    const id = `fn-${this.serial++}`;
    this.functionTable.set(id, { native: call });
    return { kind: "function", id, name, params };
  }
  private isNative(id: string) {
    return (this.functionTable.get(id) as { native?: unknown } | undefined)
      ?.native as
      | ((args: Operand[], node: t.Node, receiver?: Value) => Evaluated)
      | undefined;
  }
  private queueMicrotask(
    label: string,
    node: t.Node,
    run: () => void,
    fn?: FunctionValue,
  ) {
    this.microtasks.push({ id: `micro-${this.serial++}`, label, run, fn });
    this.touchedClock();
    this.emit(
      { type: "queued", queue: "microtask", label, line: this.line(node) },
      node,
    );
  }
  /** The promise class: its boxes are made by the interpreter, not by a body. */
  private promiseClass(): ClassValue {
    const id = "class-Promise";
    if (!this.classTable.has(id))
      this.classTable.set(id, {
        id,
        name: "Promise",
        environment: this.environment,
        methods: new Map(),
        fields: [],
        builtin: "promise",
      });
    return { kind: "class", id, name: "Promise", params: ["executor"] };
  }
  /** Map and Set: JavaScript's own, made when a program first names one. */
  private collectionClass(name: "Map" | "Set"): ClassValue {
    const id = `class-${name}`;
    if (!this.classTable.has(id))
      this.classTable.set(id, {
        id,
        name,
        environment: this.environment,
        methods: new Map(),
        fields: [],
        builtin: name === "Map" ? "map" : "set",
      });
    return { kind: "class", id, name, params: ["iterable"] };
  }
  /** A new promise box, pending, with its record beside it. */
  private makePromise(node: t.Node): Reference {
    const info = this.classTable.get(this.promiseClass().id)!;
    const made = this.allocate("object", [["state", "pending"]], node, info);
    const ref = made.value as Reference;
    this.promises.set(ref.id, {
      state: "pending",
      value: undefined,
      handled: false,
      reactions: [],
    });
    return ref;
  }
  /** Settling writes what the box knows, then lines up who was waiting. */
  private settle(
    promise: Reference,
    state: "fulfilled" | "rejected",
    value: Value,
    node: t.Node,
  ) {
    const record = this.promises.get(promise.id);
    if (!record || record.state !== "pending") return;
    // A promise settled with a promise waits for that one instead.
    const inner = isReference(value) ? this.promises.get(value.id) : undefined;
    if (inner && state === "fulfilled") {
      this.follow(value as Reference, promise, node);
      return;
    }
    record.state = state;
    record.value = value;
    const box = this.heap.get(promise.id)!;
    this.setProperty(
      box,
      "state",
      { value: state, source: { kind: "code", line: this.line(node) } },
      node,
    );
    this.setProperty(
      box,
      "value",
      { value, source: { kind: "code", line: this.line(node) } },
      node,
    );
    for (const reaction of record.reactions.splice(0))
      this.scheduleReaction(record, reaction, node);
  }
  /** `p.then(f)` inside a reaction: this promise ends where that one does. */
  private follow(
    inner: Reference,
    outer: Reference,
    node: t.Node,
    preserved?: { state: "fulfilled" | "rejected"; value: Value },
  ) {
    const record = this.promises.get(inner.id)!;
    record.handled = true;
    const reaction = {
      onFulfilled: this.makeNative("resolve", ["value"], (args) => {
        this.settle(
          outer,
          preserved?.state ?? "fulfilled",
          preserved ? preserved.value : args[0]?.value,
          node,
        );
        return {
          value: undefined,
          source: { kind: "code", line: this.line(node) },
        };
      }),
      onRejected: this.makeNative("reject", ["reason"], (args) => {
        this.settle(outer, "rejected", args[0]?.value, node);
        return {
          value: undefined,
          source: { kind: "code", line: this.line(node) },
        };
      }),
      result: this.makePromise(node),
      node,
    };
    if (record.state === "pending") record.reactions.push(reaction);
    else this.scheduleReaction(record, reaction, node);
  }
  private scheduleReaction(
    record: { state: "pending" | "fulfilled" | "rejected"; value: Value },
    reaction: {
      onFulfilled?: FunctionValue;
      onRejected?: FunctionValue;
      onFinally?: FunctionValue;
      result: Reference;
      node: t.Node;
    },
    node: t.Node,
  ) {
    const rejected = record.state === "rejected";
    const handler =
      reaction.onFinally ??
      (rejected ? reaction.onRejected : reaction.onFulfilled);
    const label = handler?.name
      ? `${handler.name}()`
      : rejected
        ? "catch"
        : "then";
    const run = () => {
      if (!handler) {
        // Nothing to run here: the answer passes straight through.
        this.settle(
          reaction.result,
          rejected ? "rejected" : "fulfilled",
          record.value,
          reaction.node,
        );
        return;
      }
      try {
        const answer = this.drain(
          this.callFunction(
            reaction.node as unknown as Call,
            handler,
            reaction.onFinally
              ? []
              : [
                  {
                    value: record.value,
                    source: {
                      kind: "code" as const,
                      line: this.line(reaction.node),
                    },
                  },
                ],
          ),
        );
        if (reaction.onFinally) {
          // PromiseResolve(cleanup).then(() => original outcome): only a
          // failed cleanup replaces that outcome. The outer promise follows
          // this continuation, so it never runs ahead of the cleanup.
          const cleanup =
            isReference(answer.value) && this.promises.has(answer.value.id)
              ? answer.value
              : this.makePromise(reaction.node);
          if (cleanup !== answer.value)
            this.settle(cleanup, "fulfilled", answer.value, reaction.node);
          const continued = this.makePromise(reaction.node);
          this.follow(cleanup, continued, reaction.node, {
            state: rejected ? "rejected" : "fulfilled",
            value: record.value,
          });
          this.settle(reaction.result, "fulfilled", continued, reaction.node);
        } else
          this.settle(
            reaction.result,
            "fulfilled",
            answer.value,
            reaction.node,
          );
      } catch (signal) {
        if (signal instanceof ThrowSignal)
          this.settle(reaction.result, "rejected", signal.value, reaction.node);
        else throw signal;
      }
    };
    this.queueMicrotask(label, node, run, handler);
  }
  /** Nothing waits for real: when the stack empties, the clock moves on. */
  /** A rejection nobody was waiting for ends the program, as a browser says. */
  private unhandledRejection() {
    for (const [id, record] of this.promises)
      if (record.state === "rejected" && !record.handled)
        throw new InterpreterError(
          `Uncaught (in promise) ${this.thrownAs(record.value)}. Nothing was waiting for this promise with .catch(…).`,
          this.steps.find(
            (s) => s.event.type === "heap-allocate" && s.event.objectId === id,
          )?.event.line,
        );
  }
  private runEventLoop() {
    for (;;) {
      const micro = this.microtasks.shift();
      if (micro) {
        this.touchedClock();
        this.emit({
          type: "dequeued",
          queue: "microtask",
          label: micro.label,
          at: this.now,
          line: this.steps.at(-1)?.event.line ?? 1,
        });
        micro.run();
        continue;
      }
      // A task and its microtasks are done: React renders what they asked
      // for, all at once, before the next timer (a timer's setState, or one
      // after an await, renders here).
      if (
        this.options.mode === "react" &&
        this.instances.some((i) => i.dirty)
      ) {
        this.drain(this.flushRenders());
        continue;
      }
      if (!this.timers.length) return;
      this.timers.sort((a, b) => a.due - b.due || a.order - b.order);
      const timer = this.timers.shift()!;
      const moved = timer.due > this.now;
      this.now = Math.max(this.now, timer.due);
      this.touchedClock();
      this.emit({
        type: "dequeued",
        queue: "timer",
        label: timer.label,
        at: this.now,
        moved,
        line: this.line(
          this.functionTable.get(timer.fn.id)?.node ?? ({} as t.Node),
        ),
      });
      this.drain(
        this.callFunction(
          (this.functionTable.get(timer.fn.id)?.node ?? {}) as unknown as Call,
          timer.fn,
          timer.args,
        ),
      );
      if (timer.every !== undefined && !this.cleared.has(timer.id))
        this.repeat(timer);
    }
  }
  /**
   * One question a sort asks: with a function, an ordinary call the learner
   * watches; without one, the entries are compared as text (10 before 9).
   */
  private *comparing(
    call: Call,
    compare: Value | undefined,
    a: Evaluated,
    b: Evaluated,
  ): Run<boolean> {
    if (!isFunctionValue(compare))
      return this.toText(a.value) > this.toText(b.value);
    const answer = yield* this.callFunction(call, compare, [a, b]);
    return Number(this.primitive(answer.value)) > 0;
  }
  /** A method's callback: an ordinary call, one per entry. */
  private *invokeCallback(
    call: Call,
    fn: FunctionValue,
    args: (i: number) => Evaluated[],
    i: number,
    before: Evaluated[] = [],
  ): Run<Evaluated> {
    return yield* this.callFunction(call, fn, [...before, ...args(i)]);
  }
  /** setTimeout leaves work for later; clearTimeout takes it back. */
  private *timerCall(call: t.CallExpression, name: string): Run<Evaluated> {
    const line = this.line(call);
    const args = yield* this.evaluateArguments(call.arguments);
    // clearTimeout and clearInterval are one: either stops either kind.
    if (name === "clearTimeout" || name === "clearInterval") {
      const id = this.toText(args[0]?.value);
      this.timers = this.timers.filter((timer) => timer.id !== id);
      this.cleared.add(id);
      this.touchedClock();
      return { value: undefined, source: { kind: "code", line } };
    }
    const fn = args[0]?.value;
    if (!isFunctionValue(fn))
      throw new InterpreterError(
        `${name}() needs a function to run later; it got ${formatValue(args[0]?.value, this.heapSnapshot())}.`,
        line,
        "TypeError",
      );
    const delay = Math.max(
      0,
      Math.trunc(Number(this.primitive(args[1]?.value))) || 0,
    );
    const id = `timer-${this.serial++}`;
    const label = `${fn.name || "anonymous"}()`;
    this.timers.push({
      id,
      due: this.now + delay,
      order: this.serial++,
      label,
      fn,
      args: args.slice(2),
      // An interval never shorter than 1ms, so virtual time always moves.
      ...(name === "setInterval" ? { every: Math.max(1, delay), runs: 0 } : {}),
    });
    this.touchedClock();
    this.emit(
      {
        type: "queued",
        queue: "timer",
        label,
        due: this.now + delay,
        timerId: id,
        line,
      },
      call,
    );
    return { value: id, source: { kind: "code", line } };
  }
  /** An interval that ran goes back in the queue, one interval later. */
  private repeat(timer: (typeof this.timers)[number]) {
    const runs = (timer.runs ?? 0) + 1;
    const line = this.line(
      this.functionTable.get(timer.fn.id)?.node ?? ({} as t.Node),
    );
    // A real page would keep it going for as long as it stays open.
    if (runs >= MAX_INTERVAL_RUNS)
      throw new ToolLimitError(
        `setInterval(${timer.label}) ran ${runs} times and nothing stopped it; a page would keep it going. clearInterval(id) stops it.`,
        line,
      );
    const due = this.now + timer.every!;
    this.timers.push({ ...timer, due, order: this.serial++, runs });
    this.touchedClock();
    this.emit({
      type: "queued",
      queue: "timer",
      label: timer.label,
      due,
      timerId: timer.id,
      line,
    });
  }
  private errorClass(name: string): ClassValue {
    const id = `class-${name}`;
    if (!this.classTable.has(id))
      this.classTable.set(id, {
        id,
        name,
        parentId: name === "Error" ? undefined : this.errorClass("Error").id,
        environment: this.environment,
        methods: new Map(),
        fields: [],
        builtin: "error",
      });
    return { kind: "class", id, name, params: ["message"] };
  }
  /** The object a caught engine error becomes: `new TypeError(message)`. */
  private errorObject(error: InterpreterError, node: t.Node): Value {
    const info = this.classTable.get(this.errorClass(error.type).id)!;
    const made = this.allocate("object", [], node, info);
    this.setProperty(
      this.heap.get((made.value as Reference).id)!,
      "message",
      { value: error.message, source: { kind: "code", line: this.line(node) } },
      node,
    );
    return made.value;
  }
  /** How a thrown value reads in the error: `Error: boom`, or the value. */
  private thrownAs(value: Value): string {
    const box = isReference(value) ? this.heap.get(value.id) : undefined;
    return box?.className && box.entries.has("message")
      ? `${box.className}: ${this.toText(box.entries.get("message"))}`
      : formatValue(value, this.heapSnapshot());
  }
  /**
   * Does `x ??= …` have to work out its right side at all? `??=` stores only
   * over null or undefined, `||=` only over a false-ish value, `&&=` only
   * over a true-ish one; the others always do.
   */
  private needsRight(assignment: string, current: Value) {
    if (assignment === "??=") return current === null || current === undefined;
    if (assignment === "||=") return !current;
    if (assignment === "&&=") return !!current;
    return true;
  }
  /** The `this` of the function running now, looked up like a name. */
  private currentThis(): Value {
    for (
      let scope: Environment | undefined = this.environment;
      scope;
      scope = scope.parent
    ) {
      const binding = scope.bindings.get("this");
      if (binding) return binding.value;
    }
    return undefined;
  }
  /** Every class in the chain, from this one outwards. */
  private chainOf(id?: string): ClassInfo[] {
    const chain: ClassInfo[] = [];
    for (let at = id; at;) {
      const info = this.classTable.get(at);
      if (!info || chain.includes(info)) break;
      chain.push(info);
      at = info.parentId;
    }
    return chain;
  }
  /** A method of the box's class, or of the one it extends, and so on. */
  private methodOf(box: HeapBox | undefined, key: string) {
    for (const info of this.chainOf(box?.classId)) {
      const method = info.methods.get(key);
      if (method) return method;
    }
    return undefined;
  }
  /** A key of the box itself, not of its class: what hasOwnProperty asks. */
  private ownsKey(box: HeapBox, key: string): boolean {
    // A Map's entries are not properties; it has none of its own.
    if (isCollection(box.type)) return false;
    return box.entries.has(key) || (box.type === "array" && key === "length");
  }
  /** What a box answers with: its own entry, else a method of its class. */
  private lookup(box: HeapBox, key: string): Value {
    if (isCollection(box.type))
      return key === "size" ? box.entries.size : this.methodOf(box, key);
    if (box.entries.has(key)) return box.entries.get(key);
    if (box.type === "array" && key === "length") return box.entries.size;
    const method = this.methodOf(box, key);
    if (method !== undefined || key !== "name") return method;
    // An error's name lives on its class, as Error.prototype.name does: a
    // class that extends Error without setting one is still called "Error".
    return this.chainOf(box.classId).find((info) => info.builtin === "error")
      ?.name;
  }
  /** `new C(…)`: a box of its own, then the constructors, outermost first. */
  private *construct(
    node: t.NewExpression,
    value: ClassValue,
    args: Operand[],
  ): Run<Evaluated> {
    const info = this.classTable.get(value.id)!;
    if (info.builtin === "promise") {
      const promise = this.makePromise(node);
      const executor = args[0]?.value;
      if (!isFunctionValue(executor))
        throw new InterpreterError(
          "Promise resolver is not a function. new Promise() needs (resolve, reject) => …",
          this.line(node),
          "TypeError",
        );
      // The function runs at once, as in JavaScript; what it is handed are
      // two functions that settle this box whenever they are called.
      yield* this.callFunction(node as unknown as Call, executor, [
        {
          value: this.makeNative("resolve", ["value"], (given) => {
            this.settle(promise, "fulfilled", given[0]?.value, node);
            return {
              value: undefined,
              source: { kind: "code", line: this.line(node) },
            };
          }),
          source: { kind: "code", line: this.line(node) },
        },
        {
          value: this.makeNative("reject", ["reason"], (given) => {
            this.settle(promise, "rejected", given[0]?.value, node);
            return {
              value: undefined,
              source: { kind: "code", line: this.line(node) },
            };
          }),
          source: { kind: "code", line: this.line(node) },
        },
      ]);
      return { value: promise, source: { kind: "heap", id: promise.id } };
    }
    const made = this.allocate("object", [], node, info);
    yield* this.runConstructor(info, made.value as Reference, args, node);
    return {
      value: made.value,
      source: { kind: "heap", id: (made.value as Reference).id },
    };
  }
  private *runConstructor(
    info: ClassInfo,
    instance: Reference,
    args: Operand[],
    node: t.Node,
  ): Run<void> {
    if (info.builtin === "error") {
      const box = this.heap.get(instance.id)!;
      const message = args[0]?.value;
      this.setProperty(
        box,
        "message",
        {
          value: message === undefined ? "" : this.toText(message),
          source: args[0]?.source ?? { kind: "code", line: this.line(node) },
        },
        node,
      );
      return;
    }
    if (!info.constructorFn) {
      // No constructor of its own: the parent's runs with the same arguments.
      const parent = this.classTable.get(info.parentId ?? "");
      if (parent) yield* this.runConstructor(parent, instance, args, node);
      yield* this.runFields(info, instance);
      return;
    }
    this.constructing.push({ info, instance });
    try {
      // With no parent there is no super() to wait for: the fields are stored
      // before the constructor's own statements.
      if (!info.parentId) yield* this.runFields(info, instance);
      yield* this.callFunction(
        node as unknown as Call,
        info.constructorFn,
        args,
        instance,
      );
    } finally {
      this.constructing.pop();
    }
  }
  /** `total = 0` in a class body: stored on the box, with `this` in reach. */
  private *runFields(info: ClassInfo, instance: Reference): Run<void> {
    if (!info.fields.length) return;
    const previous = this.environment;
    const scope = new Environment(
      `fields-${this.serial++}`,
      `${info.name} fields`,
      "block",
      info.environment,
    );
    scope.initialize("this", instance, "parameter", this.line(info.fields[0]));
    this.environment = scope;
    try {
      const box = this.heap.get(instance.id)!;
      for (const field of info.fields)
        this.setProperty(
          box,
          (field.key as t.Identifier).name,
          field.value
            ? yield* this.evaluate(field.value as t.Expression)
            : {
                value: undefined,
                source: { kind: "code", line: this.line(field) },
              },
          field,
        );
    } finally {
      this.environment = previous;
    }
  }
  private makeFunction(node: t.Function, name: string): FunctionValue {
    const id = `fn-${this.serial++}`;
    this.functionTable.set(id, { node, environment: this.environment });
    for (let e: Environment | undefined = this.environment; e; e = e.parent)
      e.captured = true;
    return {
      kind: "function",
      id,
      name,
      params: node.params.map((p) =>
        this.text(t.isAssignmentPattern(p) ? p.left : p),
      ),
    };
  }
  private heapSnapshot(): HeapObject[] {
    return (this.heapList ??= [...this.heap.values()].map((object) => {
      let copy = this.heapCopies.get(object.id);
      if (!copy) {
        copy = {
          id: object.id,
          type: object.type,
          className: object.className,
          entries: [...object.entries].map(([key, value]) =>
            object.keys
              ? { key, value, entryKey: object.keys.get(key) }
              : { key, value },
          ),
        };
        this.heapCopies.set(object.id, copy);
      }
      return copy;
    }));
  }
  private touched(id: string) {
    this.heapCopies.delete(id);
    this.heapList = undefined;
  }
  private allocate(
    type: HeapObject["type"],
    entries: [string, Value][],
    node: t.Node,
    instanceOf?: ClassInfo,
  ): Evaluated {
    const line = this.line(node);
    if (this.heap.size >= MAX_OBJECTS)
      throw new ToolLimitError(
        `This program keeps more than ${MAX_OBJECTS} objects alive, which is more than the visualizer can show.`,
        line,
      );
    if (entries.length > MAX_ENTRIES)
      throw new ToolLimitError(
        `This object has more than ${MAX_ENTRIES} entries, which is more than the visualizer can show.`,
        line,
      );
    const id = `#${++this.heapSerial}`;
    this.heap.set(id, {
      id,
      type,
      className: instanceOf?.name,
      classId: instanceOf?.id,
      entries: new Map(type === "object" ? jsOrder(entries) : entries),
    });
    this.heapList = undefined;
    const value: Reference = { kind: "ref", id };
    this.emit(
      {
        type: "heap-allocate",
        line,
        objectId: id,
        objectType: type,
        className: instanceOf?.name,
        ...(instanceOf?.builtin === "props" ||
        this.chainOf(instanceOf?.id).some((info) => info.builtin === "dom")
          ? {
              builtin:
                instanceOf?.builtin === "props"
                  ? ("props" as const)
                  : ("dom" as const),
            }
          : {}),
        value,
      },
      node,
    );
    return { value, source: { kind: "heap", id } };
  }
  /** The object and key a member expression names, e.g. `o.inner["n"]`. */
  private *place(
    node: Member,
    doing: "reading" | "setting" | "deleting",
    given?: Evaluated,
  ): Run<{ object: HeapBox; key: string }> {
    const target = given ?? (yield* this.evaluate(node.object));
    const key = node.computed
      ? this.toText((yield* this.evaluate(node.property)).value)
      : (node.property as t.Identifier).name;
    const line = this.line(node);
    if (target.value == null && t.isThisExpression(node.object))
      throw new InterpreterError(
        `this is undefined here: the function was called on its own, with no object before the dot, so there is nothing for this.${key} to read.`,
        line,
        "TypeError",
      );
    if (target.value == null)
      throw new InterpreterError(
        doing === "deleting"
          ? "Cannot convert undefined or null to object."
          : `Cannot ${doing === "reading" ? "read" : "set"} properties of ${formatValue(target.value)} (${doing} '${key}').`,
        line,
        "TypeError",
      );
    if (!isReference(target.value))
      throw new InterpreterError(
        `Only arrays and objects have properties in the visualizer, so far; ${this.text(node.object)} is ${formatValue(target.value)}.`,
        line,
      );
    const object = this.heap.get(target.value.id)!;
    if (
      doing !== "reading" &&
      this.chainOf(object.classId).some((info) => info.builtin === "dom")
    )
      unsupported(node, `DOM property .${key} is read-only`);
    return { object, key };
  }
  /**
   * `s.length`, `s[0]`, `Math.PI`: nothing in the heap is read, so these are
   * computations, shown in the Expression lab with the text in place of `s`.
   */
  private *primitiveProperty(
    node: Member,
    receiver?: Evaluated,
  ): Run<Evaluated | { receiver: Evaluated }> {
    const line = this.line(node);
    const computed = (value: Value, resolved: string, operands: Operand[]) => {
      this.emit(
        {
          type: "evaluate",
          line,
          expression: this.text(node),
          resolved,
          value,
          operands,
        },
        node,
      );
      return { value, source: { kind: "evaluation" as const } };
    };
    const space =
      !receiver &&
      !node.computed &&
      t.isIdentifier(node.object) &&
      !this.hasBinding(node.object.name)
        ? models(namespaces, node.object.name)
        : undefined;
    if (space) {
      const label = `${(node.object as t.Identifier).name}.${(node.property as t.Identifier).name}`;
      const constant = models(
        space.constants,
        (node.property as t.Identifier).name,
      );
      if (constant === undefined)
        return unsupported(node, `${label} is not available yet`);
      return computed(constant, label, []);
    }
    const target = receiver ?? (yield* this.evaluate(node.object));
    if (typeof target.value !== "string") return { receiver: target };
    const key = node.computed
      ? yield* this.evaluate(node.property)
      : { value: (node.property as t.Identifier).name, source: undefined };
    const name = this.toText(key.value);
    const index = Number(name);
    const value =
      name === "length"
        ? target.value.length
        : Number.isInteger(index) && index >= 0
          ? target.value[index]
          : undefined;
    return computed(
      value,
      node.computed
        ? `${formatValue(target.value)}[${formatValue(key.value)}]`
        : `${formatValue(target.value)}.${name}`,
      [
        { ...target, label: this.text(node.object) },
        ...(key.source
          ? [
              {
                value: key.value,
                source: key.source,
                label: this.text(node.property),
              },
            ]
          : []),
      ],
    );
  }
  private *getProperty(node: Member, receiver?: Evaluated): Run<Evaluated> {
    const primitive = yield* this.primitiveProperty(node, receiver);
    if (!("receiver" in primitive)) return primitive;
    // The receiver is already evaluated; it must not run twice.
    const { object, key } = yield* this.place(
      node,
      "reading",
      primitive.receiver,
    );
    if (isCollection(object.type)) {
      // `size`, and nothing else: entries are reached with get and has.
      const value = key === "size" ? object.entries.size : undefined;
      this.emit(
        {
          type: "property-read",
          line: this.line(node),
          objectId: object.id,
          key,
          value,
          expression: this.text(node),
          propertyOf: object.type,
        },
        node,
      );
      return { value, source: { kind: "heap", id: object.id, key } };
    }
    if (
      this.chainOf(object.classId).some((info) => info.builtin === "dom") &&
      !object.entries.has(key) &&
      !this.methodOf(object, key)
    )
      unsupported(node, `DOM property .${key}`);
    const value = this.lookup(object, key);
    this.emit(
      {
        type: "property-read",
        line: this.line(node),
        objectId: object.id,
        key,
        value,
        expression: this.text(node),
      },
      node,
    );
    return { value, source: { kind: "heap", id: object.id, key } };
  }
  private setProperty(
    object: HeapBox,
    key: string,
    result: Evaluated,
    node: t.Node,
    modeledDomEdit = false,
  ) {
    const line = this.line(node);
    if (isCollection(object.type))
      unsupported(
        node,
        `properties of a ${object.className}; its entries are set with ${object.type === "map" ? "m.set(key, value)" : "s.add(value)"}`,
      );
    if (
      !modeledDomEdit &&
      object.classId &&
      this.chainOf(object.classId).some((info) => info.builtin === "dom")
    )
      unsupported(node, `DOM property .${key} is read-only`);
    if (object.type === "array" && key === "length")
      return this.setLength(object, result, node);
    if (object.type === "array") {
      if (!isIndex(key))
        return unsupported(node, "arrays take numbered entries only, for now");
      if (Number(key) > object.entries.size)
        throw new InterpreterError(
          `Writing entry ${key} of an array with ${object.entries.size} would leave holes in it. Fill the entries in order.`,
          line,
        );
    }
    if (!object.entries.has(key) && object.entries.size >= MAX_ENTRIES)
      throw new ToolLimitError(
        `This object has more than ${MAX_ENTRIES} entries, which is more than the visualizer can show.`,
        line,
      );
    const previousValue = object.entries.get(key);
    const added = !object.entries.has(key);
    object.entries.set(key, result.value);
    // A new whole-number key takes its place among the others, as in JavaScript.
    if (added && object.type === "object" && isIndex(key)) {
      const ordered = jsOrder([...object.entries]);
      object.entries.clear();
      for (const [k, v] of ordered) object.entries.set(k, v);
    }
    this.touched(object.id);
    this.emit(
      {
        type: "property-write",
        line,
        objectId: object.id,
        key,
        previousValue,
        value: result.value,
        source: result.source,
      },
      node,
    );
  }
  /** An entry leaves its box: the last of an array, or a property of an object. */
  private removeEntry(object: HeapBox, key: string, node: t.Node) {
    const previousValue = object.entries.get(key);
    object.entries.delete(key);
    object.keys?.delete(key);
    this.touched(object.id);
    this.emit(
      {
        type: "property-delete",
        line: this.line(node),
        objectId: object.id,
        objectType: object.type,
        key,
        previousValue,
      },
      node,
    );
  }
  /** A keyed search: one step, to the row or to the box when it is missing. */
  private findEntry(
    box: HeapBox,
    given: Evaluated | undefined,
    method: string,
    node: t.Node,
  ) {
    const key = keyText(given?.value);
    const present = box.entries.has(key);
    const value = box.entries.get(key);
    this.emit(
      {
        type: "lookup",
        line: this.line(node),
        objectId: box.id,
        collection: box.type as Collection,
        method,
        key,
        entryKey: given?.value,
        found: present,
        value: method === "get" ? value : present,
      },
      node,
    );
    return { key, present, value };
  }
  /** A new row, or a new value in an existing one, which keeps its place. */
  private putEntry(
    box: HeapBox,
    key: Evaluated,
    value: Evaluated,
    node: t.Node,
  ) {
    const text = keyText(key.value);
    const added = !box.entries.has(text);
    if (added && box.entries.size >= MAX_ENTRIES)
      throw new ToolLimitError(
        `This object has more than ${MAX_ENTRIES} entries, which is more than the visualizer can show.`,
        this.line(node),
      );
    const previousValue = box.entries.get(text);
    // -0 is kept as 0, as JavaScript does, for a map's key and a set's value.
    const stored = Object.is(key.value, -0) ? 0 : key.value;
    const written = box.type === "set" ? stored : value.value;
    box.entries.set(text, written);
    if (box.type === "map" && added) (box.keys ??= new Map()).set(text, stored);
    this.touched(box.id);
    this.emit(
      {
        type: "property-write",
        line: this.line(node),
        objectId: box.id,
        key: text,
        previousValue,
        value: written,
        source: value.source,
        collection: box.type as Collection,
        entryKey: box.type === "map" ? box.keys!.get(text) : written,
      },
      node,
    );
  }
  /**
   * What for…of, a spread, Array.from and new Map / new Set walk, read live
   * one item at a time. `m.keys()`, `m.values()` and `m.entries()` are read
   * here, where they are consumed at once: the visualizer has no iterators.
   */
  private *walkable(node: t.Node): Run<Walk> {
    const { subject, view } = yield* this.walkSubject(node);
    return this.walkOf(subject, view) ?? this.notIterable(subject, node);
  }
  private notIterable(subject: Evaluated, node: t.Node): never {
    throw new InterpreterError(
      `${formatValue(subject.value, this.heapSnapshot())} is not iterable: the visualizer walks arrays, text, maps and sets.`,
      this.line(node),
      "TypeError",
    );
  }
  /** What a walk goes through, with `m.keys()` and the like read in place. */
  private *walkSubject(
    node: t.Node,
  ): Run<{ subject: Evaluated; view?: "keys" | "values" | "entries" }> {
    let view: "keys" | "values" | "entries" | undefined;
    let subject: Evaluated;
    const callee = t.isCallExpression(node) ? node.callee : undefined;
    if (
      t.isCallExpression(node) &&
      t.isMemberExpression(callee) &&
      !callee.computed &&
      t.isIdentifier(callee.property) &&
      ["keys", "values", "entries"].includes(callee.property.name) &&
      node.arguments.length === 0
    ) {
      const receiver = yield* this.evaluate(callee.object);
      const box = isReference(receiver.value)
        ? this.heap.get(receiver.value.id)
        : undefined;
      if (box && isCollection(box.type)) {
        view = callee.property.name as "keys" | "values" | "entries";
        subject = receiver;
      } else subject = yield* this.callMethod(node, callee, receiver);
    } else subject = yield* this.evaluate(node);
    return { subject, view };
  }
  /** The walk through text, an array, a map or a set; none for anything else. */
  private walkOf(
    subject: Evaluated,
    view?: "keys" | "values" | "entries",
  ): Walk | undefined {
    const value = subject.value;
    if (typeof value === "string") {
      // Text is walked character by character; there is no box to read
      // from, so each one arrives as a value of its own.
      const characters = [...value];
      let i = 0;
      return {
        walked: subject,
        next: () =>
          i < characters.length
            ? { value: characters[i++], source: subject.source }
            : undefined,
      };
    }
    const box = isReference(value) ? this.heap.get(value.id) : undefined;
    if (box?.type === "array") {
      let i = 0;
      // The length is looked at again every time: entries added on the way
      // are visited too, as in JavaScript.
      return {
        walked: subject,
        next: () => {
          if (i >= box.entries.size) return;
          const key = String(i++);
          return {
            value: box.entries.get(key),
            source: { kind: "heap", id: box.id, key },
            read: { objectId: box.id, key },
          };
        },
      };
    }
    if (box && isCollection(box.type)) {
      // The interpreter's own Map iterator is live in exactly JavaScript's
      // way: an entry added on the way is visited, one deleted before its
      // turn is not.
      const rows = box.entries.keys();
      const collection = box.type;
      const mode = view ?? (collection === "map" ? "entries" : "values");
      return {
        walked: subject,
        next: () => {
          const step = rows.next();
          if (step.done) return;
          const key = step.value;
          const entry: Evaluated = {
            value: box.entries.get(key),
            source: { kind: "heap", id: box.id, key, collection },
          };
          const keyOf: Evaluated =
            collection === "map"
              ? {
                  value: box.keys!.get(key),
                  source: {
                    kind: "heap",
                    id: box.id,
                    key,
                    collection,
                    part: "key",
                  },
                }
              : entry;
          if (mode === "entries")
            return {
              ...entry,
              pair: { objectId: box.id, key: keyOf, value: entry },
            };
          const item = mode === "keys" ? keyOf : entry;
          return {
            ...item,
            read: {
              objectId: box.id,
              key,
              collection,
              ...(mode === "keys" && collection === "map"
                ? { part: "key" as const }
                : {}),
            },
          };
        },
      };
    }
  }
  /** A [key, value] pair the program holds: a real array in the heap. */
  private pairBox(pair: NonNullable<WalkItem["pair"]>, node: t.Node) {
    return this.allocate(
      "array",
      [
        ["0", pair.key.value],
        ["1", pair.value.value],
      ],
      node,
    );
  }
  /** new Map(pairs) and new Set(values): an empty box, then entry by entry. */
  private *makeCollection(
    node: t.NewExpression,
    value: ClassValue,
  ): Run<Evaluated> {
    const info = this.classTable.get(value.id)!;
    const made = this.allocate(info.builtin as Collection, [], node, info);
    const box = this.heap.get((made.value as Reference).id)!;
    const given = node.arguments[0];
    let subject: Evaluated | undefined;
    let view: "keys" | "values" | "entries" | undefined;
    // new Set(...xs) hands over xs[0] as its argument, as any call does.
    if (t.isSpreadElement(given))
      subject = (yield* this.evaluateArguments(node.arguments))[0];
    else if (given && !t.isArgumentPlaceholder(given))
      ({ subject, view } = yield* this.walkSubject(given));
    // new Map(undefined) and new Set(null) are empty, as in JavaScript.
    if (subject && subject.value != null) {
      const walk =
        this.walkOf(subject, view) ?? this.notIterable(subject, node);
      this.holding.push(walk.walked.value);
      try {
        for (let item = walk.next(); item; item = walk.next()) {
          if (box.type === "set") {
            // A set of a map's entries holds [key, value] pairs.
            const entry = item.pair ? this.pairBox(item.pair, node) : item;
            if (box.entries.has(keyText(entry.value)))
              this.findEntry(box, entry, "add", node);
            else this.putEntry(box, entry, entry, node);
            continue;
          }
          const [key, entryValue] = item.pair
            ? [item.pair.key, item.pair.value]
            : this.entryOf(item, node);
          this.putEntry(box, key, entryValue, node);
        }
      } finally {
        this.holding.pop();
      }
    }
    return { value: made.value, source: { kind: "heap", id: box.id } };
  }
  /** An item of new Map([...]): a box whose entries 0 and 1 are read. */
  private entryOf(item: Evaluated, node: t.Node): [Evaluated, Evaluated] {
    const pair = isReference(item.value)
      ? this.heap.get(item.value.id)
      : undefined;
    if (!pair)
      throw new InterpreterError(
        `Iterator value ${formatValue(item.value)} is not an entry object: new Map() needs [key, value] pairs.`,
        this.line(node),
        "TypeError",
      );
    const read = (key: string): Evaluated => {
      const value = this.lookup(pair, key);
      this.emit(
        {
          type: "property-read",
          line: this.line(node),
          objectId: pair.id,
          key,
          value,
        },
        node,
      );
      return { value, source: { kind: "heap", id: pair.id, key } };
    };
    return [read("0"), read("1")];
  }
  private static mapMethods = new Set([
    "get",
    "set",
    "has",
    "delete",
    "clear",
    "forEach",
    "keys",
    "values",
    "entries",
  ]);
  private static setMethods = new Set([
    "add",
    "has",
    "delete",
    "clear",
    "forEach",
    "keys",
    "values",
    "entries",
  ]);
  /** JavaScript has them since 2025; the visualizer does not, yet. */
  private static setAlgebra = new Set([
    "union",
    "intersection",
    "difference",
    "symmetricDifference",
    "isSubsetOf",
    "isSupersetOf",
    "isDisjointFrom",
  ]);
  /** The methods of a Map and a Set, each one step or one row at a time. */
  private *collectionMethod(
    call: Call,
    callee: Member,
    name: string,
    box: HeapBox,
    target: Evaluated,
  ): Run<Evaluated> {
    const line = this.line(call);
    const isMap = box.type === "map";
    if (!isMap && Interpreter.setAlgebra.has(name))
      return unsupported(call, `Set.prototype.${name}() is not available yet`);
    const known = isMap ? Interpreter.mapMethods : Interpreter.setMethods;
    if (!known.has(name))
      throw new InterpreterError(
        `${this.text(callee)} is not a function: a ${isMap ? "Map" : "Set"} has no method ${name}.`,
        line,
        "TypeError",
      );
    if (name === "keys" || name === "values" || name === "entries")
      return unsupported(
        call,
        `${name}() hands back an iterator, which the visualizer does not model; spread it: [...${this.text(callee.object)}.${name}()]`,
      );
    const args = yield* this.evaluateArguments(call.arguments);
    const nothing: Evaluated = {
      value: undefined,
      source: { kind: "code", line },
    };
    switch (name) {
      case "get": {
        const found = this.findEntry(box, args[0], "get", call);
        return found.present
          ? {
              value: found.value,
              source: {
                kind: "heap",
                id: box.id,
                key: found.key,
                collection: "map",
              },
            }
          : { value: undefined, source: { kind: "evaluation" } };
      }
      case "has":
        return {
          value: this.findEntry(box, args[0], "has", call).present,
          source: { kind: "evaluation" },
        };
      case "set":
        this.putEntry(box, args[0] ?? nothing, args[1] ?? nothing, call);
        return target;
      case "add": {
        const value = args[0] ?? nothing;
        if (box.entries.has(keyText(value.value)))
          this.findEntry(box, value, "add", call);
        else this.putEntry(box, value, value, call);
        return target;
      }
      case "delete": {
        const key = keyText(args[0]?.value);
        if (!box.entries.has(key)) {
          this.findEntry(box, args[0], "delete", call);
          return { value: false, source: { kind: "evaluation" } };
        }
        this.removeEntry(box, key, call);
        return { value: true, source: { kind: "evaluation" } };
      }
      case "clear":
        for (const key of [...box.entries.keys()])
          this.removeEntry(box, key, call);
        return nothing;
      default:
        return yield* this.collectionForEach(call, box, args, target);
    }
  }
  /** forEach on a map: (value, key, map); on a set: (value, value, set). */
  private *collectionForEach(
    call: Call,
    box: HeapBox,
    args: Operand[],
    target: Evaluated,
  ): Run<Evaluated> {
    const fn = args[0]?.value;
    if (!isFunctionValue(fn))
      throw new InterpreterError(
        `${formatValue(fn, this.heapSnapshot())} is not a function.`,
        this.line(call),
        "TypeError",
      );
    const collection = box.type as Collection;
    // Live, as a for…of is: the interpreter's own Map iterator.
    const rows = box.entries.keys();
    for (let step = rows.next(); !step.done; step = rows.next()) {
      const key = step.value;
      const value: Evaluated = {
        value: box.entries.get(key),
        source: { kind: "heap", id: box.id, key, collection },
      };
      const keyOf: Evaluated =
        collection === "map"
          ? {
              value: box.keys!.get(key),
              source: {
                kind: "heap",
                id: box.id,
                key,
                collection,
                part: "key",
              },
            }
          : value;
      yield* this.callFunction(call, fn, [value, keyOf, target]);
    }
    return {
      value: undefined,
      source: { kind: "code", line: this.line(call) },
    };
  }
  /** `xs.length = 1`: an array can be cut short, never stretched into holes. */
  private setLength(object: HeapBox, result: Evaluated, node: t.Node) {
    const line = this.line(node);
    const size = Number(this.primitive(result.value));
    if (!Number.isInteger(size) || size < 0 || size > 4294967295)
      throw new InterpreterError("Invalid array length.", line, "RangeError");
    if (size > object.entries.size)
      throw new InterpreterError(
        `Setting the length of an array with ${object.entries.size} entries to ${size} would leave holes in it. Add entries with push() instead.`,
        line,
      );
    while (object.entries.size > size)
      this.removeEntry(object, String(object.entries.size - 1), node);
  }
  /**
   * Methods. None of them is JavaScript's own: each is modelled here, against
   * the heap, and leaves behind the same reads and writes a learner would
   * have to do by hand. That is why shift() costs a write per entry.
   */
  private *callMethod(
    call: Call,
    callee: Member,
    // Already evaluated by an optional chain, which must not run it twice.
    receiver?: Evaluated,
  ): Run<Evaluated> {
    const line = this.line(call);
    if (callee.computed) return yield* this.callEntry(call, callee, receiver);
    const name = (callee.property as t.Identifier).name;
    const namespace =
      !receiver &&
      t.isIdentifier(callee.object) &&
      !this.hasBinding(callee.object.name)
        ? callee.object.name
        : undefined;
    const computed = (
      value: Value,
      args: Operand[],
      shown: string,
    ): Evaluated => {
      this.emit(
        {
          type: "evaluate",
          line,
          expression: this.text(call),
          resolved: shown,
          value,
          operands: args,
        },
        call,
      );
      return { value, source: { kind: "evaluation" } };
    };
    const listed = (args: Evaluated[]) =>
      args.map((a) => formatValue(a.value, this.heapSnapshot())).join(", ");
    const space = namespace ? models(namespaces, namespace) : undefined;
    if (space) {
      const model =
        namespace === "Math" && name === "random"
          ? () => this.random()
          : models(space.functions, name);
      if (!model)
        return unsupported(call, `${namespace}.${name}() is not available yet`);
      const args = yield* this.evaluateArguments(call.arguments);
      return computed(
        model(args.map((a) => this.primitive(a.value))),
        args,
        `${namespace}.${name}(${listed(args)})`,
      );
    }
    if (namespace === "JSON") return yield* this.json(call, name, computed);
    if (namespace === "Map" || namespace === "Set")
      return unsupported(call, `${namespace}.${name}() is not available yet`);
    if (namespace === "Promise") {
      const args = yield* this.evaluateArguments(call.arguments);
      const settled = (state: "fulfilled" | "rejected", value: Value) => {
        const promise = this.makePromise(call);
        this.settle(promise, state, value, call);
        return {
          value: promise,
          source: { kind: "heap" as const, id: promise.id },
        };
      };
      if (name === "resolve") return settled("fulfilled", args[0]?.value);
      if (name === "reject") return settled("rejected", args[0]?.value);
      if (name === "all" || name === "race") {
        const box = isReference(args[0]?.value)
          ? this.heap.get(args[0].value.id)
          : undefined;
        if (box?.type !== "array")
          throw new InterpreterError(
            `Promise.${name}() needs an array.`,
            line,
            "TypeError",
          );
        const items = [...box.entries.values()];
        const promise = this.makePromise(call);
        const results: Value[] = new Array(items.length).fill(undefined);
        let left = items.length;
        if (name === "all" && !left)
          this.settle(
            promise,
            "fulfilled",
            this.allocate("array", [], call).value,
            call,
          );
        items.forEach((item, i) => {
          const record = isReference(item)
            ? this.promises.get(item.id)
            : undefined;
          const done = (state: "fulfilled" | "rejected", value: Value) => {
            if (name === "race")
              return this.settle(promise, state, value, call);
            if (state === "rejected")
              return this.settle(promise, "rejected", value, call);
            results[i] = value;
            if (--left === 0)
              this.settle(
                promise,
                "fulfilled",
                this.allocate(
                  "array",
                  results.map((v, n): [string, Value] => [String(n), v]),
                  call,
                ).value,
                call,
              );
          };
          if (!record) return done("fulfilled", item);
          record.handled = true;
          const reaction = {
            onFulfilled: this.makeNative("receive", ["value"], (given) => {
              done("fulfilled", given[0]?.value);
              return {
                value: undefined,
                source: { kind: "code" as const, line },
              };
            }),
            onRejected: this.makeNative("fail", ["reason"], (given) => {
              done("rejected", given[0]?.value);
              return {
                value: undefined,
                source: { kind: "code" as const, line },
              };
            }),
            result: this.makePromise(call),
            node: call,
          };
          if (record.state === "pending") record.reactions.push(reaction);
          else this.scheduleReaction(record, reaction, call);
        });
        return { value: promise, source: { kind: "heap", id: promise.id } };
      }
      return unsupported(call, `Promise.${name}() is not available yet`);
    }
    const plainArgs = !call.arguments.some((a) => t.isSpreadElement(a));
    if (namespace === "Array" && name === "from" && plainArgs) {
      // A map or a set is walked; anything else is read as before.
      const { subject, view } = call.arguments[0]
        ? yield* this.walkSubject(call.arguments[0])
        : {
            subject: {
              value: undefined,
              source: { kind: "code", line } as Source,
            },
          };
      const box = isReference(subject.value)
        ? this.heap.get(subject.value.id)
        : undefined;
      let items: Evaluated[] | undefined;
      if ((box && isCollection(box.type)) || view) {
        const walk = this.walkOf(subject, view)!;
        items = [];
        for (let item = walk.next(); item; item = walk.next())
          items.push(item.pair ? this.pairBox(item.pair, call) : item);
      }
      const rest: Evaluated[] = [];
      for (const node of call.arguments.slice(1))
        rest.push(yield* this.evaluate(node));
      return yield* this.arrayFrom(call, [subject, ...rest], items);
    }
    if (namespace === "Object" && name === "fromEntries" && plainArgs) {
      const given = call.arguments[0];
      const { subject, view } = given
        ? yield* this.walkSubject(given)
        : {
            subject: {
              value: undefined,
              source: { kind: "code", line } as Source,
            },
          };
      const walk = this.walkOf(subject, view);
      if (!walk || typeof subject.value === "string")
        throw new InterpreterError(
          "Object.fromEntries() needs [key, value] pairs: an array of them, or a Map.",
          line,
          "TypeError",
        );
      const entries: [string, Value][] = [];
      for (let item = walk.next(); item; item = walk.next()) {
        const [key, value] = item.pair
          ? [item.pair.key, item.pair.value]
          : this.entryOf(item, call);
        entries.push([this.toText(key.value), value.value]);
      }
      return this.showBuilt(
        call,
        this.allocate("object", entries, call),
        [{ ...subject, label: given ? this.text(given) : "" }],
        `Object.fromEntries(${formatValue(subject.value, this.heapSnapshot())})`,
      );
    }
    if (namespace === "Object" || namespace === "Array") {
      const args = yield* this.evaluateArguments(call.arguments);
      const subject = args[0]?.value;
      const object = isReference(subject)
        ? this.heap.get(subject.id)
        : undefined;
      if (namespace === "Array" && name === "isArray")
        return computed(
          object?.type === "array",
          args,
          `Array.isArray(${formatValue(subject, this.heapSnapshot())})`,
        );
      if (namespace === "Array" && name === "from")
        return yield* this.arrayFrom(call, args);
      if (namespace === "Object" && name === "hasOwn") {
        if (!object)
          throw new InterpreterError(
            "Cannot convert undefined or null to object.",
            line,
            "TypeError",
          );
        const key = this.toText(args[1]?.value);
        return computed(
          this.ownsKey(object, key),
          args,
          `Object.hasOwn(${formatValue(subject, this.heapSnapshot())}, ${formatValue(key)})`,
        );
      }
      if (
        namespace === "Object" &&
        (name === "keys" || name === "values" || name === "entries")
      ) {
        if (!object)
          throw new InterpreterError(
            `Object.${name}() needs an array or an object.`,
            line,
            "TypeError",
          );
        // A Map's entries are not properties: it lists none.
        const own = isCollection(object.type) ? [] : [...object.entries];
        // entries: one small [key, value] array per entry, then the list.
        const list =
          name === "keys"
            ? own.map(([key]) => key)
            : name === "values"
              ? own.map(([, value]) => value)
              : own.map(
                  ([key, value]) =>
                    this.allocate(
                      "array",
                      [
                        ["0", key],
                        ["1", value],
                      ],
                      call,
                    ).value,
                );
        return this.showBuilt(
          call,
          this.allocate(
            "array",
            list.map((v, i): [string, Value] => [String(i), v]),
            call,
          ),
          args,
          `Object.${name}(${listed(args)})`,
        );
      }
      if (namespace === "Object" && name === "assign") {
        if (!object)
          throw new InterpreterError(
            "Object.assign() needs an array or an object to copy into.",
            line,
            "TypeError",
          );
        // Entry by entry into the box that was given, which comes back.
        for (const source of args.slice(1)) {
          const from = isReference(source.value)
            ? this.heap.get(source.value.id)
            : undefined;
          if (!from || isCollection(from.type)) continue;
          for (const [key, value] of [...from.entries])
            this.setProperty(
              object,
              key,
              { value, source: { kind: "heap", id: from.id, key } },
              call,
            );
        }
        return args[0];
      }
      if (namespace === "Object" && name === "fromEntries") {
        if (object?.type !== "array")
          throw new InterpreterError(
            "Object.fromEntries() needs an array of [key, value] pairs.",
            line,
            "TypeError",
          );
        const entries = [...object.entries.values()].map(
          (pair): [string, Value] => {
            const box = isReference(pair) ? this.heap.get(pair.id) : undefined;
            if (!box)
              throw new InterpreterError(
                `Object.fromEntries() needs pairs; it got ${formatValue(pair, this.heapSnapshot())}.`,
                line,
                "TypeError",
              );
            return [this.toText(box.entries.get("0")), box.entries.get("1")];
          },
        );
        return this.showBuilt(
          call,
          this.allocate("object", entries, call),
          args,
          `Object.fromEntries(${listed(args)})`,
        );
      }
      return unsupported(call, `${namespace}.${name}() is not available yet`);
    }
    const target = receiver ?? (yield* this.evaluate(callee.object));
    const object = isReference(target.value)
      ? this.heap.get(target.value.id)
      : undefined;
    const record = isReference(target.value)
      ? this.promises.get(target.value.id)
      : undefined;
    if (record && ["then", "catch", "finally"].includes(name)) {
      const args = yield* this.evaluateArguments(call.arguments);
      const fn = (at: number) => {
        const value = args[at]?.value;
        return isFunctionValue(value) ? value : undefined;
      };
      const result = this.makePromise(call);
      record.handled = true;
      const reaction =
        name === "finally"
          ? { onFinally: fn(0), result, node: call }
          : name === "catch"
            ? { onRejected: fn(0), result, node: call }
            : { onFulfilled: fn(0), onRejected: fn(1), result, node: call };
      if (record.state === "pending") record.reactions.push(reaction);
      else this.scheduleReaction(record, reaction, call);
      return { value: result, source: { kind: "heap", id: result.id } };
    }
    const own = object && this.lookup(object, name);
    if (isFunctionValue(own))
      return yield* this.callFunction(call, own, undefined, target.value);
    if (typeof target.value === "string" || typeof target.value === "number") {
      const self = target.value;
      const model =
        typeof self === "string"
          ? models(stringMethods, name)
          : models(numberMethods, name);
      if (!model)
        return unsupported(
          call,
          `.${name}() is not available yet for ${typeof self === "string" ? "text" : "numbers"}`,
        );
      const args = yield* this.evaluateArguments(call.arguments);
      let result;
      try {
        result = (
          model as (self: Primitive, args: Primitive[]) => Primitive | string[]
        )(
          self,
          args.map((a) => this.primitive(a.value)),
        );
      } catch (error) {
        // toFixed(200), repeat(-1): JavaScript's own complaint, on this line.
        throw new InterpreterError(
          (error as Error).message,
          line,
          errorTypeOf(error),
        );
      }
      const shown = `${formatValue(self)}.${name}(${args.map((a) => formatValue(a.value, this.heapSnapshot())).join(", ")})`;
      const operands = [
        { ...target, label: this.text(callee.object) },
        ...args,
      ];
      if (Array.isArray(result)) {
        result.forEach((part) => this.checkValue(part, line));
        return this.showBuilt(
          call,
          this.allocate(
            "array",
            result.map((v, i): [string, Value] => [String(i), v]),
            call,
          ),
          operands,
          shown,
        );
      }
      this.checkValue(result, line);
      this.emit(
        {
          type: "evaluate",
          line,
          expression: this.text(call),
          resolved: shown,
          value: result,
          operands,
        },
        call,
      );
      return { value: result, source: { kind: "evaluation" } };
    }
    // Is the key in the box itself? A method its class gives it is not.
    if (object && name === "hasOwnProperty") {
      const args = yield* this.evaluateArguments(call.arguments);
      const key = this.toText(args[0]?.value);
      const value = this.ownsKey(object, key);
      this.emit(
        {
          type: "evaluate",
          line,
          expression: this.text(call),
          resolved: `${formatValue(target.value, this.heapSnapshot())}.hasOwnProperty(${formatValue(key)})`,
          value,
          operands: args,
        },
        call,
      );
      return { value, source: { kind: "evaluation" } };
    }
    if (object && isCollection(object.type))
      return yield* this.collectionMethod(call, callee, name, object, target);
    if (!object || object.type !== "array")
      throw new InterpreterError(
        `Only arrays, text and numbers have methods in the visualizer, so far; ${this.text(callee.object)} is ${formatValue(target.value, this.heapSnapshot())}.`,
        line,
      );
    const args = yield* this.evaluateArguments(call.arguments);
    const size = () => object.entries.size;
    const at = (i: number) => object.entries.get(String(i));
    const entry = (i: number): Evaluated => ({
      value: at(i),
      source: { kind: "heap", id: object.id, key: String(i) },
    });
    // A read the call answers with (pop, shift, at) marks the call, so the
    // line shows it as that value. A read on the way (reverse, sort, each
    // entry handed to a callback) marks nothing: the call is not that value.
    const read = (i: number, answers = true): Evaluated => {
      this.emit(
        {
          type: "property-read",
          line,
          objectId: object.id,
          key: String(i),
          value: at(i),
        },
        answers ? call : undefined,
      );
      return entry(i);
    };
    const removeLast = () => this.removeEntry(object, String(size() - 1), call);
    /**
     * splice(): the box comes to hold `next`, where every kept entry has moved
     * the same distance. Only entries that change are written, in an order
     * that never overwrites a value before it has moved: new slots first, then
     * the rest from the back when the array grows, from the front when it
     * shrinks. What is left over at the end is removed.
     */
    const rewrite = (next: Evaluated[]) => {
      const was = size();
      for (let i = was; i < next.length; i++)
        this.setProperty(object, String(i), next[i], call);
      const kept = Array.from(
        { length: Math.min(was, next.length) },
        (_, i) => i,
      );
      if (next.length > was) kept.reverse();
      for (const i of kept)
        if (!sameValue(at(i), next[i].value))
          this.setProperty(object, String(i), next[i], call);
      while (size() > next.length) removeLast();
    };
    const whole = (a?: Evaluated) => {
      const n = Math.trunc(Number(this.primitive(a?.value)));
      return Number.isNaN(n) ? 0 : n;
    };
    const shown = () => formatValue(target.value, this.heapSnapshot());
    const values = () => [...object.entries.values()];
    const nothing: Evaluated = {
      value: undefined,
      source: { kind: "code", line },
    };
    switch (name) {
      case "push":
        for (const arg of args)
          this.setProperty(object, String(size()), arg, call);
        return {
          value: size(),
          source: { kind: "heap", id: object.id, key: "length" },
        };
      case "pop": {
        if (!size()) return nothing;
        const last = read(size() - 1);
        removeLast();
        return { value: last.value, source: { kind: "evaluation" } };
      }
      case "shift": {
        if (!size()) return nothing;
        const first = read(0);
        // Everything after it moves one place down: that is what shift costs.
        for (let i = 1; i < size(); i++)
          this.setProperty(object, String(i - 1), entry(i), call);
        removeLast();
        return { value: first.value, source: { kind: "evaluation" } };
      }
      case "unshift": {
        for (const arg of [...args].reverse()) {
          for (let i = size(); i > 0; i--)
            this.setProperty(object, String(i), entry(i - 1), call);
          this.setProperty(object, "0", arg, call);
        }
        return {
          value: size(),
          source: { kind: "heap", id: object.id, key: "length" },
        };
      }
      case "includes":
      case "indexOf":
      case "lastIndexOf": {
        const wanted = args[0]?.value;
        // includes() also finds NaN; indexOf() uses === and never does.
        const matches = (v: Value) =>
          binaryOperation("===", v, wanted) === true ||
          (name === "includes" &&
            typeof v === "number" &&
            typeof wanted === "number" &&
            Number.isNaN(v) &&
            Number.isNaN(wanted));
        const list = values();
        const n = list.length;
        let found = -1;
        // An array has no index of its values: each entry it looks at is a
        // read, compared with what it wants, until one is equal.
        const compare = (i: number) => {
          const equal = matches(list[i]);
          this.emit({
            type: "property-read",
            line,
            objectId: object.id,
            key: String(i),
            value: list[i],
            compared: { with: wanted, equal },
          });
          return equal;
        };
        if (name === "lastIndexOf") {
          // From the end, or from the index given (counted back if negative).
          const from = args.length > 1 ? whole(args[1]) : n - 1;
          for (let i = from < 0 ? n + from : Math.min(from, n - 1); i >= 0; i--)
            if (compare(i)) {
              found = i;
              break;
            }
        } else {
          const from = whole(args[1]);
          for (let i = from < 0 ? Math.max(n + from, 0) : from; i < n; i++)
            if (compare(i)) {
              found = i;
              break;
            }
        }
        return computed(
          name === "includes" ? found >= 0 : found,
          args,
          `${shown()}.${name}(${args.map((a) => formatValue(a.value)).join(", ")})`,
        );
      }
      case "at": {
        const i = whole(args[0]);
        const k = i < 0 ? size() + i : i;
        return k >= 0 && k < size()
          ? read(k)
          : computed(undefined, args, `${shown()}.at(${listed(args)})`);
      }
      case "fill": {
        const n = size();
        const from = args.length > 1 ? whole(args[1]) : 0;
        const to = args.length > 2 ? whole(args[2]) : n;
        const start = from < 0 ? Math.max(n + from, 0) : Math.min(from, n);
        const end = to < 0 ? Math.max(n + to, 0) : Math.min(to, n);
        for (let i = start; i < end; i++)
          if (!sameValue(at(i), args[0]?.value))
            this.setProperty(
              object,
              String(i),
              args[0] ?? { value: undefined, source: { kind: "code", line } },
              call,
            );
        return target;
      }
      case "reverse": {
        // Pair by pair from the outside in, as JavaScript does: both ends are
        // read before either is written, so each value leaves from where it
        // really was. A pair of equal values has nothing to swap.
        for (let low = 0, high = size() - 1; low < high; low++, high--) {
          if (sameValue(at(low), at(high))) continue;
          const lower = read(low, false);
          const upper = read(high, false);
          const held = (e: Evaluated): Evaluated => ({
            value: e.value,
            source: { kind: "evaluation" },
          });
          this.setProperty(object, String(low), held(upper), call);
          this.setProperty(object, String(high), held(lower), call);
        }
        return target;
      }
      case "sort": {
        const compare = args[0]?.value;
        if (compare !== undefined && !isFunctionValue(compare))
          throw new InterpreterError(
            `The comparison function must be either a function or undefined: ${formatValue(compare, this.heapSnapshot())}.`,
            line,
            "TypeError",
          );
        // JavaScript takes every entry out, sorts them aside and puts them
        // back; entries added while it works are left where they are.
        const items = values().map((_, i) => read(i, false));
        // Without a comparison, entries are compared as text: 10 before 9.
        // undefined is never compared; it always goes last.
        const after = this.comparing.bind(this, call, compare);
        const sorted = [
          ...(yield* mergeSort(
            items.filter((e) => e.value !== undefined),
            after,
          )),
          ...items.filter((e) => e.value === undefined),
        ];
        sorted.forEach((e, i) => {
          if (!sameValue(at(i), e.value))
            this.setProperty(
              object,
              String(i),
              { value: e.value, source: { kind: "evaluation" } },
              call,
            );
        });
        return target;
      }
      case "splice": {
        const n = size();
        const from = whole(args[0]);
        const start = from < 0 ? Math.max(n + from, 0) : Math.min(from, n);
        const count =
          args.length === 0
            ? 0
            : args.length === 1
              ? n - start
              : Math.min(Math.max(whole(args[1]), 0), n - start);
        // The removed entries go into a new array first, as in JavaScript.
        const removed = this.allocate(
          "array",
          values()
            .slice(start, start + count)
            .map((v, i): [string, Value] => [String(i), v]),
          call,
        );
        const kept = values().map((_, i) => entry(i));
        rewrite([
          ...kept.slice(0, start),
          ...args.slice(2),
          ...kept.slice(start + count),
        ]);
        return removed;
      }
      case "keys":
      case "values":
      case "entries": {
        // JavaScript hands back an iterator; what for…of and spread see of it
        // is this list: indexes, the entries, or [index, entry] pairs.
        const list = values().map((v, i): Value =>
          name === "keys"
            ? i
            : name === "values"
              ? v
              : this.allocate(
                  "array",
                  [
                    ["0", i],
                    ["1", v],
                  ],
                  call,
                ).value,
        );
        return this.showBuilt(
          call,
          this.allocate(
            "array",
            list.map((v, i): [string, Value] => [String(i), v]),
            call,
          ),
          [{ ...target, label: this.text(callee.object) }],
          `${shown()}.${name}()`,
        );
      }
      case "flat": {
        const depth = args[0]?.value === undefined ? 1 : whole(args[0]);
        const out: Value[] = [];
        // Deeper than there are boxes, the walk must be going round a box
        // that contains itself; JavaScript would never finish either.
        const walk = (list: Value[], level: number, nesting: number) => {
          if (nesting > MAX_OBJECTS)
            throw new InterpreterError(
              `${object.id} contains itself, so flattening it that deep would never end.`,
              line,
            );
          for (const v of list) {
            const inner = isReference(v) ? this.heap.get(v.id) : undefined;
            if (inner?.type === "array" && level >= 1)
              walk([...inner.entries.values()], level - 1, nesting + 1);
            else if (out.push(v) > MAX_ENTRIES)
              throw new ToolLimitError(
                `This object has more than ${MAX_ENTRIES} entries, which is more than the visualizer can show.`,
                line,
              );
          }
        };
        walk(values(), depth, 0);
        return this.showBuilt(
          call,
          this.allocate(
            "array",
            out.map((v, i): [string, Value] => [String(i), v]),
            call,
          ),
          [{ ...target, label: this.text(callee.object) }, ...args],
          `${shown()}.flat(${listed(args)})`,
        );
      }
      case "join": {
        const separator =
          args[0]?.value === undefined ? "," : this.toText(args[0].value);
        const text = values()
          .map((v) => (v == null ? "" : this.toText(v)))
          .join(separator);
        return computed(
          text,
          args,
          `${shown()}.join(${formatValue(separator)})`,
        );
      }
      case "slice": {
        const bound = (a?: Evaluated) =>
          a?.value === undefined ? undefined : Number(a.value);
        const part = values().slice(bound(args[0]), bound(args[1]));
        return this.showBuilt(
          call,
          this.allocate(
            "array",
            part.map((v, i): [string, Value] => [String(i), v]),
            call,
          ),
          [{ ...target, label: this.text(callee.object) }, ...args],
          `${shown()}.slice(${listed(args)})`,
        );
      }
      case "concat": {
        const all = values();
        for (const arg of args) {
          const other = isReference(arg.value)
            ? this.heap.get(arg.value.id)
            : undefined;
          if (other?.type === "array") all.push(...other.entries.values());
          else all.push(arg.value);
        }
        return this.showBuilt(
          call,
          this.allocate(
            "array",
            all.map((v, i): [string, Value] => [String(i), v]),
            call,
          ),
          [{ ...target, label: this.text(callee.object) }, ...args],
          `${shown()}.concat(${listed(args)})`,
        );
      }
      case "forEach":
      case "map":
      case "flatMap":
      case "filter":
      case "find":
      case "findIndex":
      case "some":
      case "every":
      case "reduce": {
        const callback = args[0]?.value;
        // The range is fixed before the first callback; entries themselves
        // are still read when visited, after any earlier callback mutations.
        const length = size();
        if (!isFunctionValue(callback))
          throw new InterpreterError(
            `${formatValue(callback, this.heapSnapshot())} is not a function. ${name}() calls the function you give it once per entry.`,
            line,
            "TypeError",
          );
        // The callback is an ordinary call: a frame on the stack, per entry.
        const invoke = this.invokeCallback.bind(this, call, callback, (i) => [
          read(i, false),
          { value: i, source: { kind: "code" as const, line } },
          target,
        ]);
        if (name === "reduce") {
          let start = 0;
          let total: Evaluated | undefined = args[1];
          if (!total) {
            if (!length)
              throw new InterpreterError(
                "Reduce of empty array with no initial value.",
                line,
                "TypeError",
              );
            total = read(0, false);
            start = 1;
          }
          for (let i = start; i < length; i++) {
            if (!object.entries.has(String(i))) continue;
            total = yield* invoke(i, [total]);
          }
          return total;
        }
        // map, flatMap and filter build their result in a new box, entry by
        // entry.
        const built =
          name === "map" || name === "flatMap" || name === "filter"
            ? this.allocate("array", [], call)
            : undefined;
        const result = built && this.heap.get((built.value as Reference).id)!;
        for (let i = 0; i < length; i++) {
          if (!object.entries.has(String(i))) {
            if (name === "map")
              return unsupported(
                call,
                "map() would leave holes in its result; arrays with missing entries are not supported yet",
              );
            // find/findIndex visit a removed entry as undefined; the other
            // methods skip entries removed before their turn.
            if (name !== "find" && name !== "findIndex") continue;
          }
          const item = entry(i);
          const answer = yield* invoke(i);
          if (name === "map")
            this.setProperty(result!, String(i), answer, call);
          else if (name === "flatMap") {
            // A list the callback hands back is poured in, one level only.
            const list = isReference(answer.value)
              ? this.heap.get(answer.value.id)
              : undefined;
            const parts: Evaluated[] =
              list?.type === "array"
                ? [...list.entries.values()].map((value) => ({
                    value,
                    source: answer.source,
                  }))
                : [answer];
            for (const part of parts)
              this.setProperty(
                result!,
                String(result!.entries.size),
                part,
                call,
              );
          } else if (name === "filter" && answer.value)
            this.setProperty(result!, String(result!.entries.size), item, call);
          else if (name === "find" && answer.value) return item;
          else if (name === "findIndex" && answer.value)
            return computed(i, [], `${shown()}.findIndex(…)`);
          else if (name === "some" && answer.value)
            return computed(true, [], `${shown()}.some(…)`);
          else if (name === "every" && !answer.value)
            return computed(false, [], `${shown()}.every(…)`);
        }
        if (built) return built;
        if (name === "findIndex")
          return computed(-1, [], `${shown()}.findIndex(…)`);
        if (name === "some") return computed(false, [], `${shown()}.some(…)`);
        if (name === "every") return computed(true, [], `${shown()}.every(…)`);
        return nothing;
      }
      default:
        return unsupported(call, `.${name}() is not available yet`);
    }
  }
  /**
   * `fs[0]()`, `actions[name]()`: a computed call reaches only a function the
   * program stored in the box itself, and is called with the box as `this`.
   */
  private *callEntry(
    call: Call,
    callee: Member,
    receiver?: Evaluated,
  ): Run<Evaluated> {
    const line = this.line(call);
    const target = receiver ?? (yield* this.evaluate(callee.object));
    const key = this.toText((yield* this.evaluate(callee.property)).value);
    if (target.value == null)
      throw new InterpreterError(
        `Cannot read properties of ${formatValue(target.value)} (reading '${key}').`,
        line,
        "TypeError",
      );
    const object = isReference(target.value)
      ? this.heap.get(target.value.id)
      : undefined;
    const own = object && this.lookup(object, key);
    if (isFunctionValue(own))
      return yield* this.callFunction(call, own, undefined, target.value);
    // A name the value inherits (`xs["push"]`, `o["toString"]`) is a method
    // JavaScript has; the visualizer reaches its own only by their plain
    // names. Anything else really is not a function, and the program can
    // catch that.
    if (!object?.entries.has(key) && this.inherits(target.value, key))
      return unsupported(
        callee,
        "a method is called by its plain name, like xs.push(1)",
      );
    throw new InterpreterError(
      `${this.text(callee)} is not a function.`,
      line,
      "TypeError",
    );
  }
  /**
   * A method that hands back a new box: the box is created, and then the call
   * is shown as the computation it was, so the pieces it was given are seen
   * travelling into it.
   */
  // ---- refs to the page's nodes ----------------------------------------
  /** The node of the page that has the focus, when a program gave it one. */
  private reactFocus?: string;
  /** Each node a ref reached, as a box in the heap, both ways round. */
  private domBoxes = new Map<string, Reference>();
  private domOfBox = new Map<string, string>();
  /** The ref box that points at a node, so it can let go when the node goes. */
  private refHolders = new Map<string, string>();
  /**
   * The class of a node: HTMLInputElement, HTMLButtonElement… all of them
   * HTMLElement, which is where focus() and blur() live.
   */
  private domClass(tag: string): ClassInfo {
    const base = "class-HTMLElement";
    if (!this.classTable.has(base)) {
      const methods = new Map<string, FunctionValue>();
      for (const name of ["focus", "blur"])
        methods.set(
          name,
          this.makeNative(name, [], (_args, node, receiver) => {
            const dom = isReference(receiver)
              ? this.domOfBox.get(receiver.id)
              : undefined;
            const tag = dom ? this.findDom(dom)?.tag : undefined;
            if (dom && tag) {
              // focus() takes it; blur() lets go only of its own focus.
              const before = this.reactFocus;
              this.reactFocus =
                name === "focus" ? dom : before === dom ? undefined : before;
              if (this.reactFocus !== before) this.reactCopy = undefined;
              this.emit(
                {
                  type: "dom-focus",
                  line: this.line(node),
                  nodeId: dom,
                  tag,
                  ...(name === "blur" ? { blur: true } : {}),
                },
                node,
              );
            }
            return {
              value: undefined,
              source: { kind: "code", line: this.line(node) },
            };
          }),
        );
      this.classTable.set(base, {
        id: base,
        name: "HTMLElement",
        environment: this.environment,
        methods,
        fields: [],
        builtin: "dom",
      });
    }
    const name = DOM_CLASSES[tag] ?? "HTMLElement";
    const id = `class-${name}`;
    if (!this.classTable.has(id))
      this.classTable.set(id, {
        id,
        name,
        parentId: base,
        environment: this.environment,
        methods: new Map(),
        fields: [],
        builtin: "dom",
      });
    return this.classTable.get(id)!;
  }
  private findDom(id: string, nodes = this.reactDom): DomNode | undefined {
    for (const n of nodes) {
      if (n.id === id) return n;
      const inner = this.findDom(id, n.children);
      if (inner) return inner;
    }
  }
  /** A DOM node has one identity, whether a ref or an event reaches it. */
  private domBox(dom: DomNode, node: t.Node): Evaluated {
    const attribute = (name: string) =>
      dom.attributes.find((a) => a.name === name)?.value;
    const entries: [string, Value][] = [
      ["tagName", dom.tag.toUpperCase()],
      ["id", attribute("id") ?? ""],
      ["className", attribute("class") ?? ""],
    ];
    if (["input", "select", "textarea", "button", "option"].includes(dom.tag))
      entries.push(["value", domValue(dom)]);
    if (["button", "input", "select", "textarea"].includes(dom.tag))
      entries.push(["disabled", attribute("disabled") === "true"]);
    if (dom.tag === "input") {
      entries.push(
        ["checked", attribute("checked") === "true"],
        ["type", attribute("type") === "checkbox" ? "checkbox" : "text"],
      );
    }
    if (dom.tag === "button") {
      const type = attribute("type");
      entries.push([
        "type",
        type === "button" || type === "reset" ? type : "submit",
      ]);
    }
    if (dom.tag === "input" || dom.tag === "textarea")
      entries.push(["placeholder", attribute("placeholder") ?? ""]);
    let box = this.domBoxes.get(dom.id);
    if (!box) {
      box = this.allocate("object", entries, node, this.domClass(dom.tag))
        .value as Reference;
      this.domBoxes.set(dom.id, box);
      this.domOfBox.set(box.id, dom.id);
      this.reactCopy = undefined;
    } else {
      const object = this.heap.get(box.id)!;
      for (const [key, value] of entries)
        if (!sameValue(object.entries.get(key), value))
          this.setProperty(
            object,
            key,
            { value, source: { kind: "code", line: this.line(node) } },
            node,
            true,
          );
    }
    return { value: box, source: { kind: "heap", id: box.id } };
  }
  /** ref={box}: after the commit, box.current is the node on the page. */
  private attachRef(record: ElementRecord, dom: DomNode) {
    const ref = record.props.find(([name]) => name === "ref")?.[1];
    if (ref === undefined || ref === null) return;
    if (isFunctionValue(ref))
      unsupported(
        record.node,
        "a function as ref; pass a box made by useRef()",
      );
    const holder = isReference(ref) ? this.heap.get(ref.id) : undefined;
    if (!holder || !holder.entries.has("current"))
      unsupported(record.node, "ref needs a box made by useRef()");
    const box = this.domBox(dom, record.node).value as Reference;
    this.refHolders.set(dom.id, holder!.id);
    if (!sameValue(holder!.entries.get("current"), box))
      this.setProperty(
        holder!,
        "current",
        { value: box, source: { kind: "heap", id: box.id } },
        record.node,
      );
  }
  /** A node leaving the page: the ref that held it goes back to null. */
  private detachRef(dom: DomNode, item: Rendered) {
    const holderId = this.refHolders.get(dom.id);
    const box = this.domBoxes.get(dom.id);
    const holder = holderId ? this.heap.get(holderId) : undefined;
    if (holder && box && sameValue(holder.entries.get("current"), box))
      this.setProperty(
        holder,
        "current",
        {
          value: null,
          source: { kind: "code", line: this.steps.at(-1)?.event.line ?? 1 },
        },
        item.kind === "host" ? item.record.node : ({} as t.Node),
      );
    this.refHolders.delete(dom.id);
    if (box) this.domOfBox.delete(box.id);
    this.domBoxes.delete(dom.id);
    if (this.reactFocus === dom.id) {
      this.reactFocus = undefined;
      this.reactCopy = undefined;
    }
  }
  /** `console.log`, `console.error`…: which one, or undefined. */
  private consoleMethod(node: t.MemberExpression): string | undefined {
    return t.isIdentifier(node.object, { name: "console" }) &&
      !node.computed &&
      t.isIdentifier(node.property) &&
      Object.hasOwn(consoleLevels, node.property.name)
      ? node.property.name
      : undefined;
  }
  /** One line in the console: what it shows, and how it looked right then. */
  private log(args: Evaluated[], node: t.Node, level?: ConsoleLevel) {
    const line = this.line(node);
    const entryId = `log-${this.serial++}`;
    this.consoleCopy = undefined;
    const previews = args.map((a) =>
      isReference(a.value)
        ? consoleText(a.value, this.heapSnapshot())
        : undefined,
    );
    this.console.push({
      id: entryId,
      values: args.map((a) => a.value),
      line,
      ...(level ? { level } : {}),
      ...(previews.some(Boolean) ? { previews } : {}),
    });
    this.emit(
      {
        type: "console",
        line,
        values: args.map((a) => a.value),
        sources: args.map((a) => a.source),
        entryId,
        ...(level ? { level } : {}),
      },
      node,
    );
  }
  private consoleFunctions = new Map<string, FunctionValue>();
  /** console.log as a value: a function that prints what it is handed. */
  private consoleFunction(name: string): FunctionValue {
    let fn = this.consoleFunctions.get(name);
    if (!fn) {
      fn = this.makeNative(name, ["...values"], (args, node) => {
        this.log(args, node, consoleLevels[name]);
        return {
          value: undefined,
          source: { kind: "code", line: this.line(node) },
        };
      });
      this.consoleFunctions.set(name, fn);
    }
    return fn;
  }
  /** `new Array(…)` or `Array(…)`, where the program has no Array of its own. */
  private isArrayConstructor(node: t.Node): boolean {
    return (
      (t.isNewExpression(node) || t.isCallExpression(node)) &&
      t.isIdentifier(node.callee, { name: "Array" }) &&
      !this.hasBinding("Array")
    );
  }
  /**
   * `new Array(1, 2)`: an array of those entries. `new Array(3)` alone would
   * be three empty slots, which JavaScript skips in map() and forEach(); the
   * visualizer has no holes, so it asks for the form that fills them.
   */
  private *arrayOf(node: t.NewExpression | t.CallExpression): Run<Evaluated> {
    const args = yield* this.evaluateArguments(node.arguments);
    const [only] = args;
    if (args.length === 1 && typeof only.value === "number") {
      const n = only.value;
      throw new ToolLimitError(
        `new Array(${n}) makes ${n} empty slots, which the visualizer does not show. Write new Array(${n}).fill(value), or Array.from({ length: ${n} }, (_, i) => i).`,
        this.line(node),
      );
    }
    return this.showBuilt(
      node as unknown as Call,
      this.allocate(
        "array",
        args.map((a, i): [string, Value] => [String(i), a.value]),
        node,
      ),
      args,
      `${this.text(node)}`,
    );
  }
  /** `new Array(n).fill(v)`: n entries, each v, made at once. */
  private *filledArray(
    call: t.CallExpression,
    made: t.NewExpression | t.CallExpression,
  ): Run<Evaluated> {
    const line = this.line(call);
    const [size] = yield* this.evaluateArguments(made.arguments);
    const fill = yield* this.evaluateArguments(call.arguments);
    if (fill.length > 1)
      return unsupported(
        call,
        "fill() with a start or an end here: the slots outside it would stay empty",
      );
    const n = typeof size.value === "number" ? size.value : 1;
    if (!Number.isInteger(n) || n < 0)
      throw new InterpreterError("Invalid array length.", line, "RangeError");
    if (n > MAX_ENTRIES)
      throw new ToolLimitError(
        `This object has more than ${MAX_ENTRIES} entries, which is more than the visualizer can show.`,
        line,
      );
    const value = fill[0]?.value;
    return this.showBuilt(
      call,
      this.allocate(
        "array",
        Array.from({ length: n }, (_, i): [string, Value] => [
          String(i),
          value,
        ]),
        call,
      ),
      [
        { ...size, label: this.text(made.arguments[0]) },
        ...fill.map((f, i) => ({ ...f, label: this.text(call.arguments[i]) })),
      ],
      `new Array(${formatValue(size.value)}).fill(${fill.map((f) => formatValue(f.value, this.heapSnapshot())).join(", ")})`,
    );
  }
  private showBuilt(
    call: Call,
    made: Evaluated,
    operands: Operand[],
    shown: string,
  ): Evaluated {
    this.emit(
      {
        type: "evaluate",
        line: this.line(call),
        expression: this.text(call),
        resolved: shown,
        value: made.value,
        operands,
      },
      call,
    );
    return made;
  }
  /**
   * Does this value know that name from JavaScript itself (`push`, `toString`)?
   * Only the name is looked up on the host's prototypes; nothing of the host
   * runs, and the visualizer models the methods it answers with by hand.
   */
  /** Whose names a box inherits; only the names are ever looked at. */
  private prototypeNames(box: HeapBox): object {
    return box.type === "array"
      ? Array.prototype
      : box.type === "map"
        ? Map.prototype
        : box.type === "set"
          ? Set.prototype
          : Object.prototype;
  }
  private inherits(value: Value, key: string) {
    const box = isReference(value) ? this.heap.get(value.id) : undefined;
    if (box && this.methodOf(box, key)) return true;
    const prototype = box
      ? this.prototypeNames(box)
      : isFunctionValue(value)
        ? Function.prototype
        : typeof value === "string"
          ? String.prototype
          : typeof value === "number"
            ? Number.prototype
            : typeof value === "boolean"
              ? Boolean.prototype
              : undefined;
    return !!prototype && key in prototype;
  }
  /** Array.from(text | array | { length }, map?): a new array, entry by entry. */
  private *arrayFrom(
    call: Call,
    args: Evaluated[],
    // What a walk already took out: a map's pairs, a set's values.
    walked?: Evaluated[],
  ): Run<Evaluated> {
    const line = this.line(call);
    const [subject, mapper] = args;
    const object = isReference(subject?.value)
      ? this.heap.get(subject.value.id)
      : undefined;
    let items: Evaluated[];
    if (walked) items = walked;
    else if (typeof subject?.value === "string")
      items = [...subject.value].map((c) => ({
        value: c,
        source: subject.source,
      }));
    else if (object?.type === "array")
      items = [...object.entries.keys()].map((key) => ({
        value: object.entries.get(key),
        source: { kind: "heap", id: object.id, key },
      }));
    else if (subject?.value == null)
      throw new InterpreterError(
        `Array.from() needs text, an array, or an object with a length; it got ${formatValue(subject?.value)}.`,
        line,
        "TypeError",
      );
    else if (!object) items = [];
    else {
      // Any other object is array-like: `{ length: 3 }` gives three entries,
      // and one with no length gives none.
      const length = Math.max(
        0,
        Math.trunc(Number(this.primitive(object.entries.get("length")))) || 0,
      );
      if (length > MAX_ENTRIES)
        throw new ToolLimitError(
          `This object has more than ${MAX_ENTRIES} entries, which is more than the visualizer can show.`,
          line,
        );
      items = Array.from({ length }, (_, i) => ({
        value: object.entries.get(String(i)),
        source: { kind: "heap", id: object.id, key: String(i) } as Source,
      }));
    }
    if (mapper && mapper.value !== undefined && !isFunctionValue(mapper.value))
      throw new InterpreterError(
        `${formatValue(mapper.value, this.heapSnapshot())} is not a function.`,
        line,
        "TypeError",
      );
    if (!mapper || mapper.value === undefined)
      return this.allocate(
        "array",
        items.map((e, i): [string, Value] => [String(i), e.value]),
        call,
      );
    // With a function, it works like map(): a call per entry, into a new box.
    const built = this.allocate("array", [], call);
    const box = this.heap.get((built.value as Reference).id)!;
    const fn = mapper.value as FunctionValue;
    for (const [i, item] of items.entries())
      this.setProperty(
        box,
        String(i),
        yield* this.callFunction(call, fn, [
          item,
          { value: i, source: { kind: "code", line } },
        ]),
        call,
      );
    return built;
  }
  /**
   * JSON.stringify and JSON.parse. Only plain data ever reaches the host's
   * JSON: boxes are copied out of the heap first, and parsed text is copied
   * back into new boxes, one heap-allocate per array or object.
   */
  private *json(
    call: Call,
    name: string,
    computed: (value: Value, args: Operand[], shown: string) => Evaluated,
  ): Run<Evaluated> {
    const line = this.line(call);
    const args = yield* this.evaluateArguments(call.arguments);
    const shown = `JSON.${name}(${args.map((a) => formatValue(a.value, this.heapSnapshot())).join(", ")})`;
    if (name === "stringify") {
      if (args[1] && args[1].value != null)
        return unsupported(call, "JSON.stringify() with a replacer");
      const path = new Set<string>();
      // Shared boxes are written out once per mention: count, and stop early.
      let visited = 0;
      const plain = (v: Value): unknown => {
        if (++visited > MAX_TEXT) throw new ToolLimitError(tooBig, line);
        if (isFunctionValue(v)) return undefined;
        if (!isReference(v)) return v;
        if (path.has(v.id))
          throw new InterpreterError(
            `Converting circular structure to JSON: ${v.id} contains itself.`,
            line,
            "TypeError",
          );
        const object = this.heap.get(v.id)!;
        // A Map or a Set has no properties of its own to write: "{}".
        if (isCollection(object.type)) return {};
        if (isFunctionValue(object.entries.get("toJSON")))
          return unsupported(call, "toJSON methods");
        path.add(v.id);
        const copy =
          object.type === "array"
            ? [...object.entries.values()].map(plain)
            : Object.fromEntries(
                [...object.entries].map(([key, x]) => [key, plain(x)]),
              );
        path.delete(v.id);
        return copy;
      };
      const space = args[2]?.value;
      const text = JSON.stringify(
        plain(args[0]?.value),
        null,
        typeof space === "number" || typeof space === "string"
          ? space
          : undefined,
      ) as string | undefined;
      this.checkValue(text, line);
      return computed(text, args, shown);
    }
    if (name === "parse") {
      if (args[1] && args[1].value !== undefined)
        return unsupported(call, "JSON.parse() with a reviver");
      let data: unknown;
      try {
        data = JSON.parse(this.toText(args[0]?.value));
      } catch (error) {
        // Text that is not JSON: the program's fault, so it can be caught.
        throw new InterpreterError(
          (error as Error).message,
          line,
          errorTypeOf(error),
        );
      }
      const build = (v: unknown): Value => {
        if (v === null || typeof v !== "object") {
          this.checkValue(v as Primitive, line);
          return v as Primitive;
        }
        const entries: [string, Value][] = Array.isArray(v)
          ? v.map((x, i) => [String(i), build(x)])
          : Object.entries(v).map(([key, x]) => [key, build(x)]);
        return this.allocate(
          Array.isArray(v) ? "array" : "object",
          entries,
          call,
        ).value;
      };
      const value = build(data);
      return isReference(value)
        ? { value, source: { kind: "heap", id: value.id } }
        : computed(value, args, shown);
    }
    return unsupported(call, `JSON.${name}() is not available yet`);
  }
  /**
   * `a?.b.c`, `o?.f()`, `f?.()`: one chain, evaluated link by link. Where a
   * `?.` meets null or undefined, the rest of the chain is skipped, however
   * long it is. Parentheses end a chain, as in JavaScript.
   */
  /** One link of a chain: another optional part, or anything else. */
  private *chainLink(node: t.Expression): Run<Evaluated | Stop> {
    return t.isOptionalMemberExpression(node) ||
      t.isOptionalCallExpression(node)
      ? yield* this.optionalChain(node)
      : yield* this.evaluate(node);
  }
  private *optionalChain(
    node: t.OptionalMemberExpression | t.OptionalCallExpression,
  ): Run<Evaluated | Stop> {
    if (t.isOptionalMemberExpression(node)) {
      const object = yield* this.chainLink(node.object);
      if ("stopped" in object) return object;
      if (node.optional && object.value == null)
        return { stopped: object, link: node.object };
      return yield* this.getProperty(node, object);
    }
    const callee = node.callee;
    if (t.isOptionalMemberExpression(callee) || t.isMemberExpression(callee)) {
      const object = yield* this.chainLink(callee.object);
      if ("stopped" in object) return object;
      if (callee.optional && object.value == null)
        return { stopped: object, link: callee.object };
      // `o.f?.()`: what stands before the parentheses is looked at first. A
      // function is called, nothing at all ends the chain, and a name the
      // value inherits (`xs.push`) is the method the visualizer models.
      if (node.optional) {
        const box = isReference(object.value)
          ? this.heap.get(object.value.id)
          : undefined;
        const key = callee.computed
          ? this.toText((yield* this.evaluate(callee.property)).value)
          : (callee.property as t.Identifier).name;
        const own = box && this.lookup(box, key);
        if (isFunctionValue(own))
          return yield* this.callFunction(node, own, undefined, object.value);
        if (own === undefined && this.inherits(object.value, key))
          return yield* this.callMethod(node, callee, object);
        if (own == null)
          return { stopped: { ...object, value: own }, link: callee };
        throw new InterpreterError(
          `${this.text(callee)} is not a function.`,
          this.line(node),
          "TypeError",
        );
      }
      return yield* this.callMethod(node, callee, object);
    }
    const fn = yield* this.chainLink(callee as t.Expression);
    if ("stopped" in fn) return fn;
    if (node.optional && fn.value == null) return { stopped: fn, link: callee };
    if (!isFunctionValue(fn.value))
      throw new InterpreterError(
        `'${this.text(callee)}' is not a function.`,
        this.line(node),
        "TypeError",
      );
    return yield* this.callFunction(node, fn.value);
  }
  /** `...xs` stands for every entry of xs, each still knowing where it lives. */
  private *spread(
    node: t.SpreadElement,
    into: "array" | "object",
  ): Run<{ key: string; value: Value; source: Source }[]> {
    if (into === "array") {
      // Into an array or a call: whatever can be walked, entry by entry; a
      // map spreads into [key, value] pairs the program then holds.
      const walk = yield* this.walkable(node.argument);
      const out: { key: string; value: Value; source: Source }[] = [];
      for (let item = walk.next(), i = 0; item; item = walk.next(), i++) {
        const value = item.pair ? this.pairBox(item.pair, node) : item;
        out.push({ key: String(i), value: value.value, source: value.source });
      }
      return out;
    }
    const from = yield* this.evaluate(node.argument);
    // Text spreads into its characters, as in JavaScript.
    if (typeof from.value === "string")
      return [...from.value].map((character, i) => ({
        key: String(i),
        value: character as Value,
        source: from.source,
      }));
    const object = isReference(from.value)
      ? this.heap.get(from.value.id)
      : undefined;
    // A Map's entries are not properties: `{...m}` copies nothing.
    if (object && into === "object" && isCollection(object.type)) return [];
    if (!object)
      throw new InterpreterError(
        `Only arrays and objects can be spread here; ${this.text(node.argument)} is ${formatValue(from.value, this.heapSnapshot())}.`,
        this.line(node),
        "TypeError",
      );
    return [...object.entries].map(([key, value]) => ({
      key,
      value,
      source: { kind: "heap" as const, id: object.id, key },
    }));
  }
  /** Each argument with the code it came from; `...xs` gives xs[0], xs[1]… */
  private *evaluateArguments(
    nodes: t.CallExpression["arguments"],
  ): Run<Operand[]> {
    const args: Operand[] = [];
    for (const node of nodes) {
      if (t.isSpreadElement(node)) {
        for (const e of yield* this.spread(node, "array"))
          args.push({
            value: e.value,
            source: e.source,
            // A set has no positions: `...s` hands over `s value 4`.
            label:
              e.source.kind === "heap" && e.source.collection
                ? entryLabel(
                    this.text(node.argument),
                    e.source.key!,
                    e.source.collection,
                  )
                : `${this.text(node.argument)}[${e.key}]`,
          });
        continue;
      }
      args.push({
        ...(yield* this.evaluate(node)),
        label: this.text(node),
      });
    }
    return args;
  }
  /**
   * Destructuring, in one place: a pattern is taken apart against a value and
   * every name (or, in an assignment, every place) it reaches gets `bind`.
   */
  private *bindPattern(
    pattern: t.Node,
    given: Evaluated,
    bind: (
      target: t.Identifier | t.MemberExpression,
      value: Evaluated,
    ) => Run<void>,
  ): Run<void> {
    if (t.isIdentifier(pattern) || t.isMemberExpression(pattern))
      return yield* bind(pattern, given);
    if (t.isAssignmentPattern(pattern))
      return yield* this.bindPattern(
        pattern.left,
        given.value === undefined ? yield* this.evaluate(pattern.right) : given,
        bind,
      );
    const line = this.line(pattern);
    if (given.value == null)
      throw new InterpreterError(
        `Cannot destructure ${formatValue(given.value)}: there is nothing inside it to take.`,
        line,
        "TypeError",
      );
    const object = isReference(given.value)
      ? this.heap.get(given.value.id)
      : undefined;
    if (!object) return unsupported(pattern, "destructuring a primitive value");
    const read = (key: string): Evaluated => {
      const value = object.entries.get(key);
      this.emit(
        { type: "property-read", line, objectId: object.id, key, value },
        pattern,
      );
      return { value, source: { kind: "heap", id: object.id, key } };
    };
    const rest = (type: HeapObject["type"], entries: [string, Value][]) =>
      this.allocate(type, entries, pattern);
    if (t.isArrayPattern(pattern)) {
      if (isCollection(object.type))
        return unsupported(
          pattern,
          `destructuring a ${object.className} directly; spread it into an array first, as in [...${given.source.kind === "memory" ? this.nameOf(given.source.id) : "it"}]`,
        );
      if (object.type !== "array")
        return unsupported(pattern, "array destructuring of an object");
      for (const [i, element] of pattern.elements.entries()) {
        if (!element) continue; // a hole: `[a, , c]`
        if (t.isRestElement(element)) {
          yield* this.bindPattern(
            element.argument,
            rest(
              "array",
              [...object.entries.values()]
                .slice(i)
                .map((v, n): [string, Value] => [String(n), v]),
            ),
            bind,
          );
          continue;
        }
        yield* this.bindPattern(element, read(String(i)), bind);
      }
      return;
    }
    if (t.isObjectPattern(pattern)) {
      const taken = new Set<string>();
      for (const property of pattern.properties) {
        if (t.isRestElement(property)) {
          yield* this.bindPattern(
            property.argument,
            rest(
              "object",
              [...object.entries].filter(([key]) => !taken.has(key)),
            ),
            bind,
          );
          continue;
        }
        const key = property.computed
          ? this.toText((yield* this.evaluate(property.key)).value)
          : t.isIdentifier(property.key)
            ? property.key.name
            : String((property.key as t.StringLiteral).value);
        taken.add(key);
        yield* this.bindPattern(property.value, read(key), bind);
      }
      return;
    }
    unsupported(pattern);
  }
  /** Where a destructuring assignment puts each value it took apart. */
  private *assignInto(
    line: number,
    target: t.Identifier | t.MemberExpression,
    value: Evaluated,
  ): Run<void> {
    if (t.isMemberExpression(target)) {
      const { object, key } = yield* this.place(target, "setting");
      this.setProperty(object, key, value, target);
      return;
    }
    const previousValue = this.environment.resolve(target.name, line).value;
    const binding = this.environment.assign(target.name, value.value, line);
    this.emit(
      {
        type: "assign",
        operator: "=",
        line,
        name: binding.name,
        previousValue,
        value: value.value,
        variableId: binding.id,
        source: value.source,
      },
      target,
    );
  }
  /** Where a destructuring declaration puts each value it took apart. */
  private *declareInto(
    kind: "let" | "const" | "var",
    line: number,
    id: t.Identifier | t.MemberExpression,
    value: Evaluated,
  ): Run<void> {
    const name = (id as t.Identifier).name;
    const binding =
      kind === "var"
        ? this.environment.assign(name, value.value, line)
        : this.environment.initialize(name, value.value, kind, line);
    this.emit(
      {
        type: "declare",
        line,
        name,
        value: value.value,
        kind,
        variableId: binding.id,
        source: value.source,
      },
      id,
    );
  }
  /** Does this function mention `this` of its own (not an inner function's)? */
  private usesThis(node: t.Function): boolean {
    const cached = this.thisUsers.get(node);
    if (cached !== undefined) return cached;
    const visit = (n: t.Node): boolean => {
      // `super.m()` is a call on the same box, so it needs `this` too.
      if (t.isThisExpression(n) || t.isSuper(n)) return true;
      // An inner ordinary function has its own this; an arrow borrows ours.
      if (n !== node && t.isFunction(n) && !t.isArrowFunctionExpression(n))
        return false;
      return (t.VISITOR_KEYS[n.type] ?? []).some((key) => {
        const child = (n as unknown as Record<string, unknown>)[key];
        return (Array.isArray(child) ? child : [child]).some(
          (c) =>
            c && typeof c === "object" && "type" in c && visit(c as t.Node),
        );
      });
    };
    const uses = visit(node);
    this.thisUsers.set(node, uses);
    return uses;
  }
  /** What a native operation sees: a box, a function or a class as text. */
  /**
   * A value as JavaScript turns it into text or a number: an object with a
   * toString of its own, in its box or its class, has it called, as a call
   * the learner watches; any other object is converted as usual.
   */
  private *primitiveOf(value: Value, node: t.Node): Run<Primitive> {
    if (!isReference(value)) return this.primitive(value);
    const box = this.heap.get(value.id)!;
    const method =
      box.type === "array" ? undefined : this.lookup(box, "toString");
    if (!isFunctionValue(method)) return this.toText(value);
    const result = yield* this.callFunction(
      node as unknown as Call,
      method,
      [],
      value,
    );
    return this.primitive(result.value);
  }
  private primitive(value: Value): Primitive {
    return typeof value === "object" && value !== null
      ? this.toText(value)
      : value;
  }
  /**
   * A value as text, the way JavaScript joins an array. An array met again
   * inside itself is empty text, as in JavaScript. Boxes that share their
   * contents can describe text far larger than any box, so the length is
   * counted on the way and the walk stops at the value size limit.
   */
  private toText(
    value: Value,
    budget = { left: MAX_TEXT },
    path = new Set<string>(),
  ): string {
    if (!isReference(value)) return asText(value);
    const object = this.heap.get(value.id)!;
    if (isCollection(object.type)) return `[object ${object.className}]`;
    if (object.type !== "array") {
      // Error.prototype.toString: "TypeError: message", or just the name.
      if (this.chainOf(object.classId).some((i) => i.builtin === "error")) {
        const name = asText(this.lookup(object, "name") ?? "Error");
        const message = asText(object.entries.get("message") ?? "");
        return message ? `${name}: ${message}` : name;
      }
      return "[object Object]";
    }
    if (path.has(object.id)) return "";
    path.add(object.id);
    const parts: string[] = [];
    for (const v of object.entries.values()) {
      const part =
        v == null
          ? ""
          : isReference(v)
            ? this.toText(v, budget, path)
            : asText(v);
      if (!isReference(v)) budget.left -= part.length + 1;
      if (budget.left < 0) throw new ToolLimitError(tooBig);
      parts.push(part);
    }
    path.delete(object.id);
    return parts.join(",");
  }
  /** Every scope that can still be reached from a value. */
  private reachableFrom(
    value: Value,
    seen = new Set<Environment>(),
    objects = new Set<string>(),
  ) {
    if (isReference(value)) {
      if (objects.has(value.id)) return seen;
      objects.add(value.id);
      const box = this.heap.get(value.id);
      for (const inner of box?.entries.values() ?? [])
        this.reachableFrom(inner, seen, objects);
      // A map holds its keys as strongly as its values.
      for (const key of box?.keys?.values() ?? [])
        this.reachableFrom(key, seen, objects);
      return seen;
    }
    if (!isFunctionValue(value)) return seen;
    let scope = this.functionTable.get(value.id)?.environment;
    for (; scope && !seen.has(scope); scope = scope.parent) {
      seen.add(scope);
      for (const binding of scope.bindings.values())
        this.reachableFrom(binding.value, seen, objects);
    }
    return seen;
  }
  /** The name a variable was declared with, from its id. */
  private nameOf(variableId: string) {
    return this.liveBindings().find((b) => b.id === variableId)?.name ?? "it";
  }
  private liveBindings() {
    return this.environments.flatMap((e) => [...e.bindings.values()]);
  }
  /** The variables that hold a function born in this scope or inside it. */
  private keepers(scope: Environment): string[] {
    const bornWithin = (value: Value) => {
      if (!isFunctionValue(value)) return false;
      let e = this.functionTable.get(value.id)?.environment;
      for (; e; e = e.parent) if (e === scope) return true;
      return false;
    };
    // A scope's own variables do not count: it cannot keep itself alive.
    const own = new Set(scope.bindings.values());
    return [...this.liveBindings(), ...this.retainedBindings()]
      .filter((b) => !own.has(b) && bornWithin(b.value))
      .map((b) => b.name);
  }
  private retainedBindings() {
    return this.retained.flatMap((e) => [...e.bindings.values()]);
  }
  /** Between global statements or completed interactions nothing is in flight,
      so a kept scope that no root can reach any more is really gone. */
  private sweep() {
    const reachable = new Set<Environment>();
    const objects = new Set<string>();
    for (const binding of this.liveBindings())
      this.reachableFrom(binding.value, reachable, objects);
    for (const value of this.holding)
      this.reachableFrom(value, reachable, objects);
    // The page keeps its handlers, and each component what React holds for it.
    for (const listener of this.listeners.values()) {
      this.reachableFrom(listener.click, reachable, objects);
      this.reachableFrom(listener.change, reachable, objects);
      this.reachableFrom(listener.submit, reachable, objects);
    }
    for (const instance of this.instances) {
      for (const hook of instance.hooks) {
        this.reachableFrom(hook.value, reachable, objects);
        for (const value of hook.pending)
          this.reachableFrom(value, reachable, objects);
      }
      for (const hook of instance.hooks) {
        this.reachableFrom(hook.fn, reachable, objects);
        this.reachableFrom(hook.cleanup, reachable, objects);
        for (const dep of hook.deps ?? [])
          this.reachableFrom(dep, reachable, objects);
      }
      for (const prop of instance.node.props)
        this.reachableFrom(prop.value, reachable, objects);
    }
    // Work that is waiting keeps what it needs: the function in a timer, the
    // value a promise carries, the boxes a reaction will settle.
    for (const timer of this.timers) {
      this.reachableFrom(timer.fn, reachable, objects);
      for (const arg of timer.args)
        this.reachableFrom(arg.value, reachable, objects);
    }
    for (const task of this.microtasks)
      this.reachableFrom(task.fn, reachable, objects);
    for (const [id, record] of this.promises) {
      if (
        record.state === "pending" ||
        record.reactions.length ||
        this.microtasks.length
      )
        this.reachableFrom({ kind: "ref", id }, reachable, objects);
      this.reachableFrom(record.value, reachable, objects);
      for (const reaction of record.reactions) {
        this.reachableFrom(reaction.onFulfilled, reachable, objects);
        this.reachableFrom(reaction.onRejected, reachable, objects);
        this.reachableFrom(reaction.onFinally, reachable, objects);
        this.reachableFrom(reaction.result, reachable, objects);
      }
    }
    this.retained = this.retained.filter((e) => reachable.has(e));
    // An object no arrow leads to is garbage, and leaves the heap.
    for (const id of [...this.heap.keys()])
      if (!objects.has(id)) {
        this.heap.delete(id);
        this.touched(id);
      }
    // A node lives on the page without needing a heap box. Keep its boxed
    // identity only while the program can still reach it, through a ref,
    // an event, or a captured value.
    for (const [nodeId, box] of this.domBoxes)
      if (!this.heap.has(box.id)) {
        this.domBoxes.delete(nodeId);
        this.domOfBox.delete(box.id);
        this.reactCopy = undefined;
      }
  }
  private leave(scope: Environment) {
    this.environments = this.environments.filter((e) => e !== scope);
    if (scope.captured) this.retained.push(scope);
  }
  private hasBinding(name: string) {
    let e: Environment | undefined = this.environment;
    while (e) {
      if (e.bindings.has(name)) return true;
      e = e.parent;
    }
    return false;
  }
  private checkValue(value: Value, line: number) {
    if (typeof value === "string" && value.length > MAX_TEXT)
      throw new ToolLimitError(tooBig, line);
  }
  private *evaluate(node: t.Node, suppress = false): Run<Evaluated> {
    const result = yield* this.evaluateNode(node, suppress);
    this.checkValue(result.value, this.line(node));
    return result;
  }
  private *evaluateNode(node: t.Node, suppress = false): Run<Evaluated> {
    this.tick(node);
    const line = this.line(node);
    if (
      t.isNumericLiteral(node) ||
      t.isStringLiteral(node) ||
      t.isBooleanLiteral(node)
    )
      return { value: node.value, source: { kind: "code", line } };
    if (t.isNullLiteral(node))
      return { value: null, source: { kind: "code", line } };
    if (t.isTemplateLiteral(node)) {
      const segments = node.quasis.map((q) => q.value.cooked ?? q.value.raw);
      const operands: Operand[] = [];
      let value = segments[0];
      for (let i = 0; i < node.expressions.length; i++) {
        const expression = node.expressions[i];
        const result = yield* this.evaluate(expression);
        operands.push({ ...result, label: this.text(expression) });
        value +=
          asText(yield* this.primitiveOf(result.value, expression)) +
          segments[i + 1];
        this.checkValue(value, line);
      }
      this.emit(
        {
          type: "interpolate",
          line,
          expression: this.text(node),
          segments,
          operands,
          value,
        },
        node,
      );
      return { value, source: { kind: "evaluation" } };
    }
    if (t.isArrayExpression(node)) {
      const values: Value[] = [];
      for (const element of node.elements) {
        if (t.isSpreadElement(element))
          for (const e of yield* this.spread(element, "array"))
            values.push(e.value);
        else values.push((yield* this.evaluate(element!)).value);
      }
      return this.allocate(
        "array",
        values.map((value, i): [string, Value] => [String(i), value]),
        node,
      );
    }
    if (t.isObjectExpression(node)) {
      // Later keys replace earlier ones, which is what makes
      // `{ ...defaults, size: 2 }` an override.
      const entries = new Map<string, Value>();
      for (const property of node.properties) {
        if (t.isSpreadElement(property)) {
          for (const e of yield* this.spread(property, "object"))
            entries.set(e.key, e.value);
          continue;
        }
        const name = property.computed
          ? this.toText((yield* this.evaluate(property.key)).value)
          : t.isIdentifier(property.key)
            ? property.key.name
            : String(
                (property.key as t.StringLiteral | t.NumericLiteral).value,
              );
        if (t.isObjectMethod(property)) {
          entries.set(name, this.makeFunction(property, name));
          continue;
        }
        this.nameHint = t.isFunction(property.value) ? name : undefined;
        entries.set(name, (yield* this.evaluate(property.value)).value);
      }
      return this.allocate("object", [...entries], node);
    }
    if (t.isThisExpression(node)) {
      // `this` is looked up like a name: an arrow function has none of its
      // own, so it finds the one of the function it was created in.
      let scope: Environment | undefined = this.environment;
      for (; scope; scope = scope.parent) {
        const binding = scope.bindings.get("this");
        if (binding)
          return {
            value: binding.value,
            source: { kind: "memory", id: binding.id },
          };
      }
      return { value: undefined, source: { kind: "code", line } };
    }
    if (t.isJSXElement(node) || t.isJSXFragment(node))
      return yield* this.jsx(node);
    if (this.options.mode === "react" && t.isCallExpression(node)) {
      const callee = node.callee;
      const direct =
        t.isIdentifier(callee, { name: "render" }) &&
        !this.hasBinding("render");
      // createRoot(document.getElementById("root")).render(<App />)
      const viaRoot =
        t.isMemberExpression(callee) &&
        t.isIdentifier(callee.property, { name: "render" }) &&
        t.isCallExpression(callee.object) &&
        t.isIdentifier(callee.object.callee, { name: "createRoot" });
      if (direct || viaRoot) return yield* this.reactRender(node);
      // useState(…), or React.useState(…) where the program imported React.
      const hook = t.isIdentifier(callee)
        ? this.hasBinding(callee.name)
          ? undefined
          : callee.name
        : t.isMemberExpression(callee) &&
            !callee.computed &&
            t.isIdentifier(callee.object, { name: "React" }) &&
            !this.hasBinding("React") &&
            t.isIdentifier(callee.property)
          ? callee.property.name
          : undefined;
      if (hook === "useState") return yield* this.useState(node);
      if (hook === "useEffect") return yield* this.useEffect(node);
      if (hook === "useRef") return yield* this.useRef(node);
      if (hook === "useReducer") return yield* this.useReducer(node);
      if (hook === "memo") return yield* this.memo(node);
      if (hook === "useMemo") return yield* this.useMemo(node, "memo");
      if (hook === "useCallback") return yield* this.useMemo(node, "callback");
    }
    if (t.isAwaitExpression(node)) {
      const awaited = yield* this.evaluate(node.argument);
      // Whoever is driving this async function takes it from here.
      const resumed = yield {
        awaited: awaited.value,
        name: this.running.length
          ? (
              this.functionTable.get(this.running.at(-1)!)
                ?.node as t.Function & {
                id?: t.Identifier;
              }
            )?.id?.name || "anonymous"
          : "anonymous",
        node,
      };
      return resumed;
    }
    // a, b, c: each in turn, and the value is the last one's.
    if (t.isSequenceExpression(node)) {
      let last: Evaluated = {
        value: undefined,
        source: { kind: "evaluation" },
      };
      for (const expression of node.expressions)
        last = yield* this.evaluate(expression);
      return last;
    }
    if (t.isNewExpression(node)) {
      if (this.isArrayConstructor(node)) return yield* this.arrayOf(node);
      const target = yield* this.evaluate(node.callee as t.Expression);
      if (!isClassValue(target.value))
        throw new InterpreterError(
          `${this.text(node.callee as t.Node)} is not a class, so new cannot make one.`,
          line,
          "TypeError",
        );
      const builtin = this.classTable.get(target.value.id)?.builtin;
      if (builtin === "map" || builtin === "set")
        return yield* this.makeCollection(node, target.value);
      return yield* this.construct(
        node,
        target.value,
        yield* this.evaluateArguments(node.arguments),
      );
    }
    // console.log handed on as a value, as in forEach(console.log).
    if (t.isMemberExpression(node) && this.consoleMethod(node))
      return {
        value: this.consoleFunction(this.consoleMethod(node)!),
        source: { kind: "code", line },
      };
    if (t.isMemberExpression(node)) return yield* this.getProperty(node);
    if (
      t.isOptionalMemberExpression(node) ||
      t.isOptionalCallExpression(node)
    ) {
      const result = yield* this.optionalChain(node);
      if (!("stopped" in result)) return result;
      // Say where the chain stopped and what it met: `null?.address.city`.
      const resolved = `${formatValue(result.stopped.value)}${this.code.slice(result.link.end ?? 0, node.end ?? 0)}`;
      const operands = [{ ...result.stopped, label: this.text(result.link) }];
      this.lastEvaluation = { expression: this.text(node), resolved, operands };
      if (!suppress)
        this.emit(
          {
            type: "evaluate",
            line,
            expression: this.text(node),
            resolved,
            value: undefined,
            operands,
          },
          node,
        );
      return { value: undefined, source: { kind: "evaluation" } };
    }
    if (t.isFunctionExpression(node) || t.isArrowFunctionExpression(node)) {
      const own = t.isFunctionExpression(node) ? node.id?.name : undefined;
      // `const double = (n) => …` names the function after its variable.
      const hint = this.nameHint;
      this.nameHint = undefined;
      return {
        value: this.makeFunction(node, own ?? hint ?? ""),
        source: { kind: "code", line },
      };
    }
    if (t.isIdentifier(node)) return this.read(node);
    if (
      t.isTSAsExpression(node) ||
      t.isTSTypeAssertion(node) ||
      t.isTSNonNullExpression(node)
    )
      return yield* this.evaluate(node.expression, suppress);
    if (t.isBinaryExpression(node, { operator: "instanceof" })) {
      const left = yield* this.evaluate(node.left);
      const right = yield* this.evaluate(node.right);
      if (!isClassValue(right.value))
        throw new InterpreterError(
          `Right-hand side of 'instanceof' is not a class.`,
          line,
          "TypeError",
        );
      const box = isReference(left.value)
        ? this.heap.get(left.value.id)
        : undefined;
      const value = this.chainOf(box?.classId).some(
        (info) => info.id === (right.value as ClassValue).id,
      );
      const resolved = `${formatValue(left.value, this.heapSnapshot())} instanceof ${right.value.name}`;
      const operands: Operand[] = [
        { ...left, label: this.text(node.left) },
        { ...right, label: this.text(node.right) },
      ];
      this.lastEvaluation = { expression: this.text(node), resolved, operands };
      if (!suppress)
        this.emit(
          {
            type: "evaluate",
            line,
            expression: this.text(node),
            resolved,
            value,
            operands,
          },
          node,
        );
      return { value, source: { kind: "evaluation" } };
    }
    if (t.isBinaryExpression(node, { operator: "in" })) {
      const left = yield* this.evaluate(node.left);
      const right = yield* this.evaluate(node.right);
      const key = this.toText(left.value);
      const object = isReference(right.value)
        ? this.heap.get(right.value.id)
        : undefined;
      if (isFunctionValue(right.value))
        return unsupported(node, "in on a function");
      if (!object)
        throw new InterpreterError(
          `Cannot use 'in' operator to search for '${key}' in ${right.value === undefined || right.value === null ? String(right.value) : this.toText(right.value)}.`,
          line,
          "TypeError",
        );
      // `in` also sees what every array or object inherits, like toString.
      // Only the name is looked up; nothing of the host runs.
      // A Map's entries are not properties: `"a" in m` is false.
      const value =
        (!isCollection(object.type) && object.entries.has(key)) ||
        !!this.methodOf(object, key) ||
        key in this.prototypeNames(object);
      const resolved = `${formatValue(left.value)} in ${formatValue(right.value, this.heapSnapshot())}`;
      const operands: Operand[] = [
        { ...left, label: this.text(node.left) },
        { ...right, label: this.text(node.right) },
      ];
      this.lastEvaluation = { expression: this.text(node), resolved, operands };
      if (!suppress)
        this.emit(
          {
            type: "evaluate",
            line,
            expression: this.text(node),
            resolved,
            value,
            operands,
          },
          node,
        );
      return { value, source: { kind: "evaluation" } };
    }
    if (t.isBinaryExpression(node) || t.isLogicalExpression(node)) {
      const left = yield* this.evaluate(node.left);
      let right: Evaluated | undefined;
      let value: Value;
      if (
        t.isLogicalExpression(node) &&
        ((node.operator === "&&" && !left.value) ||
          (node.operator === "||" && !!left.value) ||
          (node.operator === "??" && left.value != null))
      )
        value = left.value;
      else {
        right = yield* this.evaluate(node.right);
        const identity = ["===", "!==", "==", "!="].includes(node.operator);
        value = t.isLogicalExpression(node)
          ? right.value
          : binaryOperation(
              node.operator,
              isReference(left.value) && !identity
                ? yield* this.primitiveOf(left.value, node.left)
                : left.value,
              isReference(right.value) && !identity
                ? yield* this.primitiveOf(right.value, node.right)
                : right.value,
            );
      }
      const operands: Operand[] = [
        { ...left, label: this.text(node.left) },
        ...(right ? [{ ...right, label: this.text(node.right) }] : []),
      ];
      const resolved = `${formatValue(left.value)} ${node.operator} ${right ? formatValue(right.value) : "(skipped)"}`;
      if (!suppress)
        this.emit(
          {
            type: "evaluate",
            line,
            expression: this.text(node),
            resolved,
            value,
            operands,
          },
          node,
        );
      this.lastEvaluation = { expression: this.text(node), resolved, operands };
      return { value, source: { kind: "evaluation" } };
    }
    if (t.isConditionalExpression(node))
      // The chosen side keeps its own origin, so the value is seen travelling
      // from where it really came from; the other side never runs.
      return yield* this.evaluate(
        (yield* this.condition(node.test, { ternary: true }))
          ? node.consequent
          : node.alternate,
      );
    if (t.isUnaryExpression(node, { operator: "delete" })) {
      const member = node.argument as t.MemberExpression;
      const { object, key } = yield* this.place(member, "deleting");
      if (object.type === "array")
        return unsupported(
          node,
          "delete on an array leaves a hole in it; splice() removes the entry",
        );
      if (object.entries.has(key)) this.removeEntry(object, key, node);
      return { value: true, source: { kind: "evaluation" } };
    }
    if (t.isUnaryExpression(node)) {
      const argument =
        node.operator === "typeof" &&
        t.isIdentifier(node.argument) &&
        !this.hasBinding(node.argument.name) &&
        !["undefined", "NaN", "Infinity"].includes(node.argument.name)
          ? { value: undefined, source: { kind: "code" as const, line } }
          : yield* this.evaluate(node.argument);
      const value =
        node.operator === "!"
          ? !argument.value
          : node.operator === "-"
            ? -Number(argument.value)
            : node.operator === "+"
              ? Number(argument.value)
              : node.operator === "typeof"
                ? isFunctionValue(argument.value) ||
                  isClassValue(argument.value)
                  ? "function"
                  : typeof argument.value
                : undefined;
      const detail = {
        expression: this.text(node),
        resolved: `${node.operator} ${formatValue(argument.value)}`,
        operands: [{ ...argument, label: this.text(node.argument) }],
      };
      this.lastEvaluation = detail;
      if (!suppress)
        this.emit({ type: "evaluate", line, ...detail, value }, node);
      return { value, source: { kind: "evaluation" } };
    }
    if (t.isUpdateExpression(node) && t.isMemberExpression(node.argument)) {
      const old = yield* this.getProperty(node.argument);
      const { object, key } = yield* this.place(node.argument, "setting");
      const value = Number(old.value) + (node.operator === "++" ? 1 : -1);
      this.setProperty(object, key, { value, source: old.source }, node);
      return {
        value: node.prefix ? value : Number(old.value),
        source: { kind: "heap", id: object.id, key },
      };
    }
    if (t.isUpdateExpression(node)) {
      if (!t.isIdentifier(node.argument)) unsupported(node);
      const old = this.read(node.argument);
      const previousValue = old.value;
      const value = Number(previousValue) + (node.operator === "++" ? 1 : -1);
      const binding = this.environment.assign(node.argument.name, value, line);
      this.emit(
        {
          type: "assign",
          operator: node.operator,
          line,
          name: binding.name,
          previousValue,
          value,
          variableId: binding.id,
          source: old.source,
        },
        node,
      );
      return {
        value: node.prefix ? value : Number(previousValue),
        source: { kind: "memory", id: binding.id },
      };
    }
    if (
      t.isAssignmentExpression(node) &&
      (t.isArrayPattern(node.left) || t.isObjectPattern(node.left))
    ) {
      // The right side is complete before anything is written, which is why
      // `[a, b] = [b, a]` swaps without a temporary variable of your own.
      const result = yield* this.evaluate(node.right);
      yield* this.bindPattern(
        node.left,
        result,
        this.assignInto.bind(this, line),
      );
      return result;
    }
    if (t.isAssignmentExpression(node) && t.isMemberExpression(node.left)) {
      // The place is settled first, then the value: JavaScript's own order.
      const old =
        node.operator === "=" ? undefined : yield* this.getProperty(node.left);
      const { object, key } = yield* this.place(node.left, "setting");
      // `o.v ||= x` only stores when the value it has asks for it, and only
      // then does it work out the right side at all.
      if (old && !this.needsRight(node.operator, old.value))
        return {
          value: old.value,
          source: { kind: "heap", id: object.id, key },
        };
      let result = yield* this.evaluate(node.right);
      if (old && logical(node.operator)) {
        this.setProperty(object, key, result, node);
        return {
          value: result.value,
          source: { kind: "heap", id: object.id, key },
        };
      }
      if (old) {
        const value = binaryOperation(
          operatorOf(node.operator),
          old.value,
          result.value,
        );
        this.emit(
          {
            type: "evaluate",
            line,
            expression: this.text(node),
            resolved: `${formatValue(old.value)} ${operatorOf(node.operator)} ${formatValue(result.value)}`,
            value,
            operands: [
              { ...old, label: this.text(node.left) },
              { ...result, label: this.text(node.right) },
            ],
          },
          node,
        );
        result = { value, source: { kind: "evaluation" } };
      }
      this.setProperty(object, key, result, node);
      return {
        value: result.value,
        source: { kind: "heap", id: object.id, key },
      };
    }
    if (t.isAssignmentExpression(node)) {
      if (!t.isIdentifier(node.left)) unsupported(node);
      const old = node.operator === "=" ? undefined : this.read(node.left);
      if (old && !this.needsRight(node.operator, old.value))
        return {
          value: old.value,
          source: {
            kind: "memory",
            id: this.environment.resolve(node.left.name, line).id,
          },
        };
      this.nameHint = t.isFunction(node.right) ? node.left.name : undefined;
      const result = yield* this.evaluate(node.right);
      const value =
        node.operator === "=" || logical(node.operator)
          ? result.value
          : binaryOperation(
              operatorOf(node.operator),
              old?.value,
              result.value,
            );
      if (old && !logical(node.operator)) {
        this.emit(
          {
            type: "evaluate",
            line,
            expression: this.text(node),
            resolved: `${formatValue(old.value)} ${operatorOf(node.operator)} ${formatValue(result.value)}`,
            value,
            operands: [
              { ...old, label: this.text(node.left) },
              { ...result, label: this.text(node.right) },
            ],
          },
          node,
        );
      }
      const previousValue = this.environment.resolve(
        node.left.name,
        line,
      ).value;
      const binding = this.environment.assign(node.left.name, value, line);
      this.emit(
        {
          type: "assign",
          operator: node.operator,
          line,
          name: binding.name,
          previousValue,
          value,
          variableId: binding.id,
          source: old ? { kind: "evaluation" } : result.source,
        },
        node,
      );
      return { value, source: { kind: "memory", id: binding.id } };
    }
    if (t.isCallExpression(node) && t.isSuper(node.callee)) {
      const frame = this.constructing.at(-1);
      const parent = this.classTable.get(frame?.info.parentId ?? "");
      if (!frame || !parent)
        throw new InterpreterError(
          "super() only works in the constructor of a class that extends another.",
          line,
        );
      yield* this.runConstructor(
        parent,
        frame.instance,
        yield* this.evaluateArguments(node.arguments),
        node,
      );
      // The fields of this class are stored once the parent is done with the box.
      yield* this.runFields(frame.info, frame.instance);
      return { value: undefined, source: { kind: "code", line } };
    }
    if (
      t.isCallExpression(node) &&
      t.isMemberExpression(node.callee) &&
      t.isSuper(node.callee.object)
    ) {
      // `super.m()`: the method of the class above the one this method is in,
      // called on the same box.
      const home = this.functionTable.get(
        this.running.at(-1) ?? "",
      )?.homeClassId;
      const parent = this.classTable.get(
        this.classTable.get(home ?? "")?.parentId ?? "",
      );
      const key = (node.callee.property as t.Identifier).name;
      const method =
        parent &&
        this.chainOf(parent.id)
          .map((i) => i.methods.get(key))
          .find(Boolean);
      const receiver = this.currentThis();
      if (!method)
        throw new InterpreterError(
          `super.${key}() is not there: no class above this one has it.`,
          line,
          "TypeError",
        );
      return yield* this.callFunction(node, method, undefined, receiver);
    }
    if (t.isCallExpression(node) && t.isOptionalMemberExpression(node.callee)) {
      // `(a?.f)()`: parentheses end the chain, but the call is still made on
      // a, as JavaScript does. A chain that stopped leaves nothing to call.
      const callee = node.callee;
      const object = yield* this.chainLink(callee.object);
      if ("stopped" in object || (callee.optional && object.value == null))
        throw new InterpreterError(
          `${this.text(callee)} is not a function.`,
          line,
          "TypeError",
        );
      return yield* this.callMethod(node, callee, object);
    }
    if (
      t.isCallExpression(node) &&
      t.isMemberExpression(node.callee) &&
      t.isIdentifier(node.callee.property, { name: "fill" }) &&
      (t.isNewExpression(node.callee.object) ||
        t.isCallExpression(node.callee.object)) &&
      this.isArrayConstructor(node.callee.object) &&
      node.callee.object.arguments.length === 1
    )
      return yield* this.filledArray(node, node.callee.object);
    if (
      t.isCallExpression(node) &&
      t.isMemberExpression(node.callee) &&
      !this.consoleMethod(node.callee)
    )
      return yield* this.callMethod(node, node.callee);
    if (t.isCallExpression(node)) {
      if (t.isMemberExpression(node.callee)) {
        const args = yield* this.evaluateArguments(node.arguments);
        this.log(args, node, consoleLevels[this.consoleMethod(node.callee)!]);
        return { value: undefined, source: { kind: "code", line } };
      }
      if (t.isIdentifier(node.callee) && !this.hasBinding(node.callee.name)) {
        if (
          [
            "setTimeout",
            "clearTimeout",
            "setInterval",
            "clearInterval",
          ].includes(node.callee.name)
        )
          return yield* this.timerCall(node, node.callee.name);
        if (this.isArrayConstructor(node)) return yield* this.arrayOf(node);
        if (
          ["prompt", "confirm", "alert"].includes(node.callee.name) ||
          models(conversions, node.callee.name)
        )
          return yield* this.callBuiltin(node, node.callee.name);
      }
      // A declared function is called by name, as before; anything else is an
      // expression whose value has to turn out to be a function.
      const callee = node.callee;
      const declared =
        t.isIdentifier(callee) &&
        this.environment.resolve(callee.name, line).kind === "function";
      const target = declared
        ? this.environment.resolve((callee as t.Identifier).name, line).value
        : (yield* this.evaluate(callee)).value;
      if (!isFunctionValue(target))
        throw new InterpreterError(
          `'${this.text(callee)}' is not a function.`,
          line,
          "TypeError",
        );
      return yield* this.callFunction(node, target);
    }
    return unsupported(node);
  }
  private lastEvaluation?: {
    expression: string;
    resolved: string;
    operands: Operand[];
  };
  private *callBuiltin(call: t.CallExpression, name: string): Run<Evaluated> {
    const line = this.line(call);
    const args = yield* this.evaluateArguments(call.arguments);
    const convert = models(conversions, name);
    if (convert) {
      const given: Primitive[] = [];
      for (const [i, a] of args.entries())
        given.push(
          name === "Boolean"
            ? !!a.value
            : yield* this.primitiveOf(a.value, call.arguments[i]),
        );
      const value = convert(given);
      this.emit(
        {
          type: "evaluate",
          line,
          expression: this.text(call),
          resolved: `${name}(${args.map((a) => formatValue(a.value, this.heapSnapshot())).join(", ")})`,
          value,
          operands: args,
        },
        call,
      );
      return { value, source: { kind: "evaluation" } };
    }
    const kind: InputKind =
      name === "confirm" || name === "alert" ? name : "prompt";
    const request: InputRequest = {
      id: `input-${this.inputs.length}`,
      index: this.inputs.length,
      message: args[0]?.value === undefined ? "" : String(args[0].value),
      defaultValue:
        kind === "prompt" && args[1]?.value !== undefined
          ? String(args[1].value)
          : "",
      line,
      ...(kind === "prompt" ? {} : { kind }),
    };
    this.inputsCopy = undefined;
    this.inputs.push({ ...request });
    this.emit(
      {
        type: "input-request",
        line,
        requestId: request.id,
        message: request.message,
        defaultValue: request.defaultValue,
        ...(request.kind ? { kind: request.kind } : {}),
      },
      call,
    );
    if (request.index >= (this.options.inputs?.length ?? 0)) {
      this.pendingInput = request;
      throw new InputSignal();
    }
    const answer = this.options.inputs![request.index];
    this.checkValue(answer, line);
    this.inputsCopy = undefined;
    this.inputs[request.index].value = answer;
    // What the program receives: the text, OK as true, or nothing at all.
    const value =
      kind === "confirm"
        ? answer !== null
        : kind === "alert"
          ? undefined
          : answer;
    this.emit({
      type: "input-response",
      line,
      requestId: request.id,
      value,
      ...(request.kind ? { kind: request.kind } : {}),
    });
    return { value, source: { kind: "input", id: request.id } };
  }
  private *callFunction(
    call: Call,
    target: FunctionValue,
    // A method calling back passes the arguments itself: entry, index, array.
    given?: Evaluated[],
    // What stands before the dot in `object.method()`.
    receiver?: Value,
  ): Run<Evaluated> {
    const line = this.line(call);
    // `resolve` and `reject` come from the interpreter, not from the program:
    // they have no body to step through, so they answer in one step.
    const native = this.isNative(target.id);
    if (native) {
      const args =
        given ?? (yield* this.evaluateArguments(call.arguments ?? []));
      this.emit(
        {
          type: "function-call",
          line,
          name: target.name,
          args: args.map((a) => a.value),
          sources: args.map((a) => a.source),
          frameId: `native-${this.serial++}`,
        },
        call.start === undefined ? undefined : call,
      );
      return native(
        args.map((a, i) => ({ ...a, label: `arg ${i + 1}` })),
        call,
        receiver,
      );
    }
    // Past the native branch, a function value always has a body and a scope.
    const fn = this.functionTable.get(target.id) as {
      node: t.Function;
      environment: Environment;
    };
    if (fn.node.async) {
      // An async function runs until its first `await` and hands back a
      // promise; the rest of it is carried on by the event loop.
      const args = given ?? (yield* this.evaluateArguments(call.arguments));
      const promise = this.makePromise(call);
      const coroutine = {
        run: this.invoke(call, target, args, receiver),
        name: target.name || "anonymous",
        frames: [] as RuntimeState["stack"],
        environment: this.environment,
        base: this.stack.length,
      };
      this.carryOn(coroutine, promise, undefined, undefined, call);
      return { value: promise, source: { kind: "heap", id: promise.id } };
    }
    return yield* this.invoke(call, target, given, receiver);
  }
  /** The body of a call: its frame, its scope, its parameters, its statements. */
  private *invoke(
    call: Call,
    target: FunctionValue,
    given?: Evaluated[],
    receiver?: Value,
  ): Run<Evaluated> {
    const line = this.line(call);
    const fn = this.functionTable.get(target.id) as {
      node: t.Function;
      environment: Environment;
    };
    const name = target.name || "anonymous";
    if (this.stack.length >= 40)
      throw new ToolLimitError(
        "Call stack limit reached (40 frames). Check the function’s stopping condition.",
        line,
      );
    const args = given ?? (yield* this.evaluateArguments(call.arguments));
    const frameId = `call-${this.serial++}`;
    this.stack.push({
      id: frameId,
      name,
      label: `${name}(${args.map((a) => formatValue(a.value)).join(", ")})`,
      callerLine: line,
    });
    this.emit(
      {
        type: "function-call",
        line,
        name,
        args: args.map((a) => a.value),
        sources: args.map((a) => a.source),
        frameId,
      },
      call,
    );
    const previous = this.environment;
    this.running.push(target.id);
    const scope = new Environment(
      frameId,
      `${name}()`,
      "function",
      fn.environment,
    );
    this.environment = scope;
    this.environments.push(scope);
    // An ordinary function that mentions `this` gets one of its own, decided
    // by how it was called. An arrow never does: it looks outward for it.
    if (!t.isArrowFunctionExpression(fn.node) && this.usesThis(fn.node))
      scope.initialize("this", receiver, "parameter", line);
    const params: {
      name: string;
      value: Value;
      source: Evaluated["source"];
      variableId: string;
    }[] = [];
    for (const [i, p] of fn.node.params.entries()) {
      // Defaults fill in only for undefined, and are evaluated inside the new
      // scope, where earlier parameters are already visible.
      const arg: Evaluated = t.isRestElement(p)
        ? this.allocate(
            "array",
            args.slice(i).map((a, n): [string, Value] => [String(n), a.value]),
            p,
          )
        : (args[i] ?? {
            value: undefined,
            source: { kind: "code" as const, line },
          });
      yield* this.bindPattern(
        t.isRestElement(p) ? p.argument : p,
        arg,
        function* (id, value) {
          const name = (id as t.Identifier).name;
          const binding = scope.initialize(
            name,
            value.value,
            "parameter",
            line,
          );
          params.push({
            name,
            value: value.value,
            source: value.source,
            variableId: binding.id,
          });
        },
      );
    }
    this.emit({
      type: "function-enter",
      line: this.line(fn.node),
      name,
      params,
      frameId,
    });
    const body = fn.node.body;
    let result: Evaluated = {
      value: undefined,
      source: { kind: "code", line: body.loc?.end.line ?? line },
    };
    try {
      if (t.isBlockStatement(body)) {
        this.hoistVars(body.body);
        this.prepare(body.body);
        for (const statement of body.body) yield* this.statement(statement);
      } else {
        // An arrow with an expression body returns that expression.
        result = yield* this.evaluate(body);
      }
      this.emit({
        type: "return",
        line: t.isBlockStatement(body)
          ? (body.loc?.end.line ?? line)
          : this.line(body),
        functionName: name,
        value: result.value,
        source: result.source,
        callerLine: line,
      });
    } catch (signal) {
      if (signal instanceof ReturnSignal) result = signal.result;
      else throw signal;
    } finally {
      this.leave(scope);
      this.environment = previous;
      this.running.pop();
      this.stack.pop();
    }
    this.emit(
      {
        type: "function-exit",
        line,
        name,
        frameId,
        callerLine: line,
        value: result.value,
      },
      // A callback returns to the method that called it, not to the code:
      // `xs.map(f)` is not what one call of f returned.
      given ? undefined : call,
    );
    return { value: result.value, source: { kind: "return", line } };
  }
  private *condition(
    node: t.Expression,
    loop?: { loopId: string; loopKind: LoopKind } | { ternary: true },
  ): Run<boolean> {
    this.lastEvaluation = undefined;
    const evaluated = yield* this.evaluate(node, true);
    const last = this.lastEvaluation as
      { expression: string; resolved: string; operands: Operand[] } | undefined;
    const detail = last?.expression === this.text(node) ? last : undefined;
    this.emit(
      {
        type: "condition",
        line: this.line(node),
        expression: this.text(node),
        resolved: detail?.resolved ?? formatValue(evaluated.value),
        operands: detail?.operands ?? [
          { ...evaluated, label: this.text(node) },
        ],
        result: !!evaluated.value,
        ...loop,
      },
      node,
    );
    return !!evaluated.value;
  }
  private *block(node: t.BlockStatement): Run<void> {
    const previous = this.environment;
    const block = new Environment(
      `block-${this.serial++}`,
      `Block · line ${this.line(node)}`,
      "block",
      previous,
    );
    this.environment = block;
    this.environments.push(block);
    // A return leaves the block for good; an error or a pending prompt does
    // not, and nothing may be recorded after the step that stopped the run.
    let stopped = false;
    try {
      this.prepare(node.body);
      for (const statement of node.body) yield* this.statement(statement);
    } catch (signal) {
      stopped = !(
        signal instanceof ReturnSignal ||
        // A throw that something will catch leaves the block for good; one
        // that nothing catches ends the run, and nothing follows it.
        (signal instanceof ThrowSignal && this.catching > 0) ||
        signal instanceof BreakSignal ||
        signal instanceof ContinueSignal
      );
      throw signal;
    } finally {
      this.leave(block);
      this.environment = previous;
      if (block.bindings.size && !stopped)
        this.emit({
          type: "scope-exit",
          name: block.name,
          line: node.loc?.end.line ?? this.line(node),
        });
    }
  }
  private *tryStatement(node: t.TryStatement): Run<void> {
    // What the program may catch: its own throws and its own runtime errors.
    // The visualizer's limits are not the program's business.
    const catchable = (signal: unknown) =>
      signal instanceof ThrowSignal ||
      (signal instanceof InterpreterError &&
        !(signal instanceof ToolLimitError));
    const depth = this.stack.length;
    let leaving: unknown;
    let finished = false;
    try {
      try {
        if (node.handler) this.catching++;
        try {
          yield* this.block(node.block);
        } finally {
          if (node.handler) this.catching--;
        }
      } catch (signal) {
        if (!catchable(signal) || !node.handler) throw signal;
        const thrown = signal as ThrowSignal | InterpreterError;
        // An error the engine raises is an object, as in JavaScript: a
        // TypeError or a ReferenceError the program can read e.message from.
        const value =
          thrown instanceof ThrowSignal
            ? thrown.value
            : this.errorObject(thrown, node.handler);
        const from = thrown instanceof ThrowSignal ? thrown.depth : depth;
        const handler = node.handler;
        const previous = this.environment;
        const scope = new Environment(
          `catch-${this.serial++}`,
          `Catch · line ${this.line(handler)}`,
          "block",
          previous,
        );
        this.environment = scope;
        this.environments.push(scope);
        try {
          const param = t.isIdentifier(handler.param)
            ? scope.initialize(
                handler.param.name,
                value,
                "let",
                this.line(handler),
              )
            : undefined;
          this.emit({
            type: "catch",
            line: this.line(handler),
            value,
            name: param?.name,
            variableId: param?.id,
            unwound: Math.max(0, from - depth),
          });
          yield* this.block(handler.body);
        } finally {
          this.leave(scope);
          this.environment = previous;
        }
      }
      finished = true;
    } catch (signal) {
      leaving = signal;
      throw signal;
    } finally {
      const onTheWayOut =
        leaving instanceof ReturnSignal ||
        leaving instanceof BreakSignal ||
        leaving instanceof ContinueSignal ||
        catchable(leaving);
      if (node.finalizer && (finished || onTheWayOut)) {
        this.emit({ type: "finally", line: this.line(node.finalizer) });
        // A throw on its way out is still in flight: what it carries must
        // outlive the finally block, or the catch would find it collected.
        const inFlight = leaving instanceof ThrowSignal;
        if (leaving instanceof ThrowSignal) this.holding.push(leaving.value);
        try {
          yield* this.block(node.finalizer);
        } finally {
          if (inFlight) this.holding.pop();
        }
      }
    }
  }
  private *switchStatement(node: t.SwitchStatement): Run<void> {
    const subject = yield* this.evaluate(node.discriminant);
    const previous = this.environment;
    const scope = new Environment(
      `switch-${this.serial++}`,
      `Switch · line ${this.line(node)}`,
      "block",
      previous,
    );
    this.environment = scope;
    this.environments.push(scope);
    this.breakables.push("switch");
    try {
      this.prepare(node.cases.flatMap((c) => c.consequent));
      let start = node.cases.findIndex((c) => !c.test);
      for (const [i, option] of node.cases.entries()) {
        if (!option.test) continue;
        const candidate = yield* this.evaluate(option.test);
        const result = binaryOperation("===", subject.value, candidate.value);
        this.emit(
          {
            type: "condition",
            line: this.line(option),
            expression: `${this.text(node.discriminant)} === ${this.text(option.test)}`,
            resolved: `${formatValue(subject.value)} === ${formatValue(candidate.value)}`,
            operands: [
              { ...subject, label: this.text(node.discriminant) },
              { ...candidate, label: this.text(option.test) },
            ],
            result: result === true,
            switchCase: true,
          },
          option.test,
        );
        if (result === true) {
          start = i;
          break;
        }
      }
      // From the chosen case on, cases run into each other until a break.
      if (start >= 0)
        for (const option of node.cases.slice(start))
          for (const statement of option.consequent)
            yield* this.statement(statement);
    } catch (signal) {
      if (!(signal instanceof BreakSignal)) throw signal;
    } finally {
      this.breakables.pop();
      this.leave(scope);
      this.environment = previous;
    }
  }
  /**
   * for…of and for…in: one new scope per turn, the next item declared in it
   * (taken apart first, for `const [key, value]`), then the body.
   */
  private *iterate(
    node: t.ForOfStatement | t.ForInStatement,
    kind: LoopKind,
    // What is being walked: held for as long as the loop runs.
    walked: Value,
    next: () => WalkItem | undefined,
  ): Run<void> {
    const line = this.line(node);
    const declaration = node.left as t.VariableDeclaration;
    const target = declaration.declarations[0];
    const bindingKind = declaration.kind === "const" ? "const" : "let";
    // `var` has one variable for the whole function, hoisted already; `let`
    // and `const` get a fresh one every turn, in a scope of its own.
    const perTurn = declaration.kind !== "var";
    const loop = this.enterLoop(kind, line);
    let broke = false;
    this.holding.push(walked);
    try {
      while (!broke) {
        const item = next();
        if (!item) break;
        this.tick(node);
        const previous = this.environment;
        const scope = perTurn
          ? new Environment(
              `${kind.replace("-", "")}-${this.serial++}`,
              `${kind === "for-of" ? "For…of" : "For…in"} · line ${line}`,
              "block",
              previous,
            )
          : undefined;
        if (scope) {
          this.environment = scope;
          this.environments.push(scope);
        }
        try {
          if (item.read)
            this.emit(
              { type: "property-read", line, ...item.read, value: item.value },
              node.right,
            );
          const declare = (name: string, value: Evaluated, at: t.Node) => {
            const binding = scope
              ? scope.initialize(name, value.value, bindingKind, line)
              : this.environment.assign(name, value.value, line);
            this.emit(
              {
                type: "declare",
                line,
                name,
                value: value.value,
                kind: scope ? bindingKind : "var",
                variableId: binding.id,
                source: value.source,
              },
              at,
            );
          };
          // A map entry: JavaScript hands the loop a new [key, value] pair.
          // Nothing keeps it, so `[k, v]` takes the row's own key and value
          // and no box is drawn; any other pattern gets a real pair box.
          const pattern = target.id;
          const fromRow =
            !!item.pair &&
            t.isArrayPattern(pattern) &&
            pattern.elements.length <= 2 &&
            pattern.elements.every((e) => e === null || t.isIdentifier(e));
          const given: Evaluated =
            item.pair && !fromRow ? this.pairBox(item.pair, node.right) : item;
          if (fromRow) {
            const pair = item.pair!;
            for (const [n, element] of (
              pattern as t.ArrayPattern
            ).elements.entries()) {
              if (!element) continue;
              const part = n === 0 ? pair.key : pair.value;
              const source = part.source as Extract<Source, { kind: "heap" }>;
              this.emit(
                {
                  type: "property-read",
                  line,
                  objectId: pair.objectId,
                  key: source.key!,
                  value: part.value,
                  collection: source.collection,
                  ...(source.part ? { part: source.part } : {}),
                  pair: true,
                },
                node.right,
              );
              declare((element as t.Identifier).name, part, element);
            }
          } else if (t.isIdentifier(target.id))
            declare(target.id.name, given, target);
          else
            yield* this.bindPattern(target.id, given, function* (id, value) {
              declare((id as t.Identifier).name, value, id);
            });
          this.emit({
            type: "loop-body-enter",
            line: this.bodyLine(node.body),
            ...loop,
            iteration: ++loop.iteration,
          });
          broke = yield* this.loopBody(node.body);
        } finally {
          if (scope) {
            this.leave(scope);
            this.environment = previous;
          }
        }
        if (!broke)
          this.emit({
            type: "loop-back",
            line: node.body.loc?.end.line ?? line,
            ...loop,
          });
      }
    } finally {
      this.holding.pop();
      this.loops.pop();
      this.breakables.pop();
    }
    this.exitLoop(loop, node, broke);
  }
  private enterLoop(loopKind: LoopKind, conditionLine: number): LoopFrame {
    const loop = {
      loopId: `loop-${this.serial++}`,
      loopKind,
      conditionLine,
      iteration: 0,
    };
    this.loops.push(loop);
    this.breakables.push("loop");
    return loop;
  }
  /** Runs one iteration's body. True when a break ended the loop. */
  private *loopBody(body: t.Statement): Run<boolean> {
    try {
      yield* this.statement(body);
    } catch (signal) {
      if (signal instanceof BreakSignal) return true;
      if (!(signal instanceof ContinueSignal)) throw signal;
    }
    return false;
  }
  private exitLoop(loop: LoopFrame, node: t.Statement, broke: boolean) {
    this.emit({
      type: "loop-exit",
      line: node.loc?.end.line ?? this.line(node),
      ...loop,
      reason: broke ? "break" : "condition",
    });
  }
  private *statement(node: t.Statement): Run<void> {
    yield* this.execute(node);
    if (this.stack.length === 1 && (this.retained.length || this.heap.size))
      this.sweep();
  }
  private *execute(node: t.Statement): Run<void> {
    this.tick(node);
    const line = this.line(node);
    if (t.isEmptyStatement(node)) return;
    if (t.isFunctionDeclaration(node)) return; // Registered during context creation (hoisting).
    if (t.isReturnStatement(node)) {
      const result: Evaluated = node.argument
        ? yield* this.evaluate(node.argument)
        : { value: undefined, source: { kind: "code", line } };
      const frame = this.stack.at(-1)!;
      this.emit(
        {
          type: "return",
          line,
          functionName: frame.name,
          value: result.value,
          source: result.source,
          callerLine: frame.callerLine,
        },
        node,
      );
      throw new ReturnSignal(result);
    }
    if (t.isExpressionStatement(node)) {
      yield* this.evaluate(node.expression);
      return;
    }
    if (t.isBlockStatement(node)) {
      yield* this.block(node);
      return;
    }
    if (t.isIfStatement(node)) {
      const result = yield* this.condition(node.test);
      const branch = result ? node.consequent : node.alternate;
      this.emit({
        type: "branch",
        line: branch ? this.bodyLine(branch) : line,
        result,
        branch: result ? "then" : branch ? "else" : "skip",
      });
      if (branch) yield* this.statement(branch);
      return;
    }
    if (t.isThrowStatement(node)) {
      const thrown = yield* this.evaluate(node.argument);
      this.emit(
        { type: "throw", line, value: thrown.value, source: thrown.source },
        node,
      );
      throw new ThrowSignal(thrown.value, line, this.stack.length);
    }
    if (t.isTryStatement(node)) return yield* this.tryStatement(node);
    if (t.isSwitchStatement(node)) return yield* this.switchStatement(node);
    if (t.isBreakStatement(node) && this.breakables.at(-1) === "switch") {
      this.emit({ type: "switch-break", line }, node);
      throw new BreakSignal();
    }
    if (t.isBreakStatement(node) || t.isContinueStatement(node)) {
      const breaking = t.isBreakStatement(node);
      this.emit({
        type: breaking ? "loop-break" : "loop-continue",
        line,
        ...this.loops.at(-1)!,
      });
      throw breaking ? new BreakSignal() : new ContinueSignal();
    }
    if (t.isForOfStatement(node)) {
      const walk = yield* this.walkable(node.right);
      return yield* this.iterate(node, "for-of", walk.walked.value, walk.next);
    }
    if (t.isForInStatement(node)) {
      const subject = yield* this.evaluate(node.right);
      const object = isReference(subject.value)
        ? this.heap.get(subject.value.id)
        : undefined;
      // The keys are listed once, at the start. One deleted before its turn
      // is skipped; one added on the way is not visited. null, undefined and
      // numbers have no keys: the loop simply runs zero times.
      const keys = object
        ? isCollection(object.type)
          ? []
          : [...object.entries.keys()]
        : typeof subject.value === "string"
          ? Array.from({ length: subject.value.length }, (_, n) => String(n))
          : [];
      let i = 0;
      return yield* this.iterate(node, "for-in", subject.value, () => {
        while (i < keys.length) {
          const key = keys[i++];
          if (object && !object.entries.has(key)) continue;
          // The key comes out of the box, not its value.
          return {
            value: key,
            source: object
              ? ({ kind: "heap", id: object.id } as Source)
              : subject.source,
          };
        }
      });
    }
    if (t.isWhileStatement(node)) {
      const loop = this.enterLoop("while", this.line(node.test));
      let broke = false;
      try {
        while (yield* this.condition(node.test, loop)) {
          this.emit({
            type: "loop-body-enter",
            line: this.bodyLine(node.body),
            ...loop,
            iteration: ++loop.iteration,
          });
          if ((broke = yield* this.loopBody(node.body))) break;
          this.emit({
            type: "loop-back",
            line: node.body.loc?.end.line ?? line,
            ...loop,
          });
        }
      } finally {
        this.loops.pop();
        this.breakables.pop();
      }
      this.exitLoop(loop, node, broke);
      return;
    }
    if (t.isDoWhileStatement(node)) {
      const loop = this.enterLoop("do-while", this.line(node.test));
      let broke = false;
      try {
        do {
          this.emit({
            type: "loop-body-enter",
            line: this.bodyLine(node.body),
            ...loop,
            iteration: ++loop.iteration,
          });
          if ((broke = yield* this.loopBody(node.body))) break;
          if (!(yield* this.condition(node.test, loop))) break;
          // A do…while goes back to its body, not to a condition above it.
          this.emit({
            type: "loop-back",
            line: this.line(node.test),
            ...loop,
            conditionLine: this.bodyLine(node.body),
          });
        } while (true);
      } finally {
        this.loops.pop();
        this.breakables.pop();
      }
      this.exitLoop(loop, node, broke);
      return;
    }
    if (t.isForStatement(node)) {
      const previous = this.environment;
      let scope = new Environment(
        `for-${this.serial++}`,
        `For loop · line ${line}`,
        "block",
        previous,
      );
      this.environment = scope;
      this.environments.push(scope);
      const loop = this.enterLoop(
        "for",
        node.test ? this.line(node.test) : line,
      );
      let broke = false;
      try {
        this.emit({ type: "loop-initialize", line, ...loop });
        if (node.init) {
          if (t.isVariableDeclaration(node.init)) {
            this.prepare([node.init]);
            yield* this.statement(node.init);
          } else yield* this.evaluate(node.init);
        }
        while (node.test ? yield* this.condition(node.test, loop) : true) {
          this.tick(node);
          if (!node.test)
            this.emit({
              type: "condition",
              line,
              expression: "no condition",
              resolved: "true",
              result: true,
              operands: [],
              loopId: loop.loopId,
              loopKind: loop.loopKind,
            });
          this.emit({
            type: "loop-body-enter",
            line: this.bodyLine(node.body),
            ...loop,
            iteration: ++loop.iteration,
          });
          if ((broke = yield* this.loopBody(node.body))) break;
          if (scope.captured) {
            const next = scope.nextIteration(loop.iteration);
            this.environments = this.environments.map((e) =>
              e === scope ? next : e,
            );
            this.retained.push(scope);
            this.environment = scope = next;
          }
          this.emit({
            type: "loop-update",
            line: node.update ? this.line(node.update) : line,
            ...loop,
          });
          if (node.update) yield* this.evaluate(node.update);
          this.emit({
            type: "loop-back",
            line: node.body.loc?.end.line ?? line,
            ...loop,
          });
        }
      } finally {
        this.loops.pop();
        this.breakables.pop();
        this.leave(scope);
        this.environment = previous;
      }
      this.exitLoop(loop, node, broke);
      return;
    }
    if (t.isClassDeclaration(node)) {
      const value = yield* this.makeClass(node);
      const binding = this.environment.initialize(
        value.name,
        value,
        "let",
        line,
      );
      this.emit(
        {
          type: "declare",
          line,
          name: value.name,
          value,
          kind: "let",
          variableId: binding.id,
          source: { kind: "code", line },
        },
        node.id ?? node,
      );
      return;
    }
    if (t.isVariableDeclaration(node)) {
      for (const declaration of node.declarations) {
        const first = t.isArrayPattern(declaration.id)
          ? declaration.id.elements[0]
          : declaration.id;
        this.declaring =
          t.isCallExpression(declaration.init) && t.isIdentifier(first)
            ? { call: declaration.init, name: first.name }
            : undefined;
        if (!t.isIdentifier(declaration.id)) {
          const kind = node.kind as "let" | "const" | "var";
          yield* this.bindPattern(
            declaration.id,
            yield* this.evaluate(declaration.init!),
            this.declareInto.bind(this, kind, line),
          );
          continue;
        }
        this.nameHint = t.isFunction(declaration.init)
          ? declaration.id.name
          : undefined;
        const result: Evaluated = declaration.init
          ? yield* this.evaluate(declaration.init)
          : { value: undefined, source: { kind: "code", line } };
        const kind = node.kind as "let" | "const" | "var";
        // `var x;` with nothing to store changes nothing: x already exists.
        if (kind === "var" && !declaration.init) continue;
        const binding =
          kind === "var"
            ? this.environment.assign(declaration.id.name, result.value, line)
            : this.environment.initialize(
                declaration.id.name,
                result.value,
                kind,
                line,
              );
        this.emit(
          {
            type: "declare",
            line,
            name: binding.name,
            value: result.value,
            kind,
            variableId: binding.id,
            source: result.source,
          },
          declaration,
        );
      }
      return;
    }
    unsupported(node);
  }
}
export function interpret(
  code: string,
  options: InterpreterOptions = {},
): Trace {
  return new Interpreter(code, options).run();
}
