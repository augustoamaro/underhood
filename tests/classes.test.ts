import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { formatValue } from "../src/trace/events";

const run = (code: string) => {
  const trace = interpret(code);
  expect(trace.error).toBeUndefined();
  return trace;
};
const output = (code: string) =>
  run(code)
    .steps.at(-1)!
    .state.console.map((e) =>
      e.values.map((v, i) => e.previews?.[i] ?? formatValue(v)).join(" "),
    );
const events = (code: string) => run(code).steps.map((s) => s.event);
const failure = (code: string) => interpret(code).error?.message;
const last = (code: string) => run(code).steps.at(-1)!.state;

const conta = `class Conta {
  constructor(deposito) {
    this.saldo = deposito;
    this.dono = "Ana";
  }
  depositar(valor) {
    this.saldo += valor;
    return this.saldo;
  }
}
`;

describe("a class, and the boxes it makes", () => {
  it("keeps the class out of the heap and the methods out of the box", () => {
    const state = last(conta + "const c = new Conta(100);");
    expect(state.heap).toHaveLength(1);
    expect(state.heap[0]).toMatchObject({
      type: "object",
      className: "Conta",
      entries: [
        { key: "saldo", value: 100 },
        { key: "dono", value: "Ana" },
      ],
    });
    // The variable holds the class itself, which is a value, not a box.
    const held = state.contexts[0].variables.find((v) => v.name === "Conta")!;
    expect(held.value).toMatchObject({ kind: "class", name: "Conta" });
    expect(formatValue(held.value)).toBe("class Conta");
  });
  it("shows a new box by the name of its class", () => {
    expect(
      events(conta + "const c = new Conta(1);").find(
        (e) => e.type === "heap-allocate",
      ),
    ).toMatchObject({ objectType: "object", className: "Conta" });
    expect(output(conta + "const c = new Conta(1);\nconsole.log(c);")).toEqual([
      'Conta {saldo: 1, dono: "Ana"}',
    ]);
  });
  it("runs the constructor as an ordinary call, with this on the new box", () => {
    const calls = events(conta + "const c = new Conta(7);").filter(
      (e) => e.type === "function-call",
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ name: "new Conta" });
  });
  it("calls a method with this bound to the box before the dot", () => {
    expect(
      output(
        conta +
          "const a = new Conta(10);\nconst b = new Conta(100);\na.depositar(5);\nconsole.log(a.saldo, b.saldo);",
      ),
    ).toEqual(["15 100"]);
  });
  it("lists only what the box holds", () => {
    expect(
      output(
        conta +
          'const c = new Conta(2);\nconsole.log(Object.keys(c), JSON.stringify(c), "depositar" in c, "saldo" in c);',
      ),
    ).toEqual([
      `["saldo", "dono"] ${formatValue('{"saldo":2,"dono":"Ana"}')} true true`,
    ]);
  });
});

describe("extends, super and instanceof", () => {
  const poupanca =
    conta +
    `class Poupanca extends Conta {
  taxa = 0.1;
  constructor(deposito, taxa) {
    super(deposito);
    this.taxa = taxa;
  }
  render() {
    return this.depositar(this.saldo * this.taxa);
  }
}
`;
  it("runs the parent's constructor on the same box, then the fields", () => {
    expect(
      output(
        poupanca +
          "const p = new Poupanca(100, 0.5);\nconsole.log(p.saldo, p.dono, p.taxa, Object.keys(p));",
      ),
    ).toEqual(['100 "Ana" 0.5 ["saldo", "dono", "taxa"]']);
  });
  it("finds a method on the class it extends", () => {
    expect(
      output(
        poupanca +
          "const p = new Poupanca(100, 0.5);\nconsole.log(p.render(), p.saldo);",
      ),
    ).toEqual(["150 150"]);
  });
  it("answers instanceof along the chain", () => {
    expect(
      output(
        poupanca +
          "const p = new Poupanca(1, 1);\nconst c = new Conta(1);\nconsole.log(p instanceof Poupanca, p instanceof Conta, c instanceof Poupanca, 1 instanceof Conta);",
      ),
    ).toEqual(["true true false false"]);
  });
  it("gives a class with no constructor of its own the parent's", () => {
    expect(
      output(
        conta +
          "class Corrente extends Conta {}\nconst c = new Corrente(30);\nconsole.log(c.saldo, c.depositar(2), c instanceof Conta);",
      ),
    ).toEqual(["30 32 true"]);
  });
  it("stores fields before the constructor when there is no parent", () => {
    expect(
      output(
        "class A {\n  x = 1;\n  constructor() {\n    this.y = this.x + 1;\n  }\n}\nconsole.log(JSON.stringify(new A()));",
      ),
    ).toEqual([formatValue('{"x":1,"y":2}')]);
  });
  it("calls the parent's version through super.method()", () => {
    expect(
      output(
        conta +
          "class Vip extends Conta {\n  depositar(valor) {\n    return super.depositar(valor * 2);\n  }\n}\nconst v = new Vip(10);\nconsole.log(v.depositar(5), v.saldo);",
      ),
    ).toEqual(["20 20"]);
  });
});

