import * as t from "@babel/types";
import {
  parseCode,
  InterpreterError,
  ToolLimitError,
  unsupported,
} from "../parser/parseCode";
import { Environment } from "./environment";
import { asText, binaryOperation } from "./evaluateExpression";
import {
  conversions,
  drawsFor,
  mathConstants,
  mathFunctions,
  models,
  numberMethods,
  stringMethods,
} from "./primitives";
import {
  formatValue,
  isFunctionValue,
  isReference,
  type FunctionValue,
  type HeapObject,
  type Reference,
  type Evaluated,
  type EventInput,
  type Operand,
  type Primitive,
  type RuntimeState,
  type Trace,
  type TraceStep,
  type Value,
  type InputRequest,
  type InterpreterOptions,
  type LoopKind,
} from "../trace/events";

/** A trace longer than this is more than anyone will step through. */
export const MAX_EVENTS = 5_000;
const MAX_OPERATIONS = 50_000;
const MAX_OBJECTS = 200;
const MAX_ENTRIES = 100;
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
    { node: t.Function; environment: Environment }
  >();
  // Scopes whose code has finished but which a function still remembers.
  private retained: Environment[] = [];
  private nameHint?: string;
  private thisUsers = new WeakMap<t.Function, boolean>();
  // Arrays and objects. Variables and entries hold references into here.
  private heap = new Map<
    string,
    { id: string; type: HeapObject["type"]; entries: Map<string, Value> }
  >();
  private heapSerial = 0;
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
    try {
      const ast = parseCode(this.code);
      this.hoistVars(ast.program.body);
      this.prepare(ast.program.body);
      for (const statement of ast.program.body) this.statement(statement);
      this.emit({ type: "complete", line: this.steps.at(-1)?.event.line ?? 1 });
      return { steps: this.steps };
    } catch (error) {
      if (error instanceof InputSignal)
        return { steps: this.steps, pendingInput: this.pendingInput };
      if (error instanceof ThrowSignal)
        return {
          steps: this.steps,
          error: {
            message: `Uncaught ${formatValue(error.value)}. Nothing caught what this line threw.`,
            line: error.line,
          },
        };
      const e = error as InterpreterError;
      return { steps: this.steps, error: { message: e.message, line: e.line } };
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
                scopeId: this.functionTable.get(v.value.id)?.environment.id,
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
    };
  }
  /** `at` is the code the event is about; the panel marks exactly that. */
  private emit(event: EventInput, at?: t.Node) {
    if (this.steps.length >= MAX_EVENTS)
      throw new ToolLimitError(tooLong, event.line);
    if ("value" in event) this.checkValue(event.value, event.line);
    this.steps.push({
      event: {
        ...event,
        id: this.steps.length + 1,
        contextId: event.contextId ?? this.environment.id,
        span: this.span(event.line, at),
      },
      state: this.snapshot(),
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
          entries: [...object.entries].map(([key, value]) => ({ key, value })),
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
  ): Evaluated {
    const line = this.line(node);
    if (this.heap.size >= MAX_OBJECTS)
      throw new ToolLimitError(
        `This program keeps more than ${MAX_OBJECTS} objects alive, which is more than the visualizer can show.`,
        line,
      );
    const id = `#${++this.heapSerial}`;
    this.heap.set(id, { id, type, entries: new Map(entries) });
    this.heapList = undefined;
    const value: Reference = { kind: "ref", id };
    this.emit(
      { type: "heap-allocate", line, objectId: id, objectType: type, value },
      node,
    );
    return { value, source: { kind: "heap", id } };
  }
  /** The object and key a member expression names, e.g. `o.inner["n"]`. */
  private place(
    node: t.MemberExpression,
    doing: "reading" | "setting",
    target = this.evaluate(node.object),
  ) {
    const key = node.computed
      ? this.toText(this.evaluate(node.property).value)
      : (node.property as t.Identifier).name;
    const line = this.line(node);
    if (target.value == null && t.isThisExpression(node.object))
      throw new InterpreterError(
        `this is undefined here: the function was called on its own, with no object before the dot, so there is nothing for this.${key} to read.`,
        line,
      );
    if (target.value == null)
      throw new InterpreterError(
        `Cannot ${doing === "reading" ? "read" : "set"} properties of ${formatValue(target.value)} (${doing} '${key}').`,
        line,
      );
    if (!isReference(target.value))
      throw new InterpreterError(
        `Only arrays and objects have properties in the visualizer, so far; ${this.text(node.object)} is ${formatValue(target.value)}.`,
        line,
      );
    return { object: this.heap.get(target.value.id)!, key };
  }
  /**
   * `s.length`, `s[0]`, `Math.PI`: nothing in the heap is read, so these are
   * computations, shown in the Expression lab with the text in place of `s`.
   */
  private primitiveProperty(
    node: t.MemberExpression,
  ): Evaluated | { receiver: Evaluated } {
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
    if (
      !node.computed &&
      t.isIdentifier(node.object, { name: "Math" }) &&
      !this.hasBinding("Math")
    ) {
      const name = (node.property as t.Identifier).name;
      const constant = models(mathConstants, name);
      if (constant === undefined)
        return unsupported(node, `Math.${name} is not available yet`);
      return computed(constant, `Math.${name}`, []);
    }
    const target = this.evaluate(node.object);
    if (typeof target.value !== "string") return { receiver: target };
    const key = node.computed
      ? this.evaluate(node.property)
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
  private getProperty(node: t.MemberExpression): Evaluated {
    const primitive = this.primitiveProperty(node);
    if (!("receiver" in primitive)) return primitive;
    // The receiver is already evaluated; it must not run twice.
    const { object, key } = this.place(node, "reading", primitive.receiver);
    const value =
      object.type === "array" && key === "length"
        ? object.entries.size
        : object.entries.get(key);
    this.emit(
      {
        type: "property-read",
        line: this.line(node),
        objectId: object.id,
        key,
        value,
      },
      node,
    );
    return { value, source: { kind: "heap", id: object.id, key } };
  }
  private setProperty(
    object: {
      id: string;
      type: HeapObject["type"];
      entries: Map<string, Value>;
    },
    key: string,
    result: Evaluated,
    node: t.Node,
  ) {
    const line = this.line(node);
    if (object.type === "array") {
      if (!/^(0|[1-9]\d*)$/.test(key))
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
    object.entries.set(key, result.value);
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
  /**
   * Methods. None of them is JavaScript's own: each is modelled here, against
   * the heap, and leaves behind the same reads and writes a learner would
   * have to do by hand. That is why shift() costs a write per entry.
   */
  private callMethod(
    call: t.CallExpression,
    callee: t.MemberExpression,
  ): Evaluated {
    const line = this.line(call);
    const name = (callee.property as t.Identifier).name;
    const namespace =
      t.isIdentifier(callee.object) && !this.hasBinding(callee.object.name)
        ? callee.object.name
        : undefined;
    const computed = (
      value: Value,
      args: Evaluated[],
      shown: string,
    ): Evaluated => {
      this.emit(
        {
          type: "evaluate",
          line,
          expression: this.text(call),
          resolved: shown,
          value,
          operands: args.map((a, i) => ({
            ...a,
            label: this.text(call.arguments[i]),
          })),
        },
        call,
      );
      return { value, source: { kind: "evaluation" } };
    };
    if (namespace === "Math") {
      const model =
        name === "random" ? this.random : models(mathFunctions, name);
      if (!model)
        return unsupported(call, `Math.${name}() is not available yet`);
      const args = this.evaluateArguments(call.arguments);
      return computed(
        model(...args.map((a) => Number(this.primitive(a.value)))),
        args,
        `Math.${name}(${args.map((a) => formatValue(a.value, this.heapSnapshot())).join(", ")})`,
      );
    }
    if (namespace === "Object" || namespace === "Array") {
      const args = this.evaluateArguments(call.arguments);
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
      if (namespace === "Object" && (name === "keys" || name === "values")) {
        if (!object)
          throw new InterpreterError(
            `Object.${name}() needs an array or an object.`,
            line,
          );
        const list =
          name === "keys"
            ? [...object.entries.keys()]
            : [...object.entries.values()];
        return this.allocate(
          "array",
          list.map((v, i): [string, Value] => [String(i), v]),
          call,
        );
      }
      return unsupported(call, `${namespace}.${name}() is not available yet`);
    }
    const target = this.evaluate(callee.object);
    const object = isReference(target.value)
      ? this.heap.get(target.value.id)
      : undefined;
    const own = object?.entries.get(name);
    if (isFunctionValue(own))
      return this.callFunction(call, own, undefined, target.value);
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
      const args = this.evaluateArguments(call.arguments);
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
        throw new InterpreterError((error as Error).message, line);
      }
      const shown = `${formatValue(self)}.${name}(${args.map((a) => formatValue(a.value, this.heapSnapshot())).join(", ")})`;
      const operands = [
        { ...target, label: this.text(callee.object) },
        ...args.map((a, i) => ({ ...a, label: this.text(call.arguments[i]) })),
      ];
      if (Array.isArray(result)) {
        result.forEach((part) => this.checkValue(part, line));
        return this.allocate(
          "array",
          result.map((v, i): [string, Value] => [String(i), v]),
          call,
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
    if (!object || object.type !== "array")
      throw new InterpreterError(
        `Only arrays, text and numbers have methods in the visualizer, so far; ${this.text(callee.object)} is ${formatValue(target.value, this.heapSnapshot())}.`,
        line,
      );
    const args = this.evaluateArguments(call.arguments);
    const size = () => object.entries.size;
    const at = (i: number) => object.entries.get(String(i));
    const entry = (i: number): Evaluated => ({
      value: at(i),
      source: { kind: "heap", id: object.id, key: String(i) },
    });
    const read = (i: number): Evaluated => {
      this.emit(
        {
          type: "property-read",
          line,
          objectId: object.id,
          key: String(i),
          value: at(i),
        },
        call,
      );
      return entry(i);
    };
    const removeLast = () => {
      const key = String(size() - 1);
      const previousValue = object.entries.get(key);
      object.entries.delete(key);
      this.touched(object.id);
      this.emit(
        {
          type: "property-delete",
          line,
          objectId: object.id,
          key,
          previousValue,
        },
        call,
      );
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
      case "indexOf": {
        const found = values().findIndex(
          (v) => binaryOperation("===", v, args[0]?.value) === true,
        );
        return computed(
          name === "includes" ? found >= 0 : found,
          args,
          `${shown()}.${name}(${args.map((a) => formatValue(a.value)).join(", ")})`,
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
        return this.allocate(
          "array",
          part.map((v, i): [string, Value] => [String(i), v]),
          call,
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
        return this.allocate(
          "array",
          all.map((v, i): [string, Value] => [String(i), v]),
          call,
        );
      }
      case "forEach":
      case "map":
      case "filter":
      case "find":
      case "some":
      case "every":
      case "reduce": {
        const callback = args[0]?.value;
        if (!isFunctionValue(callback))
          throw new InterpreterError(
            `${formatValue(callback, this.heapSnapshot())} is not a function. ${name}() calls the function you give it once per entry.`,
            line,
          );
        // The callback is an ordinary call: a frame on the stack, per entry.
        const invoke = (i: number, before: Evaluated[] = []) =>
          this.callFunction(call, callback, [
            ...before,
            read(i),
            { value: i, source: { kind: "code", line } },
            target,
          ]);
        if (name === "reduce") {
          let start = 0;
          let total = args[1];
          if (!total) {
            if (!size())
              throw new InterpreterError(
                "Reduce of empty array with no initial value.",
                line,
              );
            total = read(0);
            start = 1;
          }
          for (let i = start; i < size(); i++) total = invoke(i, [total]);
          return total;
        }
        // map and filter build their result in a new box, entry by entry.
        const built =
          name === "map" || name === "filter"
            ? this.allocate("array", [], call)
            : undefined;
        const result = built && this.heap.get((built.value as Reference).id)!;
        for (let i = 0; i < size(); i++) {
          const item = entry(i);
          const answer = invoke(i);
          if (name === "map")
            this.setProperty(result!, String(i), answer, call);
          else if (name === "filter" && answer.value)
            this.setProperty(result!, String(result!.entries.size), item, call);
          else if (name === "find" && answer.value) return item;
          else if (name === "some" && answer.value)
            return computed(true, [], `${shown()}.some(…)`);
          else if (name === "every" && !answer.value)
            return computed(false, [], `${shown()}.every(…)`);
        }
        if (built) return built;
        if (name === "some") return computed(false, [], `${shown()}.some(…)`);
        if (name === "every") return computed(true, [], `${shown()}.every(…)`);
        return nothing;
      }
      default:
        return unsupported(call, `.${name}() is not available yet`);
    }
  }
  /** `...xs` stands for every entry of xs, each still knowing where it lives. */
  private spread(node: t.SpreadElement, into: "array" | "object") {
    const from = this.evaluate(node.argument);
    const object = isReference(from.value)
      ? this.heap.get(from.value.id)
      : undefined;
    if (!object || (into === "array" && object.type !== "array"))
      throw new InterpreterError(
        `Only ${into === "array" ? "arrays" : "arrays and objects"} can be spread here; ${this.text(node.argument)} is ${formatValue(from.value, this.heapSnapshot())}.`,
        this.line(node),
      );
    return [...object.entries].map(([key, value]) => ({
      key,
      value,
      source: { kind: "heap" as const, id: object.id, key },
    }));
  }
  private evaluateArguments(nodes: t.CallExpression["arguments"]): Evaluated[] {
    return nodes.flatMap((node) =>
      t.isSpreadElement(node)
        ? this.spread(node, "array")
        : [this.evaluate(node)],
    );
  }
  /**
   * Destructuring, in one place: a pattern is taken apart against a value and
   * every name (or, in an assignment, every place) it reaches gets `bind`.
   */
  private bindPattern(
    pattern: t.Node,
    given: Evaluated,
    bind: (target: t.Identifier | t.MemberExpression, value: Evaluated) => void,
  ): void {
    if (t.isIdentifier(pattern) || t.isMemberExpression(pattern))
      return bind(pattern, given);
    if (t.isAssignmentPattern(pattern))
      return this.bindPattern(
        pattern.left,
        given.value === undefined ? this.evaluate(pattern.right) : given,
        bind,
      );
    const line = this.line(pattern);
    if (given.value == null)
      throw new InterpreterError(
        `Cannot destructure ${formatValue(given.value)}: there is nothing inside it to take.`,
        line,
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
      if (object.type !== "array")
        return unsupported(pattern, "array destructuring of an object");
      pattern.elements.forEach((element, i) => {
        if (!element) return; // a hole: `[a, , c]`
        if (t.isRestElement(element))
          return this.bindPattern(
            element.argument,
            rest(
              "array",
              [...object.entries.values()]
                .slice(i)
                .map((v, n): [string, Value] => [String(n), v]),
            ),
            bind,
          );
        this.bindPattern(element, read(String(i)), bind);
      });
      return;
    }
    if (t.isObjectPattern(pattern)) {
      const taken = new Set<string>();
      for (const property of pattern.properties) {
        if (t.isRestElement(property)) {
          this.bindPattern(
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
          ? this.toText(this.evaluate(property.key).value)
          : t.isIdentifier(property.key)
            ? property.key.name
            : String((property.key as t.StringLiteral).value);
        taken.add(key);
        this.bindPattern(property.value, read(key), bind);
      }
      return;
    }
    unsupported(pattern);
  }
  /** Does this function mention `this` of its own (not an inner function's)? */
  private usesThis(node: t.Function): boolean {
    const cached = this.thisUsers.get(node);
    if (cached !== undefined) return cached;
    const visit = (n: t.Node): boolean => {
      if (t.isThisExpression(n)) return true;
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
  /** String conversion, which for objects needs the heap. */
  /** What a native operation sees: an array or a function arrives as text. */
  private primitive(value: Value): Primitive {
    return isReference(value) || isFunctionValue(value)
      ? this.toText(value)
      : value;
  }
  private toText(value: Value): string {
    if (!isReference(value)) return asText(value);
    const object = this.heap.get(value.id)!;
    return object.type === "array"
      ? [...object.entries.values()]
          .map((v) => (v == null ? "" : this.toText(v)))
          .join(",")
      : "[object Object]";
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
      for (const inner of this.heap.get(value.id)?.entries.values() ?? [])
        this.reachableFrom(inner, seen, objects);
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
  /** Between statements of global code nothing is in flight, so a kept scope
      that no variable can reach any more is really gone. */
  private sweep() {
    const reachable = new Set<Environment>();
    const objects = new Set<string>();
    for (const binding of this.liveBindings())
      this.reachableFrom(binding.value, reachable, objects);
    this.retained = this.retained.filter((e) => reachable.has(e));
    // An object no arrow leads to is garbage, and leaves the heap.
    for (const id of [...this.heap.keys()])
      if (!objects.has(id)) {
        this.heap.delete(id);
        this.touched(id);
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
    if (typeof value === "string" && value.length > 4096)
      throw new ToolLimitError(
        "Value size limit reached (4,096 characters). Use a smaller string.",
        line,
      );
  }
  private evaluate(node: t.Node, suppress = false): Evaluated {
    const result = this.evaluateNode(node, suppress);
    this.checkValue(result.value, this.line(node));
    return result;
  }
  private evaluateNode(node: t.Node, suppress = false): Evaluated {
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
        const result = this.evaluate(expression);
        operands.push({ ...result, label: this.text(expression) });
        value += this.toText(result.value) + segments[i + 1];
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
    if (t.isArrayExpression(node))
      return this.allocate(
        "array",
        node.elements
          .flatMap((element) =>
            t.isSpreadElement(element)
              ? this.spread(element, "array").map((e) => e.value)
              : [this.evaluate(element!).value],
          )
          .map((value, i): [string, Value] => [String(i), value]),
        node,
      );
    if (t.isObjectExpression(node)) {
      // Later keys replace earlier ones, which is what makes
      // `{ ...defaults, size: 2 }` an override.
      const entries = new Map<string, Value>();
      for (const property of node.properties) {
        if (t.isSpreadElement(property)) {
          for (const e of this.spread(property, "object"))
            entries.set(e.key, e.value);
          continue;
        }
        const name = property.computed
          ? this.toText(this.evaluate(property.key).value)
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
        entries.set(name, this.evaluate(property.value).value);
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
    if (t.isMemberExpression(node)) return this.getProperty(node);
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
      return this.evaluate(node.expression, suppress);
    if (t.isBinaryExpression(node) || t.isLogicalExpression(node)) {
      const left = this.evaluate(node.left);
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
        right = this.evaluate(node.right);
        const identity = ["===", "!==", "==", "!="].includes(node.operator);
        const operand = (v: Value) =>
          isReference(v) && !identity ? this.toText(v) : v;
        value = t.isLogicalExpression(node)
          ? right.value
          : binaryOperation(
              node.operator,
              operand(left.value),
              operand(right.value),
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
      return this.evaluate(
        this.condition(node.test, { ternary: true })
          ? node.consequent
          : node.alternate,
      );
    if (t.isUnaryExpression(node)) {
      const argument =
        node.operator === "typeof" &&
        t.isIdentifier(node.argument) &&
        !this.hasBinding(node.argument.name) &&
        !["undefined", "NaN", "Infinity"].includes(node.argument.name)
          ? { value: undefined, source: { kind: "code" as const, line } }
          : this.evaluate(node.argument);
      const value =
        node.operator === "!"
          ? !argument.value
          : node.operator === "-"
            ? -Number(argument.value)
            : node.operator === "+"
              ? Number(argument.value)
              : node.operator === "typeof"
                ? isFunctionValue(argument.value)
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
      const old = this.getProperty(node.argument);
      const { object, key } = this.place(node.argument, "setting");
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
      const result = this.evaluate(node.right);
      this.bindPattern(node.left, result, (target, value) => {
        if (t.isMemberExpression(target)) {
          const { object, key } = this.place(target, "setting");
          return this.setProperty(object, key, value, target);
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
      });
      return result;
    }
    if (t.isAssignmentExpression(node) && t.isMemberExpression(node.left)) {
      // The place is settled first, then the value: JavaScript's own order.
      const old =
        node.operator === "=" ? undefined : this.getProperty(node.left);
      const { object, key } = this.place(node.left, "setting");
      let result = this.evaluate(node.right);
      if (old) {
        const value = binaryOperation(
          node.operator[0],
          old.value,
          result.value,
        );
        this.emit(
          {
            type: "evaluate",
            line,
            expression: this.text(node),
            resolved: `${formatValue(old.value)} ${node.operator[0]} ${formatValue(result.value)}`,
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
      this.nameHint = t.isFunction(node.right) ? node.left.name : undefined;
      const result = this.evaluate(node.right);
      const value =
        node.operator === "="
          ? result.value
          : binaryOperation(node.operator[0], old?.value, result.value);
      if (old) {
        this.emit(
          {
            type: "evaluate",
            line,
            expression: this.text(node),
            resolved: `${formatValue(old.value)} ${node.operator[0]} ${formatValue(result.value)}`,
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
    if (
      t.isCallExpression(node) &&
      t.isMemberExpression(node.callee) &&
      !(
        t.isIdentifier(node.callee.object, { name: "console" }) &&
        t.isIdentifier(node.callee.property, { name: "log" })
      )
    )
      return this.callMethod(node, node.callee);
    if (t.isCallExpression(node)) {
      if (t.isMemberExpression(node.callee)) {
        const args = this.evaluateArguments(node.arguments);
        const entryId = `log-${this.serial++}`;
        this.consoleCopy = undefined;
        const previews = args.map((a) =>
          isReference(a.value)
            ? formatValue(a.value, this.heapSnapshot())
            : undefined,
        );
        this.console.push({
          id: entryId,
          values: args.map((a) => a.value),
          line,
          ...(previews.some(Boolean) ? { previews } : {}),
        });
        this.emit(
          {
            type: "console",
            line,
            values: args.map((a) => a.value),
            sources: args.map((a) => a.source),
            entryId,
          },
          node,
        );
        return { value: undefined, source: { kind: "code", line } };
      }
      if (t.isIdentifier(node.callee) && !this.hasBinding(node.callee.name)) {
        if (
          node.callee.name === "prompt" ||
          models(conversions, node.callee.name)
        )
          return this.callBuiltin(node, node.callee.name);
      }
      // A declared function is called by name, as before; anything else is an
      // expression whose value has to turn out to be a function.
      const callee = node.callee;
      const declared =
        t.isIdentifier(callee) &&
        this.environment.resolve(callee.name, line).kind === "function";
      const target = declared
        ? this.environment.resolve((callee as t.Identifier).name, line).value
        : this.evaluate(callee).value;
      if (!isFunctionValue(target))
        throw new InterpreterError(
          `'${this.text(callee)}' is not a function.`,
          line,
        );
      return this.callFunction(node, target);
    }
    return unsupported(node);
  }
  private lastEvaluation?: {
    expression: string;
    resolved: string;
    operands: Operand[];
  };
  private callBuiltin(call: t.CallExpression, name: string): Evaluated {
    const line = this.line(call);
    const args = this.evaluateArguments(call.arguments);
    const convert = models(conversions, name);
    if (convert) {
      const value = convert(args.map((a) => this.primitive(a.value)));
      this.emit(
        {
          type: "evaluate",
          line,
          expression: this.text(call),
          resolved: `${name}(${args.map((a) => formatValue(a.value, this.heapSnapshot())).join(", ")})`,
          value,
          operands: args.map((a, i) => ({
            ...a,
            label: this.text(call.arguments[i]),
          })),
        },
        call,
      );
      return { value, source: { kind: "evaluation" } };
    }
    const request: InputRequest = {
      id: `input-${this.inputs.length}`,
      index: this.inputs.length,
      message: args[0]?.value === undefined ? "" : String(args[0].value),
      defaultValue: args[1]?.value === undefined ? "" : String(args[1].value),
      line,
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
      },
      call,
    );
    if (request.index >= (this.options.inputs?.length ?? 0)) {
      this.pendingInput = request;
      throw new InputSignal();
    }
    const value = this.options.inputs![request.index];
    this.checkValue(value, line);
    this.inputsCopy = undefined;
    this.inputs[request.index].value = value;
    this.emit({ type: "input-response", line, requestId: request.id, value });
    return { value, source: { kind: "input", id: request.id } };
  }
  private callFunction(
    call: t.CallExpression,
    target: FunctionValue,
    // A method calling back passes the arguments itself: entry, index, array.
    given?: Evaluated[],
    // What stands before the dot in `object.method()`.
    receiver?: Value,
  ): Evaluated {
    const line = this.line(call);
    const fn = this.functionTable.get(target.id)!;
    const name = target.name || "anonymous";
    if (this.stack.length >= 40)
      throw new ToolLimitError(
        "Call stack limit reached (40 frames). Check the function’s stopping condition.",
        line,
      );
    const args = given ?? this.evaluateArguments(call.arguments);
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
    fn.node.params.forEach((p, i) => {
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
      this.bindPattern(
        t.isRestElement(p) ? p.argument : p,
        arg,
        (id, value) => {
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
    });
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
        for (const statement of body.body) this.statement(statement);
      } else {
        // An arrow with an expression body returns that expression.
        result = this.evaluate(body);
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
      call,
    );
    return { value: result.value, source: { kind: "return", line } };
  }
  private condition(
    node: t.Expression,
    loop?: { loopId: string; loopKind: LoopKind } | { ternary: true },
  ) {
    this.lastEvaluation = undefined;
    const evaluated = this.evaluate(node, true);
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
  private block(node: t.BlockStatement) {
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
      for (const statement of node.body) this.statement(statement);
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
  private tryStatement(node: t.TryStatement): void {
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
          this.block(node.block);
        } finally {
          if (node.handler) this.catching--;
        }
      } catch (signal) {
        if (!catchable(signal) || !node.handler) throw signal;
        const thrown = signal as ThrowSignal | InterpreterError;
        const value =
          thrown instanceof ThrowSignal ? thrown.value : thrown.message;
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
          this.block(handler.body);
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
        this.block(node.finalizer);
      }
    }
  }
  private switchStatement(node: t.SwitchStatement): void {
    const subject = this.evaluate(node.discriminant);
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
        const candidate = this.evaluate(option.test);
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
          for (const statement of option.consequent) this.statement(statement);
    } catch (signal) {
      if (!(signal instanceof BreakSignal)) throw signal;
    } finally {
      this.breakables.pop();
      this.leave(scope);
      this.environment = previous;
    }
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
  private loopBody(body: t.Statement): boolean {
    try {
      this.statement(body);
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
  private statement(node: t.Statement): void {
    this.execute(node);
    if (this.stack.length === 1 && (this.retained.length || this.heap.size))
      this.sweep();
  }
  private execute(node: t.Statement): void {
    this.tick(node);
    const line = this.line(node);
    if (t.isEmptyStatement(node)) return;
    if (t.isFunctionDeclaration(node)) return; // Registered during context creation (hoisting).
    if (t.isReturnStatement(node)) {
      const result: Evaluated = node.argument
        ? this.evaluate(node.argument)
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
      this.evaluate(node.expression);
      return;
    }
    if (t.isBlockStatement(node)) {
      this.block(node);
      return;
    }
    if (t.isIfStatement(node)) {
      const result = this.condition(node.test);
      const branch = result ? node.consequent : node.alternate;
      this.emit({
        type: "branch",
        line: branch ? this.bodyLine(branch) : line,
        result,
        branch: result ? "then" : branch ? "else" : "skip",
      });
      if (branch) this.statement(branch);
      return;
    }
    if (t.isThrowStatement(node)) {
      const thrown = this.evaluate(node.argument);
      this.emit(
        { type: "throw", line, value: thrown.value, source: thrown.source },
        node,
      );
      throw new ThrowSignal(thrown.value, line, this.stack.length);
    }
    if (t.isTryStatement(node)) return this.tryStatement(node);
    if (t.isSwitchStatement(node)) return this.switchStatement(node);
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
      const iterable = this.evaluate(node.right);
      const object = isReference(iterable.value)
        ? this.heap.get(iterable.value.id)
        : undefined;
      // Text is walked character by character; there is no box to read from,
      // so each one arrives as a value of its own.
      const characters =
        typeof iterable.value === "string" ? [...iterable.value] : undefined;
      if (!characters && (!object || object.type !== "array"))
        throw new InterpreterError(
          "for…of can only go through arrays and text in the visualizer, so far.",
          line,
        );
      const declaration = node.left as t.VariableDeclaration;
      const target = declaration.declarations[0];
      const name = (target.id as t.Identifier).name;
      const kind = declaration.kind === "const" ? "const" : "let";
      const loop = this.enterLoop("for-of", line);
      let broke = false;
      try {
        // The length is looked at again every time: entries added on the way
        // are visited too, as in JavaScript.
        for (
          let i = 0;
          i < (characters?.length ?? object!.entries.size) && !broke;
          i++
        ) {
          this.tick(node);
          const previous = this.environment;
          const scope = new Environment(
            `forof-${this.serial++}`,
            `For…of · line ${line}`,
            "block",
            previous,
          );
          this.environment = scope;
          this.environments.push(scope);
          try {
            const key = String(i);
            const value = characters ? characters[i] : object!.entries.get(key);
            if (object)
              this.emit(
                {
                  type: "property-read",
                  line,
                  objectId: object.id,
                  key,
                  value,
                },
                node.right,
              );
            const binding = scope.initialize(name, value, kind, line);
            this.emit(
              {
                type: "declare",
                line,
                name,
                value,
                kind,
                variableId: binding.id,
                source: object
                  ? { kind: "heap", id: object.id, key }
                  : iterable.source,
              },
              target,
            );
            this.emit({
              type: "loop-body-enter",
              line: this.bodyLine(node.body),
              ...loop,
              iteration: ++loop.iteration,
            });
            broke = this.loopBody(node.body);
          } finally {
            this.leave(scope);
            this.environment = previous;
          }
          if (!broke)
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
    if (t.isWhileStatement(node)) {
      const loop = this.enterLoop("while", this.line(node.test));
      let broke = false;
      try {
        while (this.condition(node.test, loop)) {
          this.emit({
            type: "loop-body-enter",
            line: this.bodyLine(node.body),
            ...loop,
            iteration: ++loop.iteration,
          });
          if ((broke = this.loopBody(node.body))) break;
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
          if ((broke = this.loopBody(node.body))) break;
          if (!this.condition(node.test, loop)) break;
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
            this.statement(node.init);
          } else this.evaluate(node.init);
        }
        while (node.test ? this.condition(node.test, loop) : true) {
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
          if ((broke = this.loopBody(node.body))) break;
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
          if (node.update) this.evaluate(node.update);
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
    if (t.isVariableDeclaration(node)) {
      for (const declaration of node.declarations) {
        if (!t.isIdentifier(declaration.id)) {
          const kind = node.kind as "let" | "const" | "var";
          this.bindPattern(
            declaration.id,
            this.evaluate(declaration.init!),
            (id, value) => {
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
            },
          );
          continue;
        }
        this.nameHint = t.isFunction(declaration.init)
          ? declaration.id.name
          : undefined;
        const result: Evaluated = declaration.init
          ? this.evaluate(declaration.init)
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
