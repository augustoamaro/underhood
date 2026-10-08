import type {
  BindingKind,
  FunctionValue,
  ContextSnapshot,
  Value,
  VariableSnapshot,
} from "../trace/events";
import { InterpreterError, ToolLimitError } from "../parser/parseCode";
import { knownGlobals, missingWhy } from "./primitives";

export type Binding = VariableSnapshot & { initialized: boolean };
export class Environment {
  readonly bindings = new Map<string, Binding>();
  /** A function was created here or further in: it may outlive this scope. */
  captured = false;
  constructor(
    public id: string,
    public name: string,
    public kind: ContextSnapshot["kind"],
    public parent?: Environment,
  ) {}
  reserve(name: string, kind: BindingKind, line: number) {
    if (this.bindings.has(name))
      throw new InterpreterError(
        `Identifier '${name}' has already been declared.`,
        line,
        "SyntaxError",
      );
    this.bindings.set(name, {
      id: `${this.id}:${name}`,
      name,
      kind,
      value: undefined,
      initialized: false,
    });
  }
  initialize(
    name: string,
    value: Value,
    kind: BindingKind,
    line: number,
  ): Binding {
    if (!this.bindings.has(name)) this.reserve(name, kind, line);
    const binding = this.bindings.get(name)!;
    if (binding.initialized)
      throw new InterpreterError(
        `Identifier '${name}' has already been declared.`,
        line,
        "SyntaxError",
      );
    binding.value = value;
    binding.initialized = true;
    return binding;
  }
  resolve(name: string, line: number): Binding {
    const own = this.bindings.get(name);
    if (own) {
      if (!own.initialized)
        throw new InterpreterError(
          `Cannot access '${name}' before initialization.`,
          line,
          "ReferenceError",
        );
      return own;
    }
    if (this.parent) return this.parent.resolve(name, line);
    // Telling a learner to declare Math or JSON would be wrong advice. And a
    // gap in the visualizer is not a fault of the program: no catch hides it.
    if (knownGlobals.has(name))
      throw new ToolLimitError(
        missingWhy[name] ?? `${name} is not available in the visualizer yet.`,
        line,
      );
    throw new InterpreterError(
      `'${name}' is not defined. Declare it before using it.`,
      line,
      "ReferenceError",
    );
  }
  /** `var`: exists from the start of its function, as undefined. */
  hoistVar(name: string): Binding | undefined {
    if (this.bindings.has(name)) return;
    const binding: Binding = {
      id: `${this.id}:${name}`,
      name,
      kind: "var",
      value: undefined,
      initialized: true,
    };
    this.bindings.set(name, binding);
    return binding;
  }
  registerFunction(name: string, value: FunctionValue, line: number): Binding {
    const binding = this.bindings.get(name);
    if (
      binding &&
      (binding.kind === "function" || binding.kind === "parameter")
    ) {
      binding.kind = "function";
      binding.value = value;
      binding.initialized = true;
      return binding;
    }
    return this.initialize(name, value, "function", line);
  }
  /**
   * JavaScript gives each iteration of `for (let …)` its own bindings. When a
   * function captured this iteration's scope, the scope steps aside under a
   * new identity and a copy carries the loop on.
   */
  nextIteration(iteration: number): Environment {
    const next = new Environment(this.id, this.name, this.kind, this.parent);
    for (const binding of this.bindings.values())
      next.bindings.set(binding.name, { ...binding });
    this.id = `${this.id}#${iteration}`;
    this.name = `${this.name} · iteration ${iteration}`;
    for (const binding of this.bindings.values())
      binding.id = `${this.id}:${binding.name}`;
    return next;
  }
  assign(name: string, value: Value, line: number): Binding {
    const binding = this.resolve(name, line);
    if (binding.kind === "const")
      throw new InterpreterError(
        `Cannot assign to constant '${name}'.`,
        line,
        "TypeError",
      );
    if (binding.kind === "function")
      throw new InterpreterError(
        "Reassigning function bindings is not supported by the visualizer yet.",
        line,
      );
    binding.value = value;
    return binding;
  }
  snapshot(): ContextSnapshot {
    return {
      id: this.id,
      name: this.name,
      kind: this.kind,
      variables: [...this.bindings.values()]
        .filter((b) => b.initialized)
        .map(({ id, name, value, kind }) => ({ id, name, value, kind })),
    };
  }
}
