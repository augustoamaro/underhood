import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { getTransfers } from "../src/animation/animationController";

const inputProgram = `const valorInicial = Number(prompt("Digite o valor inicial: "));
const valorFinal = Number(prompt("Digite o valor final: "));
const incremento = Number(prompt("Digite o incremento"));
let i: number = valorInicial;
while (i <= valorFinal) {
  console.log(i);
  i += incremento;
}`;
const accumulatorProgram = [
  "let i: number = 6;",
  "let acumulador: number = 0;",
  "while (i <= 100) {",
  "  console.log(`${acumulador} + ${i} = ${acumulador + i}`);",
  "  acumulador = acumulador + i;",
  "  i += 2;",
  "}",
  "console.log(`Resultado final: ${acumulador}`);",
].join("\n");

describe("recorded program input", () => {
  it("routes responses from the input panel through conversion into memory", () => {
    const trace = interpret('const n=Number(prompt("n"));', { inputs: ["12"] });
    const conversion = trace.steps.find((s) => s.event.type === "evaluate")!;
    expect(conversion.event).toMatchObject({
      resolved: 'Number("12")',
      value: 12,
    });
    expect(getTransfers(conversion.event, conversion.state)[0]).toMatchObject({
      from: "input-value-input-0",
      to: "operand-0",
      value: "12",
    });
    const declaration = trace.steps.find((s) => s.event.type === "declare")!;
    expect(getTransfers(declaration.event, declaration.state)[0]).toMatchObject(
      { fromArea: "evaluation", to: "memory-global:n", value: 12 },
    );
  });
  it("suspends at the first unanswered prompt without treating it as an error", () => {
    const trace = interpret(inputProgram);
    expect(trace.error).toBeUndefined();
    expect(trace.pendingInput).toMatchObject({
      index: 0,
      message: "Digite o valor inicial: ",
      line: 1,
    });
    expect(trace.steps.at(-1)?.event.type).toBe("input-request");
    expect(trace.steps.at(-1)?.state.contexts[0].variables).toEqual([]);
  });
  it("preserves the trace prefix, pauses at each prompt, then executes the exact program", () => {
    const first = interpret(inputProgram);
    const second = interpret(inputProgram, { inputs: ["2"] });
    expect(second.error).toBeUndefined();
    expect(second.steps.slice(0, first.steps.length)).toEqual(first.steps);
    expect(second.pendingInput).toMatchObject({
      index: 1,
      message: "Digite o valor final: ",
    });
    const third = interpret(inputProgram, { inputs: ["2", "8"] });
    expect(third.pendingInput?.index).toBe(2);
    const done = interpret(inputProgram, { inputs: ["2", "8", "2"] });
    expect(done.error).toBeUndefined();
    expect(done.pendingInput).toBeUndefined();
    expect(done.steps.at(-1)?.state.console.map((e) => e.values)).toEqual([
      [2],
      [4],
      [6],
      [8],
    ]);
    expect(
      done.steps
        .filter((s) => s.event.type === "input-response")
        .map((s) => s.event),
    ).toMatchObject([{ value: "2" }, { value: "8" }, { value: "2" }]);
  });
  it("distinguishes cancel, empty text, defaults and invalid numbers", () => {
    const code = 'console.log(Number(prompt("value", "10")));';
    expect(interpret(code).pendingInput?.defaultValue).toBe("10");
    for (const input of [null, "", "  "]) {
      expect(
        interpret(code, { inputs: [input] }).steps.at(-1)?.state.console[0]
          .values,
      ).toEqual([0]);
    }
    expect(
      interpret(code, { inputs: ["nope"] }).steps.at(-1)?.state.console[0]
        .values[0],
    ).toBeNaN();
    expect(
      interpret(
        'console.log(Number(), Number(undefined), Number(true), Number("0x10"));',
      ).steps.at(-1)?.state.console[0].values,
    ).toEqual([0, NaN, 1, 16]);
  });
  it("suspends inside function/block scopes without adding false scope-exit events", () => {
    const code =
      'function read() { let x=1; if (true) { let y=2; return prompt("next"); } } console.log(read());';
    const first = interpret(code);
    expect(first.steps.at(-1)?.event.type).toBe("input-request");
    const resumed = interpret(code, { inputs: ["ok"] });
    expect(resumed.steps.slice(0, first.steps.length)).toEqual(first.steps);
    expect(resumed.steps.at(-1)?.state.console[0].values).toEqual(["ok"]);
  });
  it("uses only reached inputs, preserves shadowing, and keeps host access forbidden", () => {
    const trace = interpret(
      'if (false) prompt("skip"); console.log(prompt("take"));',
      { inputs: ["yes"] },
    );
    expect(trace.steps.at(-1)?.state.console[0].values).toEqual(["yes"]);
    expect(
      interpret(
        "function Number(n) { return n+1; } console.log(Number(3));",
      ).steps.at(-1)?.state.console[0].values,
    ).toEqual([4]);
    expect(interpret('let prompt=1; prompt("x");').error?.message).toBeTruthy();
    for (const code of [
      'window.prompt("x")',
      'Number.constructor("return 1")()',
      "new Number(3)",
      "console.log(String.raw`x`);",
    ])
      expect(interpret(code).error).toBeDefined();
    expect(
      interpret('prompt("x")', { inputs: ["x".repeat(4097)] }).error?.message,
    ).toMatch(/size limit/i);
  });
});

