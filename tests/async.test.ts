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

describe("the event loop, in the order JavaScript uses", () => {
  it("finishes the program first, then microtasks, then timers", () => {
    expect(
      output(
        [
          'console.log("um");',
          'setTimeout(() => console.log("quatro"), 0);',
          'Promise.resolve(1).then((v) => console.log("dois", v));',
          'Promise.all([Promise.resolve("a"), 2]).then((vs) => console.log("tres", vs));',
          'console.log("um e meio");',
        ].join("\n"),
      ),
    ).toEqual([
      '"um"',
      '"um e meio"',
      '"dois" 1',
      '"tres" ["a", 2]',
      '"quatro"',
    ]);
  });
  it("moves the clock only when nothing is left to run", () => {
    const code =
      'setTimeout(() => console.log("depois", 20), 20);\nsetTimeout(() => console.log("antes", 5), 5);\nconsole.log("agora");';
    expect(output(code)).toEqual(['"agora"', '"antes" 5', '"depois" 20']);
    const state = last(code);
    expect(state.clock.now).toBe(20);
    expect(state.clock.timers).toEqual([]);
  });
  it("keeps what is waiting in the state, so a card can show it", () => {
    const steps = run(
      'setTimeout(() => console.log("x"), 500);\nconsole.log("agora");',
    ).steps;
    const waiting = steps.find((s) => s.state.clock.timers.length)!;
    expect(waiting.state.clock).toMatchObject({
      now: 0,
      timers: [{ due: 500 }],
    });
    expect(steps.at(-1)!.state.clock.now).toBe(500);
  });
  it("runs a timer set inside a timer after the ones already waiting", () => {
    expect(
      output(
        'setTimeout(() => {\n  console.log("a");\n  setTimeout(() => console.log("c"), 0);\n}, 0);\nsetTimeout(() => console.log("b"), 0);',
      ),
    ).toEqual(['"a"', '"b"', '"c"']);
  });
  it("forgets a timer that was cleared", () => {
    expect(
      output(
        'const id = setTimeout(() => console.log("nunca"), 5);\nclearTimeout(id);\nsetTimeout(() => console.log("sim"), 10);',
      ),
    ).toEqual(['"sim"']);
  });
});

describe("a promise is a box that settles", () => {
  it("shows its state in the heap, and settles once", () => {
    const state = last(
      "const p = new Promise((resolve) => {\n  resolve(42);\n});\np.then((v) => console.log(v));",
    );
    const promise = state.heap.find((o) => o.className === "Promise")!;
    expect(promise.entries).toEqual([
      { key: "estado", value: "fulfilled" },
      { key: "valor", value: 42 },
    ]);
  });
  it("runs the function it was given at once, and the reactions later", () => {
    expect(
      output(
        'console.log("antes");\nnew Promise((resolve) => {\n  console.log("dentro");\n  resolve(1);\n}).then(() => console.log("depois"));\nconsole.log("fim");',
      ),
    ).toEqual(['"antes"', '"dentro"', '"fim"', '"depois"']);
  });
  it("chains, passing what each reaction returns", () => {
    expect(
      output(
        "Promise.resolve(2)\n  .then((v) => v * 3)\n  .then((v) => console.log(v));",
      ),
    ).toEqual(["6"]);
  });
  it("waits for a promise a reaction returns", () => {
    expect(
      output(
        'Promise.resolve(1)\n  .then(() => new Promise((res) => setTimeout(() => res("tarde"), 5)))\n  .then((v) => console.log(v));\nconsole.log("agora");',
      ),
    ).toEqual(['"agora"', '"tarde"']);
  });
  it("sends a rejection to catch, skipping the reactions in between", () => {
    expect(
      output(
        'Promise.reject(new Error("falhou"))\n  .then(() => console.log("nunca"))\n  .catch((e) => console.log("peguei", e.message))\n  .finally(() => console.log("sempre"));',
      ),
    ).toEqual(['"peguei" "falhou"', '"sempre"']);
  });
  it("reports a rejection nobody handles, as a browser does", () => {
    expect(failure('Promise.reject(new Error("solta"));')).toMatch(
      /Uncaught \(in promise\) Error: solta/,
    );
    expect(failure('Promise.reject("x").catch(() => {});')).toBeUndefined();
  });
  it("answers instanceof Promise", () => {
    expect(
      output(
        "const p = Promise.resolve(1);\nconsole.log(p instanceof Promise, typeof p);",
      ),
    ).toEqual(['true "object"']);
  });
});

describe("what async still refuses", () => {
  it("names generators and for await", () => {
    expect(failure("function* g() {\n  yield 1;\n}")).toMatch(/generators/);
    expect(
      failure("async function f(xs) {\n  for await (const x of xs) {\n  }\n}"),
    ).toMatch(/for await/);
  });
});

