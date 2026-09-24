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

describe("objects that carry behaviour", () => {
  it("calls a method with this bound to the object before the dot", () => {
    expect(
      output(
        "const counter = {\n  count: 0,\n  add(n) {\n    this.count += n;\n    return this.count;\n  },\n};\ncounter.add(2);\nconsole.log(counter.add(3), counter.count);",
      ),
    ).toEqual(["5 5"]);
  });
  it("shows this in the frame, as a reference to that object", () => {
    const steps = run(
      "const o = {\n  n: 1,\n  get() {\n    return this.n;\n  },\n};\no.get();",
    ).steps;
    const enter = steps.find((s) => s.event.type === "function-enter")!;
    const scope = enter.state.contexts.find((c) => c.kind === "function")!;
    expect(scope.variables).toMatchObject([
      { name: "this", value: { kind: "ref", id: "#1" } },
    ]);
  });
  it("binds this by how the function is called, not where it was written", () => {
    expect(
      output(
        'function who() {\n  return this.name;\n}\nconst a = { name: "A", who: who };\nconst b = { name: "B", who };\nconsole.log(a.who(), b.who());',
      ),
    ).toEqual(['"A" "B"']);
    expect(
      interpret("function f() {\n  return this.x;\n}\nf();").error?.message,
    ).toMatch(/this is undefined/);
  });
  it("lets an arrow function keep the this of the place it was created", () => {
    expect(
      output(
        'const team = {\n  name: "dev",\n  members: ["ana"],\n  list() {\n    return this.members.map((m) => this.name + ":" + m);\n  },\n};\nconsole.log(team.list());',
      ),
    ).toEqual(['["dev:ana"]']);
  });
  it("accepts shorthand properties and computed keys", () => {
    expect(
      output(
        'const name = "Ana";\nconst key = "age";\nconst p = { name, [key]: 30 };\nconsole.log(p);',
      ),
    ).toEqual(['{name: "Ana", age: 30}']);
  });
});

describe("taking things apart and putting them together", () => {
  it("destructures objects and arrays, with defaults and renames", () => {
    expect(
      output(
        'const { name, age = 18, city: town } = { name: "Ana", city: "Rio" };\nconst [first, , third = 9] = [1, 2];\nconsole.log(name, age, town, first, third);',
      ),
    ).toEqual(['"Ana" 18 "Rio" 1 9']);
  });
  it("destructures parameters", () => {
    expect(
      output(
        'function show({ name }, [a, b]) {\n  return name + a + b;\n}\nconsole.log(show({ name: "n" }, [1, 2]));',
      ),
    ).toEqual(['"n12"']);
  });
  it("swaps two entries of an array in one line", () => {
    const code =
      "const xs = [1, 2, 3];\n[xs[0], xs[2]] = [xs[2], xs[0]];\nconsole.log(xs);";
    expect(output(code)).toEqual(["[3, 2, 1]"]);
  });
  it("spreads arrays and objects into new boxes: a copy, one level deep", () => {
    const code =
      "const a = [1, 2];\nconst b = [...a, 3];\nconst o = { x: 1, inner: a };\nconst p = { ...o, y: 2 };\nb[0] = 9;\nconsole.log(a, b, p, p.inner === a);";
    expect(output(code)).toEqual([
      "[1, 2] [9, 2, 3] {x: 1, inner: [1, 2], y: 2} true",
    ]);
  });
  it("spreads into a call, and collects the rest", () => {
    expect(
      output(
        "function sum(first, ...others) {\n  return others.reduce((t, n) => t + n, first);\n}\nconst [head, ...tail] = [1, 2, 3];\nconsole.log(sum(...tail, 10), head, tail);",
      ),
    ).toEqual(["15 1 [2, 3]"]);
  });
  it("explains destructuring something that is not there", () => {
    expect(interpret("const { a } = null;").error?.message).toMatch(
      /Cannot destructure/,
    );
  });
});

describe("the console prints what is inside, as console.log does", () => {
  it("shows nested arrays and objects by their contents", () => {
    expect(
      output(
        "const m = [[1, 2], [3, 4]];\nconsole.log(m, { a: 1, b: [2], c: { d: 'x' } });",
      ),
    ).toEqual(['[[1, 2], [3, 4]] {a: 1, b: [2], c: {d: "x"}}']);
  });
  it("names instances inside, as the top level does", () => {
    expect(
      output(
        "class P {\n  constructor(x) {\n    this.x = x;\n  }\n}\nconsole.log([new P(1)]);",
      ),
    ).toEqual(["[P {x: 1}]"]);
  });
  it("marks a box met again inside itself, instead of looping", () => {
    expect(output("const a = [1];\na.push(a);\nconsole.log(a);")).toEqual([
      "[1, [Circular]]",
    ]);
  });
  it("stops five levels down", () => {
    expect(
      output(
        "console.log([[[[[[1]]]]]], { a: { b: { c: { d: { e: { f: 1 } } } } } });",
      ),
    ).toEqual(["[[[[[[…]]]]]] {a: {b: {c: {d: {e: {…}}}}}}"]);
  });
  it("keeps what was printed when the box changes later", () => {
    expect(
      output("const o = { list: [1] };\nconsole.log(o);\no.list.push(2);"),
    ).toEqual(["{list: [1]}"]);
  });
});

describe("asking whether a key is the object's own", () => {
  it("answers with hasOwnProperty and Object.hasOwn, arrays included", () => {
    expect(
      output(
        "const o = { a: 1 };\nconsole.log(o.hasOwnProperty('a'), o.hasOwnProperty('b'), Object.hasOwn(o, 'a'), [5].hasOwnProperty(0));",
      ),
    ).toEqual(["true false true true"]);
  });
  it("does not count a method its class gives it", () => {
    expect(
      output(
        "class P {\n  constructor() {\n    this.x = 1;\n  }\n  hi() {\n    return 1;\n  }\n}\nconst p = new P();\nconsole.log(p.hasOwnProperty('x'), p.hasOwnProperty('hi'));",
      ),
    ).toEqual(["true false"]);
  });
});
