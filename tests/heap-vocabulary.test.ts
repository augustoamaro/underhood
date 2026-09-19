import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";
import { formatValue } from "../src/trace/events";
import { lineSubstitutions } from "../src/trace/substitution";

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

describe("sort and reverse: the box itself changes", () => {
  it("sorts as text when no comparison is given, as JavaScript does", () => {
    expect(
      output("const xs = [10, 9, 1, 2];\nxs.sort();\nconsole.log(xs);"),
    ).toEqual(["[1, 10, 2, 9]"]);
    expect(
      output("const xs = [3, undefined, 1];\nxs.sort();\nconsole.log(xs);"),
    ).toEqual(["[1, 3, undefined]"]);
    expect(
      output(
        'const xs = [3, null, "m", 1, "o"];\nxs.sort();\nconsole.log(xs);',
      ),
    ).toEqual(['[1, 3, "m", null, "o"]']);
  });
  it("sorts with a comparison, in place, and returns the same box", () => {
    expect(
      output(
        "const xs = [3, 1, 2];\nconst ys = xs.sort((a, b) => a - b);\nconsole.log(xs, ys === xs);",
      ),
    ).toEqual(["[1, 2, 3] true"]);
    expect(
      output(
        'const names = ["bia", "Ana", "caio"];\nnames.sort((a, b) => a.localeCompare(b));\nconsole.log(names.join());',
      ),
    ).toEqual(['"Ana,bia,caio"']);
  });
  it("calls the comparison as an ordinary function, on the stack", () => {
    const calls = events(
      "const xs = [2, 1];\nxs.sort((a, b) => a - b);",
    ).filter((e) => e.type === "function-call");
    expect(calls.length).toBeGreaterThan(0);
  });
  it("keeps equal entries in their order (a stable sort)", () => {
    expect(
      output(
        'const ps = [{ n: "a", k: 1 }, { n: "b", k: 0 }, { n: "c", k: 1 }, { n: "d", k: 0 }];\nps.sort((x, y) => x.k - y.k);\nconsole.log(ps.map((p) => p.n).join(""));',
      ),
    ).toEqual(['"bdac"']);
  });
  it("writes only the entries that move", () => {
    const writes = (code: string) =>
      events(code).filter((e) => e.type === "property-write").length;
    expect(writes("const xs = [1, 2, 3];\nxs.sort((a, b) => a - b);")).toBe(0);
    expect(writes("const xs = [2, 1, 3];\nxs.sort((a, b) => a - b);")).toBe(2);
    expect(writes("const xs = [1, 2, 3];\nxs.reverse();")).toBe(2);
  });
  it("reverses in place and returns the same box", () => {
    expect(
      output(
        "const xs = [1, 2, 3];\nconst ys = xs.reverse();\nconsole.log(xs, ys === xs);",
      ),
    ).toEqual(["[3, 2, 1] true"]);
  });
  it("refuses a comparison that is not a function", () => {
    expect(failure("[1, 2].sort(5);")).toMatch(
      /comparison function must be either a function or undefined/,
    );
  });
});