describe("finally preserves the promise outcome after cleanup", () => {
  it.each([
    ["resolve", "() => 77", '"ok" "original"'],
    ["resolve", "() => {}", '"ok" "original"'],
    ["reject", "() => 77", '"error" "original"'],
    ["reject", "() => {}", '"error" "original"'],
    ["resolve", "() => Promise.resolve(77)", '"ok" "original"'],
    ["reject", "() => Promise.resolve(77)", '"error" "original"'],
  ])("keeps %s after cleanup %s", (method, cleanup, expected) => {
    expect(
      output(`Promise.${method}("original").finally(${cleanup}).then(
        value => console.log("ok", value),
        reason => console.log("error", reason)
      );`),
    ).toEqual([expected]);
  });

  it.each(["resolve", "reject"])(
    "calls cleanup without the original %s argument",
    (method) => {
      expect(
        output(`Promise.${method}(2).finally(value => console.log(value))
          .then(value => console.log("ok", value), reason => console.log("error", reason));`),
      ).toEqual(["undefined", method === "resolve" ? '"ok" 2' : '"error" 2']);
    },
  );

  it.each(["resolve", "reject"])(
    "waits for delayed cleanup before forwarding %s",
    (method) => {
      const trace =
        run(`Promise.${method}(2).finally(() => new Promise(resolve => {
        setTimeout(() => { console.log("cleanup"); resolve(77); }, 10);
      })).then(value => console.log("ok", value), reason => console.log("error", reason));`);
      expect(trace.steps.at(-1)!.state.console.map((e) => e.values)).toEqual([
        ["cleanup"],
        [method === "resolve" ? "ok" : "error", 2],
      ]);
      expect(trace.steps.at(-1)!.state.clock.now).toBe(10);
    },
  );

  it.each([
    "() => { throw new Error('cleanup'); }",
    "() => Promise.reject(new Error('cleanup'))",
    "() => new Promise((resolve, reject) => setTimeout(() => reject(new Error('cleanup')), 5))",
  ])("uses the cleanup failure from %s", (cleanup) => {
    expect(
      output(
        `Promise.resolve(2).finally(${cleanup}).catch(error => console.log(error.message));`,
      ),
    ).toEqual(['"cleanup"']);
    expect(
      output(
        `Promise.reject('original').finally(${cleanup}).catch(error => console.log(error.message));`,
      ),
    ).toEqual(['"cleanup"']);
  });

  it.each(["", "undefined", "null", "77"])(
    "ignores a non-callable cleanup (%s)",
    (cleanup) => {
      expect(
        output(
          `Promise.resolve(2).finally(${cleanup}).then(value => console.log(value));`,
        ),
      ).toEqual(["2"]);
      expect(
        output(
          `Promise.reject('original').finally(${cleanup}).catch(reason => console.log(reason));`,
        ),
      ).toEqual(['"original"']);
    },
  );

  it("forwards a cleanup-free rejection as unhandled on the resulting promise", () => {
    expect(failure("Promise.reject('original').finally(() => 77);")).toMatch(
      /Uncaught \(in promise\).*original/,
    );
  });

  it("keeps captured and original objects alive while both promises wait", () => {
    expect(
      output(`function work() {
        const captured = { message: "cleanup" };
        return new Promise(resolve => setTimeout(() => resolve({ id: 2 }), 5))
          .finally(() => {
            console.log(captured.message);
            return new Promise(resolve => setTimeout(() => resolve({ id: 77 }), 5));
          });
      }
      work().then(value => console.log(value.id));`),
    ).toEqual(['"cleanup"', "2"]);
  });

  it.each([
    ["resolve", "then", '"ok" 77'],
    ["reject", "catch", '"ok" 77'],
    ["resolve", "finally", '"ok" 2'],
    ["reject", "finally", '"error" 2'],
  ])(
    "keeps captures alive in queued %s/%s handlers",
    (settle, method, expected) => {
      expect(
        output(`function work() {
        const captured = { message: "cleanup" };
        return Promise.${settle}(2).${method}(() => {
          console.log(captured.message); return 77;
        });
      }
      work().then(value => console.log("ok", value), reason => console.log("error", reason));`),
      ).toEqual(['"cleanup"', expected]);
    },
  );

  it("keeps the rejected object alive until delayed cleanup completes", () => {
    expect(
      output(`Promise.reject({ message: "original" })
        .finally(() => new Promise(resolve => setTimeout(resolve, 5)))
        .catch(reason => console.log(reason.message));`),
    ).toEqual(['"original"']);
  });

  it("runs the continuation after the cleanup's promise reaction", () => {
    expect(
      output(`Promise.resolve(2)
        .finally(() => { console.log("cleanup"); return 77; })
        .then(value => console.log("after", value));
      Promise.resolve().then(() => console.log("a"))
        .then(() => console.log("b")).then(() => console.log("c"));`),
    ).toEqual(['"cleanup"', '"a"', '"b"', '"c"', '"after" 2']);
  });
});

describe("the queues in words", () => {
  it("lines work up and takes it out again", () => {
    const kinds = events(
      'setTimeout(() => console.log("t"), 5);\nPromise.resolve().then(() => console.log("m"));',
    )
      .filter((e) => e.type === "queued" || e.type === "dequeued")
      .map((e) => `${e.type}:${e.queue}`);
    expect(kinds).toEqual([
      "queued:timer",
      "queued:microtask",
      "dequeued:microtask",
      "dequeued:timer",
    ]);
  });
});

describe("setInterval", () => {
  it("runs again every interval until clearInterval, even from inside itself", () => {
    const trace = interpret(
      "let n = 0;\nconst id = setInterval(() => {\n  n++;\n  console.log(n);\n  if (n === 3) clearInterval(id);\n}, 10);",
    );
    expect(trace.error).toBeUndefined();
    const last = trace.steps.at(-1)!.state;
    expect(last.console.map((e) => e.values.join(" "))).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(last.clock.now).toBe(30);
    expect(last.clock.timers).toEqual([]);
  });
  it("stops when another timer clears it; the two clears are one", () => {
    const trace = interpret(
      "const id = setInterval(() => console.log('tick'), 10);\nsetTimeout(() => clearTimeout(id), 25);",
    );
    expect(trace.steps.at(-1)!.state.console).toHaveLength(2);
  });
  it("says so when nothing ever stops it", () => {
    const error = interpret("setInterval(() => {}, 100);").error!;
    expect(error.message).toContain("clearInterval");
  });
});