describe("template strings", () => {
  it("routes each interpolation from its memory or computed-value source", () => {
    const trace = interpret("let n=2; console.log(`${n} + 1 = ${n+1}`);");
    const step = trace.steps.find((s) => s.event.type === "interpolate")!;
    expect(getTransfers(step.event, step.state)).toMatchObject([
      { from: "memory-global:n", to: "operand-0", value: 2 },
      { from: "evaluated-operand-1", to: "operand-1", value: 3 },
    ]);
  });
  it("runs the complete accumulator example from the screenshot", () => {
    const trace = interpret(accumulatorProgram);
    expect(trace.error).toBeUndefined();
    const output = trace.steps.at(-1)!.state.console.map((e) => e.values[0]);
    expect(output).toHaveLength(49);
    expect(output[0]).toBe("0 + 6 = 6");
    expect(output.at(-1)).toBe("Resultado final: 2544");
  });
  it("evaluates interpolations in order, converts primitive text, and preserves escapes", () => {
    const trace = interpret(
      "let n=1; console.log(`line\\n${n++}:${n}:${null}:${undefined}:${true}`);",
    );
    expect(trace.error).toBeUndefined();
    expect(trace.steps.at(-1)?.state.console[0].values).toEqual([
      "line\n1:2:null:undefined:true",
    ]);
    expect(
      trace.steps.find((s) => s.event.type === "interpolate")?.event,
    ).toMatchObject({
      value: "line\n1:2:null:undefined:true",
      segments: ["line\n", ":", ":", ":", ":", ""],
    });
  });
  it("bounds the expanded result and rejects tagged templates", () => {
    expect(
      interpret('let s="' + "x".repeat(2500) + '"; console.log(`${s}${s}`);')
        .error?.message,
    ).toMatch(/size limit/i);
    expect(interpret("function tag() {} tag`x`;").error?.message).toMatch(
      /not supported/i,
    );
  });
});

describe("confirm and alert wait like prompt", () => {
  const withInputs = (code: string, inputs: (string | null)[]) =>
    interpret(code, { inputs });
  it("asks a yes-or-no question: OK is true, Cancel is false", () => {
    const code = "const sure = confirm('Delete it?');\nconsole.log(sure);";
    const waiting = withInputs(code, []);
    expect(waiting.pendingInput).toMatchObject({
      kind: "confirm",
      message: "Delete it?",
    });
    const log = (inputs: (string | null)[]) =>
      withInputs(code, inputs).steps.at(-1)!.state.console[0].values[0];
    expect(log([""])).toBe(true);
    expect(log([null])).toBe(false);
  });
  it("shows a message, waits for OK, and gives undefined", () => {
    const code = "const r = alert('Hello');\nconsole.log('after', r);";
    const waiting = withInputs(code, []);
    expect(waiting.pendingInput).toMatchObject({
      kind: "alert",
      message: "Hello",
    });
    expect(waiting.steps.at(-1)!.state.console).toEqual([]);
    const done = withInputs(code, [""]);
    expect(done.steps.at(-1)!.state.console[0].values).toEqual([
      "after",
      undefined,
    ]);
  });
  it("records each question with its kind, in order with prompt", () => {
    const state = withInputs(
      "const n = prompt('Name?');\nconst ok = confirm('Sure?');\nalert('Bye');",
      ["Ana", "", ""],
    ).steps.at(-1)!.state;
    expect(state.inputs.map((i) => [i.kind ?? "prompt", i.value])).toEqual([
      ["prompt", "Ana"],
      ["confirm", ""],
      ["alert", ""],
    ]);
  });
});