describe("splice, and the rest of the array vocabulary", () => {
  it("removes entries and returns them in a new array", () => {
    expect(
      output(
        "const xs = [1, 2, 3, 4];\nconst out = xs.splice(1, 2);\nconsole.log(xs, out);",
      ),
    ).toEqual(["[1, 4] [2, 3]"]);
    expect(
      output("const xs = [1, 2, 3];\nconsole.log(xs.splice(1), xs);"),
    ).toEqual(["[2, 3] [1]"]);
  });
  it("inserts and replaces, counting from the end when negative", () => {
    expect(
      output("const xs = [1, 4];\nxs.splice(1, 0, 2, 3);\nconsole.log(xs);"),
    ).toEqual(["[1, 2, 3, 4]"]);
    expect(
      output(
        "const xs = [1, 2, 3, 4];\nxs.splice(-1, 1, 9);\nconsole.log(xs);",
      ),
    ).toEqual(["[1, 2, 3, 9]"]);
  });
  it("moves each later entry down one place, from where it really was", () => {
    const moved = events("const xs = [1, 2, 3, 4];\nxs.splice(1, 1);").filter(
      (e) => e.type === "property-write" || e.type === "property-delete",
    );
    expect(moved).toMatchObject([
      { type: "property-write", key: "1", value: 3, source: { key: "2" } },
      { type: "property-write", key: "2", value: 4, source: { key: "3" } },
      { type: "property-delete", key: "3" },
    ]);
  });
  it("finds an index, reads from the end, and searches backwards", () => {
    expect(
      output(
        "const xs = [5, 8, 13];\nconsole.log(xs.findIndex((x) => x > 6), xs.findIndex((x) => x > 99));",
      ),
    ).toEqual(["1 -1"]);
    expect(
      output(
        'const xs = [1, 2, 3];\nconsole.log(xs.at(0), xs.at(-1), xs.at(5), "abc".at(-1));',
      ),
    ).toEqual(['1 3 undefined "c"']);
    expect(
      output(
        'console.log([1, 2, 1].lastIndexOf(1), [1].lastIndexOf(7), "banana".lastIndexOf("a"));',
      ),
    ).toEqual(["2 -1 5"]);
  });
  it("flattens one level, or as many as asked", () => {
    expect(output("console.log([[1], [2, 3]].flat());")).toEqual(["[1, 2, 3]"]);
    expect(
      output(
        "const xs = [1, [2, [3, [4]]]];\nconsole.log(xs.flat().length, xs.flat(Infinity).length);",
      ),
    ).toEqual(["3 4"]);
  });
  it("builds arrays with Array.from", () => {
    expect(
      output(
        'console.log(Array.from("abc"), Array.from([1, 2]), Array.from({ length: 3 }, (_, i) => i * 2));',
      ),
    ).toEqual(['["a", "b", "c"] [1, 2] [0, 2, 4]']);
    expect(
      output("const a = [1];\nconst b = Array.from(a);\nconsole.log(a === b);"),
    ).toEqual(["false"]);
  });
  it("shortens an array by writing its length", () => {
    const code = "const xs = [1, 2, 3];\nxs.length = 1;\nconsole.log(xs);";
    expect(output(code)).toEqual(["[1]"]);
    expect(
      events(code).filter((e) => e.type === "property-delete"),
    ).toHaveLength(2);
    expect(failure("const xs = [1];\nxs.length = 5;")).toMatch(/holes/);
  });
  it("keeps every new array within the entry budget", () => {
    expect(
      failure(
        "const a = [];\nfor (let i = 0; i < 60; i++) a.push(i);\nconst b = a.concat(a);",
      ),
    ).toMatch(/more than 100 entries/);
  });
});

describe("objects: entries, keys, delete and in", () => {
  it("lists keys in JavaScript's order: whole numbers first, then the rest", () => {
    expect(
      output(
        'const o = { b: 1, 2: "x", a: 3, 1: "y" };\nconsole.log(Object.keys(o));',
      ),
    ).toEqual(['["1", "2", "b", "a"]']);
    expect(
      output(
        "const o = { b: 1 };\no[5] = 2;\no.a = 3;\no[0] = 4;\nconsole.log(Object.keys(o));",
      ),
    ).toEqual(['["0", "5", "b", "a"]']);
  });
  it("gives key/value pairs with Object.entries", () => {
    expect(
      output(
        'const o = { a: 1, b: "x" };\nconsole.log(Object.entries(o).length, Object.entries(o)[1][0], Object.entries(["x"])[0][0]);',
      ),
    ).toEqual(['2 "b" "0"']);
  });
  it("takes each pair apart in for…of", () => {
    expect(
      output(
        'const o = { a: 1, b: 2 };\nlet out = "";\nfor (const [k, v] of Object.entries(o)) {\n  out += k + v;\n}\nconsole.log(out);',
      ),
    ).toEqual(['"a1b2"']);
    expect(
      output(
        "let sum = 0;\nfor (const { n } of [{ n: 1 }, { n: 2 }]) {\n  sum += n;\n}\nconsole.log(sum);",
      ),
    ).toEqual(["3"]);
  });
  it("keeps the array a loop walks, even when no variable points to it", () => {
    expect(
      output("for (const p of [{ n: 1 }, { n: 2 }]) {\n  console.log(p.n);\n}"),
    ).toEqual(["1", "2"]);
  });
  it("walks the keys with for…in", () => {
    expect(
      output(
        "const o = { b: 1, a: 2 };\nfor (const k in o) {\n  console.log(k, o[k]);\n}",
      ),
    ).toEqual(['"b" 1', '"a" 2']);
    expect(output('for (const i in ["x", "y"]) console.log(i);')).toEqual([
      '"0"',
      '"1"',
    ]);
    expect(
      events("for (const k in { a: 1 }) {}").some(
        (e) => "loopKind" in e && e.loopKind === "for-in",
      ),
    ).toBe(true);
  });
  it("skips a key deleted before its turn", () => {
    expect(
      output(
        "const o = { a: 1, b: 2 };\nfor (const k in o) {\n  delete o.b;\n  console.log(k);\n}",
      ),
    ).toEqual(['"a"']);
  });
  it("deletes a property from an object", () => {
    const code =
      "const o = { a: 1, b: 2 };\nconsole.log(delete o.a, o, delete o.zzz);";
    expect(output(code)).toEqual(["true {b: 2} true"]);
    expect(
      events(code).filter((e) => e.type === "property-delete"),
    ).toMatchObject([{ key: "a", objectType: "object", previousValue: 1 }]);
  });
  it("will not punch a hole in an array, and deletes only properties", () => {
    expect(failure("const xs = [1, 2];\ndelete xs[0];")).toMatch(/hole/);
    expect(failure("let x = 1;\ndelete x;")).toMatch(/delete/);
  });
  it("asks whether a key is there with in, inherited names included", () => {
    expect(
      output(
        'const o = { a: undefined };\nconsole.log("a" in o, "b" in o, 0 in ["x"], "length" in [], "toString" in o);',
      ),
    ).toEqual(["true false true true true"]);
    expect(failure('"a" in "abc";')).toMatch(/Cannot use 'in' operator/);
  });
});

