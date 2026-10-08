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
const evaluations = (code: string) =>
  run(code)
    .steps.map((s) => s.event)
    .filter((e) => e.type === "evaluate");
const failure = (code: string) => interpret(code).error?.message;

describe("text answers questions about itself", () => {
  it("reads the length of a string and one of its characters", () => {
    expect(
      output('const s = "abc";\nconsole.log(s.length, s[0], s[9]);'),
    ).toEqual(['3 "a" undefined']);
  });
  it("shows the read as a computation, with the text in place of the name", () => {
    expect(
      evaluations('const s = "abc";\nconst n = s.length;')[0],
    ).toMatchObject({
      expression: "s.length",
      resolved: '"abc".length',
      value: 3,
      operands: [{ label: "s", value: "abc", source: { kind: "memory" } }],
    });
  });
  it("models the everyday string methods", () => {
    expect(
      output(
        [
          'const s = "  Ana Lima ";',
          "console.log(s.trim().toUpperCase());",
          'console.log(s.includes("Lima"), s.indexOf("A"), s.trim().slice(0, 3));',
          'console.log("a-b".replace("-", "+"), "ab".repeat(2), "7".padStart(3, "0"));',
          'console.log("abc".startsWith("ab"), "abc".endsWith("x"), "abc".charAt(1));',
          'console.log("Ana".toLowerCase());',
        ].join("\n"),
      ),
    ).toEqual([
      '"ANA LIMA"',
      'true 2 "Ana"',
      '"a+b" "abab" "007"',
      'true false "b"',
      '"ana"',
    ]);
  });
  it("shows a method call with its values filled in", () => {
    expect(
      evaluations('const s = "ana";\nconst sep = "n";\ns.indexOf(sep);')[0],
    ).toMatchObject({
      expression: "s.indexOf(sep)",
      resolved: '"ana".indexOf("n")',
      value: 1,
    });
  });
  it("splits text into an array that lives in the heap", () => {
    const trace = run('const parts = "a,b,c".split(",");\nconsole.log(parts);');
    expect(trace.steps.at(-1)!.state.heap).toMatchObject([
      { id: "#1", type: "array" },
    ]);
    expect(output('console.log("a,b,c".split(","));')).toEqual([
      '["a", "b", "c"]',
    ]);
  });
  it.each([
    ['"a,b,c".split(",", 2)', '["a", "b"]'],
    ['"a,b,c".split(",", 1)', '["a"]'],
    ['"abc".split("", 0)', "[]"],
    ['"abc".split(undefined, 0)', "[]"],
    ['"abc".split(undefined, 1)', '["abc"]'],
    ['"a,b,c".split(",", undefined)', '["a", "b", "c"]'],
    ['"a,b,c".split(",", null)', "[]"],
    ['"a,b,c".split(",", false)', "[]"],
    ['"a,b,c".split(",", true)', '["a"]'],
    ['"a,b,c".split(",", "2")', '["a", "b"]'],
    ['"a,b,c".split(",", 0/0)', "[]"],
    ['"a,b,c".split(",", 1/0)', "[]"],
    ['"a,b,c".split(",", -1)', '["a", "b", "c"]'],
    ['"a,b,c".split(",", 2.9)', '["a", "b"]'],
    ['"a,b,c".split(",", 4294967296)', "[]"],
    ['"a,b,c".split(",", 4294967297)', '["a"]'],
    ['"a,b,c".split(",", -4294967295)', '["a"]'],
    ['"abc".split("", 2)', '["a", "b"]'],
    ['"a,,b,".split(",", 2)', '["a", ""]'],
    ['"".split(undefined, 0)', "[]"],
    ['"".split(undefined, 1)', '[""]'],
    ['"".split("", 2)', "[]"],
    ['"anullb".split(null, 1)', '["a"]'],
    ['"a,".repeat(301).split(",", 1)', '["a"]'],
  ])("honors split's limit and conversion: %s", (expression, want) => {
    expect(output(`console.log(${expression});`)).toEqual([want]);
  });
  it("walks through a string with for…of, one character at a time", () => {
    expect(
      output(
        'let out = "";\nfor (const c of "abc") {\n  out = c + out;\n}\nconsole.log(out);',
      ),
    ).toEqual(['"cba"']);
  });
  it("formats a number", () => {
    expect(
      output(
        "const n = 3.14159;\nconsole.log(n.toFixed(2), (255).toString());",
      ),
    ).toEqual(['"3.14" "255"']);
  });
  it("names the method it does not know, and what the value is", () => {
    expect(failure('"abc".anchor("x");')).toMatch(
      /\.anchor\(\) is not available yet/,
    );
    expect(failure("const b = true;\nb.foo();")).toMatch(/b is true/);
  });
  it("keeps the size limit for text that grows", () => {
    expect(failure('"ab".repeat(5000);')).toMatch(/Value size limit/);
  });
});

