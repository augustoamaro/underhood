import { describe, expect, it } from "vitest";
import { getTransfers } from "../src/animation/animationController";
import { interpret } from "../src/interpreter/interpreter";
import { describeEvent } from "../src/trace/describeEvent";

describe("React interactions travel from the page to their handler", () => {
  it("lands on an inline handler below the start of multi-line JSX", () => {
    const code = `function Form() {
  const [value, setValue] = useState("");
  return (
    <input
      value={value}
      onChange={(event) => setValue(event.target.value)}
    />
  );
}
render(<Form />);`;
    const first = interpret(code, { mode: "react" });
    const target = first.steps.at(-1)!.state.react!.dom[0].id;
    const action = { kind: "input" as const, target, value: "Ada" };
    const trace = interpret(code, {
      mode: "react",
      interactions: [action],
    });
    expect(trace.error).toBeUndefined();
    const step = trace.steps.find((s) => s.event.type === "interaction")!;
    expect(step.event.line).toBe(6);
    expect(step.event.span).toBeDefined();
    expect(
      code
        .split("\n")
        [step.event.line - 1].slice(
          step.event.span!.start,
          step.event.span!.end,
        ),
    ).toBe("(event) => setValue(event.target.value)");
    expect(getTransfers(step.event, step.state)[0]).toMatchObject({
      from: `dom-${target}`,
      to: "code-6",
      toLabel: "Handler · line 6",
    });
    const replay = interpret(code, {
      mode: "react",
      interactions: [action, action],
    });
    expect(replay.error).toBeUndefined();
    expect(replay.steps.slice(0, trace.steps.length - 1)).toEqual(
      trace.steps.slice(0, -1),
    );
  });

  it("lands on a named handler declaration instead of its JSX reference", () => {
    const code = `function Counter() {
  const [n, setN] = useState(0);
  function increment() { setN(n + 1); }
  return (
    <button
      onClick={increment}
    >{n}</button>
  );
}
render(<Counter />);`;
    const first = interpret(code, { mode: "react" });
    const target = first.steps.at(-1)!.state.react!.dom[0].id;
    const trace = interpret(code, {
      mode: "react",
      interactions: [{ kind: "click", target }],
    });
    expect(trace.error).toBeUndefined();
    const step = trace.steps.find((s) => s.event.type === "interaction")!;
    expect(step.event.line).toBe(3);
    expect(step.event.span).toBeDefined();
    expect(
      code
        .split("\n")
        [step.event.line - 1].slice(
          step.event.span!.start,
          step.event.span!.end,
        ),
    ).toBe("function increment() { setN(n + 1); }");
    expect(getTransfers(step.event, step.state)[0]).toMatchObject({
      from: `dom-${target}`,
      to: "code-3",
      label: "onClick",
    });
  });

  it("keeps the JSX location for a modeled native handler with no source body", () => {
    const code = `function Counter() {
  const [value, setValue] = useState(0);
  return <button onClick={setValue}>Set event</button>;
}
render(<Counter />);`;
    const first = interpret(code, { mode: "react" });
    const target = first.steps.at(-1)!.state.react!.dom[0].id;
    const trace = interpret(code, {
      mode: "react",
      interactions: [{ kind: "click", target }],
    });
    expect(trace.error).toBeUndefined();
    const step = trace.steps.find((s) => s.event.type === "interaction")!;
    expect(step.event.line).toBe(3);
    expect(getTransfers(step.event, step.state)[0]).toMatchObject({
      from: `dom-${target}`,
      to: "code-3",
    });
  });

  it("carries a button click from its Browser anchor to the source line", () => {
    const code = `function Counter() {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}
render(<Counter />);`;
    const first = interpret(code, { mode: "react" });
    const target = first.steps.at(-1)!.state.react!.dom[0].id;
    const trace = interpret(code, {
      mode: "react",
      interactions: [{ kind: "click", target }],
    });
    expect(trace.error).toBeUndefined();
    const step = trace.steps.find((s) => s.event.type === "interaction")!;
    expect(getTransfers(step.event, step.state)).toEqual([
      expect.objectContaining({
        from: `dom-${target}`,
        fromArea: "browser",
        fromLabel: "<button>",
        to: "code-3",
        toArea: "code",
        label: "onClick",
        value: "click",
      }),
    ]);
  });

  it.each(["Ada", ""])(
    "carries the typed value %j to onChange, including an empty value",
    (value) => {
      const code = `function Form() {
  const [name, setName] = useState("start");
  return <input value={name} onChange={(e) => setName(e.target.value)} />;
}
render(<Form />);`;
      const first = interpret(code, { mode: "react" });
      const target = first.steps.at(-1)!.state.react!.dom[0].id;
      const trace = interpret(code, {
        mode: "react",
        interactions: [{ kind: "input", target, value }],
      });
      expect(trace.error).toBeUndefined();
      const step = trace.steps.find((s) => s.event.type === "interaction")!;
      expect(getTransfers(step.event, step.state)).toEqual([
        expect.objectContaining({
          from: `dom-${target}`,
          fromArea: "browser",
          fromLabel: "<input>",
          to: "code-3",
          toArea: "code",
          label: "onChange",
          value,
        }),
      ]);
    },
  );

  it.each([true, false])(
    "carries checkbox state %j instead of its text value",
    (checked) => {
      const code = `function Form() {
  const [checked, setChecked] = useState(false);
  return <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />;
}
render(<Form />);`;
      const first = interpret(code, { mode: "react" });
      const target = first.steps.at(-1)!.state.react!.dom[0].id;
      const trace = interpret(code, {
        mode: "react",
        interactions: [{ kind: "input", target, value: "on", checked }],
      });
      expect(trace.error).toBeUndefined();
      const step = trace.steps.find((s) => s.event.type === "interaction")!;
      expect(getTransfers(step.event, step.state)).toEqual([
        expect.objectContaining({
          from: `dom-${target}`,
          to: "code-3",
          label: "onChange",
          value: checked,
        }),
      ]);
    },
  );

  it.each([true, false])(
    "describes checked=%j as a checkbox change",
    (checked) => {
      const description = describeEvent({
        type: "interaction",
        id: 1,
        contextId: "global",
        line: 3,
        kind: "input",
        target: "checkbox",
        tag: "input",
        typed: "on",
        checked,
      });
      expect(description.label).toBe("Change input");
      expect(description.title).toMatch(
        checked ? /\bchecked\b/ : /\bunchecked\b/,
      );
      expect(description.title).toContain("onChange");
    },
  );
});
