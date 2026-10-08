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

describe("array methods that take a function", () => {
  it("map, filter and reduce give the results JavaScript gives", () => {
    expect(
      output(
        "const xs = [1, 2, 3, 4];\nconst doubled = xs.map((n) => n * 2);\nconst even = xs.filter((n) => n % 2 === 0);\nconst sum = xs.reduce((total, n) => total + n, 0);\nconsole.log(doubled, even, sum, xs);",
      ),
    ).toEqual(["[2, 4, 6, 8] [2, 4] 10 [1, 2, 3, 4]"]);
  });
  it("runs the callback as an ordinary call, once per entry, on the stack", () => {
    const steps = run("const xs = [5, 6];\nxs.map((n, i) => n + i);").steps;
    const calls = steps.filter((s) => s.event.type === "function-call");
    expect(calls).toHaveLength(2);
    expect(calls[0].state.stack).toHaveLength(2);
    expect(
      calls.map(
        (s) => s.event.type === "function-call" && s.event.args.slice(0, 2),
      ),
    ).toEqual([
      [5, 0],
      [6, 1],
    ]);
  });
  it("builds the new array entry by entry, in a new box", () => {
    const steps = run(
      "const xs = [1, 2];\nconst ys = xs.map((n) => n * 10);",
    ).steps;
    const writes = steps
      .filter((s) => s.event.type === "property-write")
      .map((s) => s.event);
    expect(writes).toMatchObject([
      { objectId: "#2", key: "0", value: 10 },
      { objectId: "#2", key: "1", value: 20 },
    ]);
  });
  it("forEach returns nothing; find, some and every stop as early as they can", () => {
    const code =
      "const xs = [1, 2, 3];\nlet seen = 0;\nxs.forEach((n) => {\n  seen += n;\n});\nlet calls = 0;\nconst found = xs.find((n) => {\n  calls++;\n  return n === 2;\n});\nconsole.log(seen, found, calls, xs.some((n) => n > 2), xs.every((n) => n > 1), xs.find((n) => n > 9));";
    expect(output(code)).toEqual(["6 2 2 true false undefined"]);
  });
  it("reduce without a start value begins with the first entry", () => {
    expect(output("console.log([3, 4, 5].reduce((a, b) => a * b));")).toEqual([
      "60",
    ]);
    expect(interpret("[].reduce((a, b) => a + b);").error?.message).toMatch(
      /empty array with no initial value/,
    );
  });
  it("accepts a declared function, and refuses what is not a function", () => {
    expect(
      output(
        "function big(n) {\n  return n > 1;\n}\nconsole.log([1, 2, 3].filter(big));",
      ),
    ).toEqual(["[2, 3]"]);
    expect(interpret("[1].map(5);").error?.message).toMatch(
      /5 is not a function/,
    );
  });
  it("lets a callback close over and change outer variables", () => {
    expect(
      output(
        "let total = 0;\n[1, 2, 3].forEach((n) => {\n  total += n;\n});\nconsole.log(total);",
      ),
    ).toEqual(["6"]);
  });
  it("chains, since each method hands back a reference", () => {
    expect(
      output(
        'console.log([1, 2, 3, 4].filter((n) => n % 2 === 0).map((n) => n * n).join("+"));',
      ),
    ).toEqual(['"4+16"']);
  });
});

describe("callbacks use the initial array length and live entries", () => {
  it.each([
    ["map", "return n;", "[1, 2]"],
    ["flatMap", "return [n, n * 10];", "[1, 10, 2, 20]"],
    ["filter", "return true;", "[1, 2]"],
    ["forEach", "return n;", "undefined"],
    ["some", "return n === 3;", "false"],
    ["every", "return n < 3;", "true"],
    ["find", "return n === 3;", "undefined"],
    ["findIndex", "return n === 3;", "-1"],
  ])(
    "%s ignores entries appended by its callback",
    (method, returned, expected) => {
      expect(
        output(`const xs = [1, 2]; const seen = [];
        const answer = xs.${method}((n, i) => {
          seen.push(n); if (i === 0) xs.push(3); ${returned}
        });
        console.log(answer, seen, xs);`),
      ).toEqual([`${expected} [1, 2] [1, 2, 3]`]);
    },
  );

  it.each([", 0", ""])(
    "reduce ignores appended entries with initial arguments (%s)",
    (initial) => {
      expect(
        output(`const xs = [1, 2];
          const total = xs.reduce((sum, n) => { if (n === 2) xs.push(3); return sum + n; }${initial});
          console.log(total);`),
      ).toEqual(["3"]);
    },
  );

  it("reads an existing entry after an earlier callback changes it", () => {
    expect(
      output(`const xs = [1, 2];
        console.log(xs.map((n, i) => { if (i === 0) xs[1] = 9; return n; }));`),
    ).toEqual(["[1, 9]"]);
  });

  it.each([
    ["forEach", "return n;", "undefined"],
    ["filter", "return true;", "[1]"],
    ["flatMap", "return [n];", "[1]"],
    ["some", "return n === undefined;", "false"],
    ["every", "return n !== undefined;", "true"],
  ])(
    "%s skips entries removed before their visit",
    (method, returned, expected) => {
      expect(
        output(`const xs = [1, 2, 3]; const seen = [];
        const answer = xs.${method}((n, i) => {
          seen.push(n); if (i === 0) xs.length = 1; ${returned}
        });
        console.log(answer, seen);`),
      ).toEqual([`${expected} [1]`]);
    },
  );

  it("reduce skips entries removed before their visit", () => {
    expect(
      output(`const xs = [1, 2, 3]; const seen = [];
        const answer = xs.reduce((sum, n, i) => {
          seen.push(n); if (i === 0) xs.length = 1; return sum + n;
        }, 0);
        console.log(answer, seen);`),
    ).toEqual(["1 [1]"]);
  });

  it.each([
    ["find", "undefined"],
    ["findIndex", "1"],
  ])("%s visits removed entries as undefined", (method, expected) => {
    expect(
      output(`const xs = [1, 2, 3]; const seen = [];
        const answer = xs.${method}((n, i) => {
          seen.push(n); if (i === 0) xs.length = 1; return n === undefined;
        });
        console.log(answer, seen);`),
    ).toEqual([`${expected} [1, undefined]`]);
  });

  it("visits entries put back within the initial length", () => {
    expect(
      output(`const xs = [1, 2, 3]; const seen = [];
        xs.forEach((n, i) => {
          seen.push(n); if (i === 0) { xs.length = 1; xs.push(9); }
        });
        console.log(seen);`),
    ).toEqual(["[1, 9]"]);
  });

  it("explains when truncating during map would produce unsupported holes", () => {
    expect(
      interpret(`const xs = [1, 2, 3];
        xs.map((n, i) => { if (i === 0) xs.length = 1; return n; });`).error
        ?.message,
    ).toEqual(expect.stringMatching(/map.*holes/));
  });

  it("keeps for-of visiting appended entries", () => {
    expect(
      output(`const xs = [1, 2]; const seen = [];
        for (const n of xs) { seen.push(n); if (n === 1) xs.push(3); }
        console.log(seen);`),
    ).toEqual(["[1, 2, 3]"]);
  });
});