describe("Math and conversions", () => {
  it("computes with Math, in the Expression lab", () => {
    expect(
      output(
        "console.log(Math.floor(2.7), Math.ceil(2.1), Math.round(2.5), Math.abs(-3));\nconsole.log(Math.max(1, 9, 4), Math.min(1, 9, 4), Math.sqrt(16), Math.pow(2, 3), Math.trunc(-2.7));",
      ),
    ).toEqual(["2 3 3 3", "9 1 4 8 -2"]);
    expect(evaluations("const a = 2.7;\nMath.floor(a);")[0]).toMatchObject({
      expression: "Math.floor(a)",
      resolved: "Math.floor(2.7)",
      value: 2,
    });
  });
  it("knows Math.PI, and draws a number between 0 and 1", () => {
    expect(output("console.log(Math.PI > 3.14, Math.PI < 3.15);")).toEqual([
      "true true",
    ]);
    const drawn = evaluations("const r = Math.random();")[0].value as number;
    expect(drawn).toBeGreaterThanOrEqual(0);
    expect(drawn).toBeLessThan(1);
  });
  it("draws the same numbers every time the same program is interpreted", () => {
    const code =
      'const a = Math.random();\nconst b = Math.random();\nconst name = prompt("?");\nconsole.log(a, b, name);';
    const drawn = (inputs: string[]) =>
      interpret(code, { inputs })
        .steps.map((s) => s.event)
        .filter((e) => e.type === "evaluate")
        .map((e) => e.value);
    // Answering a prompt interprets the program again: what came before the
    // question has to be the same story, or the learner's place in it is lost.
    expect(drawn(["Ana"])).toEqual(drawn([]));
    const [a, b] = drawn(["Ana"]);
    expect(a).not.toBe(b);
    expect(
      evaluations("const  a = Math.random();")[0].value,
      "another program draws other numbers",
    ).not.toBe(a);
  });
  it("converts with parseInt, parseFloat and String", () => {
    expect(
      output(
        'console.log(parseInt("42px"), parseInt("101", 2), parseFloat("3.5kg"), String(12) + 1);',
      ),
    ).toEqual(['42 5 3.5 "121"']);
    expect(evaluations('const t = "42px";\nparseInt(t);')[0]).toMatchObject({
      resolved: 'parseInt("42px")',
      value: 42,
    });
  });
  it("lets the program use those names for its own things", () => {
    expect(
      output(
        "function String(x) {\n  return 1;\n}\nconst Math = { floor: (x) => 7 };\nconsole.log(String(5), Math.floor(1));",
      ),
    ).toEqual(["1 7"]);
  });
  it("says what is missing, not that it must be declared", () => {
    expect(failure("Math.cbrt(8);")).toMatch(
      /Math\.cbrt\(\) is not available yet/,
    );
    expect(failure("console.log(JSON);")).toMatch(
      /JSON is not available in the visualizer yet/,
    );
    expect(failure("console.log(JSON);")).not.toMatch(/Declare it/);
    expect(failure("console.log(nope);")).toMatch(/'nope' is not defined/);
  });
  it("never lets a catch hide what the visualizer lacks", () => {
    expect(
      failure('try {\n  JSON.foo("x");\n} catch (e) {\n  console.log(e);\n}'),
    ).toMatch(/JSON\.foo\(\) is not available yet/);
    expect(
      failure("try {\n  Date;\n} catch (e) {\n  console.log(e);\n}"),
    ).toMatch(/Date is not available in the visualizer yet/);
    // A name the program never declared is its own fault, and can be caught.
    expect(
      interpret("try {\n  nope;\n} catch (e) {\n  console.log(1);\n}").error,
    ).toBeUndefined();
  });
});

describe("more of text and numbers", () => {
  it("replaces every occurrence, and trims one side", () => {
    expect(
      output(
        "console.log('a-b-c'.replaceAll('-', '+'), '  x '.trimStart(), ' y  '.trimEnd());",
      ),
    ).toEqual(['"a+b+c" "x " " y"']);
  });
  it("turns letters into codes and back: a Caesar cipher", () => {
    expect(
      output(
        "let out = '';\nfor (const ch of 'abz') {\n  const code = ch.charCodeAt(0) - 97;\n  out += String.fromCharCode(((code + 1) % 26) + 97);\n}\nconsole.log(out, 'A'.codePointAt(0));",
      ),
    ).toEqual(['"bca" 65']);
  });
  it("has the global isFinite, which converts first", () => {
    expect(
      output(
        "console.log(isFinite('5'), isFinite(1 / 0), Number.isFinite('5'));",
      ),
    ).toEqual(["true false false"]);
  });
});
