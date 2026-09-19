import type * as t from "@babel/types";
import type {
  BindingKind,
  ContextSnapshot,
  Value,
  VariableSnapshot,
} from "../trace/events";
import { InterpreterError } from "../parser/parseCode";

export type Binding = VariableSnapshot & { initialized: boolean };
export type FunctionBinding = {
  node: t.FunctionDeclaration;
  environment: Environment;
};
export class Environment {
  readonly bindings = new Map<string, Binding>();
  readonly functions = new Map<string, FunctionBinding>();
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
        );
      return own;
    }
    if (this.parent) return this.parent.resolve(name, line);
    throw new InterpreterError(
      `'${name}' is not defined. Declare it before using it.`,
      line,
    );
  }
  registerFunction(
    name: string,
    node: t.FunctionDeclaration,
    line: number,
  ): Binding {
    let binding = this.bindings.get(name);
    if (
      binding &&
      (binding.kind === "function" || binding.kind === "parameter")
    ) {
      binding.kind = "function";
      binding.value = `${name}()`;
      binding.initialized = true;
    } else {
      binding = this.initialize(name, `${name}()`, "function", line);
    }
    this.functions.set(name, { node, environment: this });
    return binding;
  }
  assign(name: string, value: Value, line: number): Binding {
    const binding = this.resolve(name, line);
    if (binding.kind === "const")
      throw new InterpreterError(`Cannot assign to constant '${name}'.`, line);
    if (binding.kind === "function")
      throw new InterpreterError(
        "Reassigning function bindings is not supported by the visualizer yet.",
        line,
      );
    binding.value = value;
    return binding;
  }
  getFunction(name: string, line: number): FunctionBinding {
    if (this.bindings.has(name)) {
      const binding = this.resolve(name, line);
      const fn = this.functions.get(name);
      if (binding.kind === "function" && fn) return fn;
      throw new InterpreterError(`'${name}' is not a function.`, line);
    }
    if (this.parent) return this.parent.getFunction(name, line);
    throw new InterpreterError(`Function '${name}' is not defined.`, line);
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