describe("optional chaining", () => {
  it("stops at null or undefined and gives undefined", () => {
    expect(
      output(
        'const user = { address: { city: "Rio" } };\nconst nobody = null;\nconsole.log(user?.address?.city, nobody?.address.city, user.phone?.number, nobody?.["x"]);',
      ),
    ).toEqual(['"Rio" undefined undefined undefined']);
  });
  it("shows where the chain stopped", () => {
    expect(
      events("const nobody = null;\nconst c = nobody?.address.city;").find(
        (e) => e.type === "evaluate",
      ),
    ).toMatchObject({
      expression: "nobody?.address.city",
      resolved: "null?.address.city",
      value: undefined,
    });
  });
  it("ends the chain at parentheses, as JavaScript does", () => {
    expect(failure("const nobody = null;\n(nobody?.address).city;")).toMatch(
      /Cannot read properties of undefined \(reading 'city'\)/,
    );
  });
  it("calls through ?. and ?.()", () => {
    expect(
      output(
        "const xs = [1];\nconst none = undefined;\nconsole.log(xs?.includes(1), none?.includes(1));",
      ),
    ).toEqual(["true undefined"]);
    expect(
      output("const f = null;\nconst g = () => 7;\nconsole.log(f?.(), g?.());"),
    ).toEqual(["undefined 7"]);
  });
  it("evaluates each part once", () => {
    expect(
      output(
        "let n = 0;\nconst next = () => {\n  n++;\n  return { v: n };\n};\nconsole.log(next()?.v, n);",
      ),
    ).toEqual(["1 1"]);
  });
});

describe("calling a function kept in an array or object", () => {
  it("calls an entry, with the box as this", () => {
    expect(
      output("const fs = [() => 1, () => 2];\nconsole.log(fs[1]());"),
    ).toEqual(["2"]);
    expect(
      output(
        'const actions = { greet: (name) => "hi " + name };\nconst which = "greet";\nconsole.log(actions[which]("Ana"));',
      ),
    ).toEqual(['"hi Ana"']);
    expect(
      output(
        "const list = [function () {\n  return this === list;\n}];\nconsole.log(list[0]());",
      ),
    ).toEqual(["true"]);
  });
  it("says so when the entry is not a function", () => {
    expect(failure("const xs = [1];\nxs[0]();")).toMatch(
      /xs\[0\] is not a function/,
    );
    expect(failure('console["log"](1);')).toMatch(/console/);
  });
});

describe("numbers and truthiness", () => {
  it("converts with isNaN and Boolean", () => {
    expect(
      output(
        'console.log(isNaN("x"), isNaN("12"), Boolean(0), Boolean([]), Boolean(""), Boolean("0"));',
      ),
    ).toEqual(["true false false true false true"]);
  });
  it("answers questions with Number.*", () => {
    expect(
      output(
        'console.log(Number.isInteger(5), Number.isInteger("5"), Number.isInteger(5.5), Number.isNaN("x"), Number.isFinite(1 / 0), Number.parseInt("7px"));',
      ),
    ).toEqual(["true false false false false 7"]);
    expect(output("console.log(Number.MAX_SAFE_INTEGER);")).toEqual([
      "9007199254740991",
    ]);
  });
  it("says what is missing, not that Number must be declared", () => {
    expect(failure("Number.foo(1);")).toMatch(
      /Number\.foo\(\) is not available yet/,
    );
    expect(failure("const f = Number;")).toMatch(
      /Number is not available in the visualizer yet/,
    );
  });
});