describe("errors that are objects", () => {
  it("throws and catches an Error with its message", () => {
    expect(
      output(
        'try {\n  throw new Error("saldo insuficiente");\n} catch (e) {\n  console.log(e.message, e instanceof Error, typeof e);\n}',
      ),
    ).toEqual(['"saldo insuficiente" true "object"']);
  });
  it("names the class of an error nobody catches", () => {
    expect(failure('throw new Error("boom");')).toMatch(/Uncaught Error: boom/);
  });
  it("knows TypeError and RangeError as kinds of Error", () => {
    expect(
      output(
        'const e = new TypeError("x");\nconsole.log(e instanceof TypeError, e instanceof Error, e.message);',
      ),
    ).toEqual(['true true "x"']);
  });
});

describe("what a class may not do here", () => {
  it("says so, by name", () => {
    expect(failure("class A {\n  static m() {}\n}")).toMatch(/static/);
    expect(failure("class A {\n  get x() {\n    return 1;\n  }\n}")).toMatch(
      /getters/,
    );
    expect(failure("class A {\n  #x = 1;\n}")).toMatch(/private/);
    expect(failure("const A = class {};")).toMatch(/class expression/);
  });
  it("refuses new on something that is not a class", () => {
    expect(failure("function f() {}\nconst x = new f();")).toMatch(
      /f is not a class/,
    );
  });
});

describe("an object as text uses its own toString", () => {
  const text = (code: string) =>
    run(code)
      .steps.at(-1)!
      .state.console.map((e) => e.values.join(" "));
  it("in a template, String() and + with text", () => {
    expect(
      text(
        "class P {\n  constructor(x) {\n    this.x = x;\n  }\n  toString() {\n    return `P(${this.x})`;\n  }\n}\nconst p = new P(1);\nconsole.log(`${p}`, String(p), 'is ' + p);",
      ),
    ).toEqual(["P(1) P(1) is P(1)"]);
  });
  it("from an object literal and from a parent class", () => {
    expect(
      text(
        "const o = { toString() { return 'O'; } };\nclass A {\n  toString() {\n    return 'A';\n  }\n}\nclass B extends A {}\nconsole.log(`${o} ${new B()}`);",
      ),
    ).toEqual(["O A"]);
  });
  it("runs the method as a call the learner can watch", () => {
    const types = run(
      "class P {\n  toString() {\n    return 'p';\n  }\n}\nconst s = `${new P()}`;",
    ).steps.map((s) => s.event.type);
    expect(types).toContain("function-call");
    expect(types).toContain("return");
  });
  it("gives an error its name and message, as Error.prototype.toString", () => {
    expect(
      text(
        "class ValidationError extends Error {\n  constructor(m) {\n    super(m);\n    this.name = 'ValidationError';\n  }\n}\nconsole.log(String(new TypeError('x')), `${new ValidationError('bad')}`, String(new Error('')));\ntry {\n  null.x;\n} catch (e) {\n  console.log(`${e}`);\n}",
      ),
    ).toEqual([
      "TypeError: x ValidationError: bad Error",
      "TypeError: Cannot read properties of null (reading 'x').",
    ]);
  });
  it("leaves a plain object as [object Object]", () => {
    expect(text("console.log(`${{ a: 1 }}`);")).toEqual(["[object Object]"]);
  });
});
