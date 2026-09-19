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

describe("await steps aside and comes back", () => {
  it("keeps JavaScript's order around an await", () => {
    expect(
      output(
        [
          "async function busca(n) {",
          "  const v = await Promise.resolve(n * 2);",
          "  return v + 1;",
          "}",
          "async function main() {",
          '  console.log("a");',
          "  const r = await busca(5);",
          '  console.log("d", r);',
          "}",
          "main();",
          'console.log("b");',
          'Promise.resolve().then(() => console.log("c"));',
        ].join("\n"),
      ),
    ).toEqual(['"a"', '"b"', '"c"', '"d" 11']);
  });
  it("gives back a promise, settled with what the function returns", () => {
    expect(
      output(
        "async function f() {\n  return 7;\n}\nconst p = f();\nconsole.log(p instanceof Promise);\np.then((v) => console.log(v));",
      ),
    ).toEqual(["true", "7"]);
  });
  it("waits for a timer through a promise", () => {
    expect(
      output(
        'async function tardia() {\n  await new Promise((resolve) => setTimeout(resolve, 5));\n  return "fim";\n}\ntardia().then((v) => console.log(v));\nconsole.log("sync");',
      ),
    ).toEqual(['"sync"', '"fim"']);
  });
  it("sends a rejection to the try that is waiting", () => {
    expect(
      output(
        'async function falha() {\n  throw new Error("x");\n}\nasync function main() {\n  try {\n    await falha();\n  } catch (e) {\n    console.log("peguei", e.message);\n  }\n}\nmain();',
      ),
    ).toEqual(['"peguei" "x"']);
  });
  it("awaits a plain value by waiting one turn of the queue", () => {
    expect(
      output(
        'async function f() {\n  console.log("dentro");\n  await 1;\n  console.log("depois do await");\n}\nf();\nconsole.log("fora");',
      ),
    ).toEqual(['"dentro"', '"fora"', '"depois do await"']);
  });
  it("frees the stack while it waits, and brings the frame back", () => {
    const steps = run(
      "async function f() {\n  await Promise.resolve(1);\n  return 2;\n}\nf();",
    ).steps;
    const waiting = steps.find((s) => s.event.type === "await")!;
    // While it waits, the function is not on the stack.
    expect(waiting.state.stack.map((f) => f.name)).toEqual(["global"]);
    const back = steps.find(
      (s, i) => i > steps.indexOf(waiting) && s.state.stack.length > 1,
    );
    expect(back?.state.stack.at(-1)?.name).toBe("f");
  });
  it("works in an arrow and in a method", () => {
    expect(
      output(
        'const f = async () => {\n  const v = await Promise.resolve(1);\n  return v;\n};\nconst o = {\n  async m() {\n    return await Promise.resolve(2);\n  },\n};\nf().then((v) => console.log("arrow", v));\no.m().then((v) => console.log("method", v));',
      ),
    ).toEqual(['"arrow" 1', '"method" 2']);
  });
  it("loops with await inside, one turn at a time", () => {
    expect(
      output(
        "async function soma(xs) {\n  let total = 0;\n  for (const x of xs) {\n    total += await Promise.resolve(x);\n  }\n  return total;\n}\nsoma([1, 2, 3]).then((v) => console.log(v));",
      ),
    ).toEqual(["6"]);
  });
  it("says where await cannot be used", () => {
    expect(failure("const v = await Promise.resolve(1);")).toMatch(/await/);
    expect(
      failure("function f() {\n  return await Promise.resolve(1);\n}"),
    ).toMatch(/await/);
  });
  it("shows the wait as a step of its own", () => {
    const waits = events(
      "async function f() {\n  await Promise.resolve(1);\n}\nf();",
    ).filter((e) => e.type === "await");
    expect(waits).toHaveLength(1);
    expect(waits[0]).toMatchObject({ name: "f" });
  });
});