describe("JSON", () => {
  it("turns a value into JSON text", () => {
    expect(
      output(
        'const o = { name: "Ana", tags: ["a", "b"], say() {\n  return 1;\n}, none: undefined };\nconsole.log(JSON.stringify(o));',
      ),
    ).toEqual([formatValue('{"name":"Ana","tags":["a","b"]}')]);
    expect(
      output(
        "console.log(JSON.stringify([undefined, () => 1, NaN]), JSON.stringify([1], null, 2));",
      ),
    ).toEqual([
      `${formatValue("[null,null,null]")} ${formatValue("[\n  1\n]")}`,
    ]);
  });
  it("refuses a box that contains itself, and the program can catch that", () => {
    expect(failure("const o = {};\no.self = o;\nJSON.stringify(o);")).toMatch(
      /circular/,
    );
    expect(
      output(
        'const o = {};\no.self = o;\ntry {\n  JSON.stringify(o);\n} catch (e) {\n  console.log("caught");\n}',
      ),
    ).toEqual(['"caught"']);
  });
  it("reads JSON text into new boxes in the heap", () => {
    const trace = run(
      'const data = JSON.parse(\'{"a": [1, 2], "b": {"c": true}}\');\nconsole.log(data.a[1], data.b.c, JSON.parse("5") + 1);',
    );
    expect(trace.steps.at(-1)!.state.heap).toHaveLength(3);
    expect(output('console.log(JSON.parse("5") + 1);')).toEqual(["6"]);
    expect(
      output(
        'const data = JSON.parse(\'{"a": [1, 2], "b": {"c": true}}\');\nconsole.log(data.a[1], data.b.c);',
      ),
    ).toEqual(["2 true"]);
  });
  it("lets the program catch text that is not JSON", () => {
    expect(
      output(
        'try {\n  JSON.parse("{oops");\n} catch (e) {\n  console.log("bad");\n}',
      ),
    ).toEqual(['"bad"']);
  });
  it("copies deeply with a round trip", () => {
    expect(
      output(
        "const a = { n: 1 };\nconst b = JSON.parse(JSON.stringify(a));\nb.n = 2;\nconsole.log(a.n, a === b);",
      ),
    ).toEqual(["1 false"]);
  });
});

describe("found in review: limits, cycles and edges", () => {
  // Every level doubles what a naive walk visits: 2^26 entries is minutes of
  // work and gigabytes. The limit has to fire long before that.
  const doubling =
    "let x = [1];\nfor (let i = 0; i < 26; i++) {\n  x = [x, x];\n}\n";
  it("stops flattening and JSON as soon as a limit is passed", () => {
    expect(failure(doubling + "x.flat(Infinity);")).toMatch(
      /more than 100 entries/,
    );
    expect(failure(doubling + "JSON.stringify(x);")).toMatch(/4,096/);
    expect(failure(doubling + "[x, x].sort();")).toMatch(/4,096/);
  });
  it("turns an array that contains itself into text as JavaScript does", () => {
    expect(
      output(
        "const a = [2];\na.push(a);\nconsole.log([a, 1].sort().length, a in {}, String(a));",
      ),
    ).toEqual(['2 false "2,"']);
  });
  it("flattens a box that contains itself when the depth is finite", () => {
    expect(
      output("const a = [1];\na.push(a);\nconsole.log(a.flat().length);"),
    ).toEqual(["3"]);
    expect(failure("const b = [];\nb.push(b);\nb.flat(Infinity);")).toMatch(
      /contains itself/,
    );
  });
  it("spreads arguments into every function it models", () => {
    const code =
      'const xs = [1, 5, 3];\nconsole.log(Math.max(...xs), "abc".at(...[1]), [1, 2].includes(...[2]), Number.parseInt(...["ff", 16]));';
    expect(output(code)).toEqual(['5 "b" true 255']);
    expect(events(code).find((e) => e.type === "evaluate")).toMatchObject({
      resolved: "Math.max(1, 5, 3)",
      operands: [{ label: "xs[0]" }, { label: "xs[1]" }, { label: "xs[2]" }],
    });
  });
  it("keeps a thrown object alive while a finally block runs", () => {
    expect(
      output(
        "try {\n  try {\n    throw { a: 1 };\n  } finally {\n    let z = 1;\n  }\n} catch (e) {\n  console.log(e.a);\n}",
      ),
    ).toEqual(["1"]);
  });
  it("runs a for…in over null or a number zero times", () => {
    expect(
      output(
        'for (const k in null) console.log(k);\nfor (const k in 5) console.log(k);\nconsole.log("done");',
      ),
    ).toEqual(['"done"']);
  });
  it("gives var in for…in and for…of one variable for the whole function", () => {
    expect(output("for (var k in { a: 1, b: 2 }) {}\nconsole.log(k);")).toEqual(
      ['"b"'],
    );
    expect(
      output("for (var [a, b] of [[1, 2], [3, 4]]) {}\nconsole.log(a, b);"),
    ).toEqual(["3 4"]);
    expect(
      output(
        "const fs = [];\nfor (var k in { a: 1, b: 2 }) fs.push(() => k);\nconsole.log(fs[0]());",
      ),
    ).toEqual(['"b"']);
    expect(output("for (var x of [1, 2]) {}\nconsole.log(x);")).toEqual(["2"]);
  });
  it("searches from the index it is given", () => {
    expect(
      output(
        "console.log([1, 2, 1].lastIndexOf(1, 1), [1, 2, 1].indexOf(1, 1), [1, 2, 1].includes(1, 3), [1, 2, 1].indexOf(1, -1), [1, 2, 1].lastIndexOf(1, -2), [1, 2, 1].lastIndexOf(1, undefined));",
      ),
    ).toEqual(["0 2 false 2 0 0"]);
    expect(
      output("console.log([NaN].includes(NaN), [NaN].indexOf(NaN));"),
    ).toEqual(["true -1"]);
  });
  it("reverses by reading both ends before writing them", () => {
    const moves = events("const xs = [1, 2, 3];\nxs.reverse();").filter(
      (e) => e.type === "property-read" || e.type === "property-write",
    );
    expect(moves).toMatchObject([
      { type: "property-read", key: "0", value: 1 },
      { type: "property-read", key: "2", value: 3 },
      { type: "property-write", key: "0", value: 3 },
      { type: "property-write", key: "2", value: 1 },
    ]);
    // Each written value comes from where it was read, never from a slot
    // that already holds something else.
    for (const move of moves)
      if (move.type === "property-write")
        expect(move.source).toMatchObject({ kind: "evaluation" });
  });
  it("sorts the entries it found, and leaves any added on the way", () => {
    expect(
      output(
        "const xs = [3, 1, 2];\nxs.sort((a, b) => {\n  xs.push(0);\n  return a - b;\n});\nconsole.log(xs.slice(0, 3), xs.slice(3).every((v) => v === 0), xs.length > 3);",
      ),
    ).toEqual(["[1, 2, 3] true true"]);
  });
  it("keeps this when an optional member is called in parentheses", () => {
    expect(
      output(
        "const a = { x: 1, f() {\n  return this.x;\n} };\nconst xs = [];\n(xs?.push)(1);\nconsole.log((a?.f)(), xs.length);",
      ),
    ).toEqual(["1 1"]);
  });
  it("never blames the program for a method the visualizer lacks", () => {
    expect(
      failure(
        'try {\n  ({})["toString"]();\n} catch (e) {\n  console.log("caught");\n}',
      ),
    ).toMatch(/plain name/);
    expect(
      output(
        'try {\n  "abc"[0]();\n} catch (e) {\n  console.log("caught");\n}',
      ),
    ).toEqual(['"caught"']);
  });
  it("matches JavaScript on text indices and array-likes", () => {
    expect(output('for (const i in "😀a") console.log(i);')).toEqual([
      '"0"',
      '"1"',
      '"2"',
    ]);
    expect(
      output(
        'console.log(Array.from({}).length, Array.from({ length: "2" }).length);',
      ),
    ).toEqual(["0 2"]);
    expect(failure('prompt?.("hi");')).not.toMatch(/Declare it/);
  });
});

describe("the code line, while a method works", () => {
  it("never shows a call as a value it only read on the way", () => {
    const steps = run(
      "const xs = [1, 2, 3];\nxs.reverse();\nxs.sort();\nconst ys = xs.map((x) => x);",
    ).steps;
    const shown = steps.flatMap((s, i) =>
      s.event.type === "property-read"
        ? lineSubstitutions(steps, i, true).map((x) => x.text)
        : [],
    );
    expect(shown.filter((text) => /^\d$/.test(text))).toEqual([]);
  });
});
