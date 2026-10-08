import {
  isFunctionValue,
  type ExecutionEvent,
  type Operand,
  type Source,
  type TraceStep,
  type Value,
} from "./events";

/** Enough to tell a story; a loop's full history would tell none. */
const MAX_STEPS = 24;

const same = (a: Value, b: Value) =>
  isFunctionValue(a) && isFunctionValue(b) ? a.id === b.id : Object.is(a, b);

const writes = (event: ExecutionEvent, variableId: string) =>
  ((event.type === "declare" || event.type === "assign") &&
    event.variableId === variableId) ||
  (event.type === "function-enter" &&
    event.params.some((p) => p.variableId === variableId));

/**
 * The steps that produced a variable's current value, latest first: the write,
 * the computation behind it, the values that computation read, and so on back
 * to a literal in the code or an answer typed by the learner. Every value in a
 * trace already records where it came from; this only follows those records.
 */
export function explainValue(
  steps: TraceStep[],
  index: number,
  variableId: string,
): number[] {
  const chain: number[] = [];
  const visit = (at: number) => {
    if (chain.length >= MAX_STEPS || chain.includes(at)) return false;
    chain.push(at);
    return true;
  };
  const lastWrite = (before: number, id: string) => {
    for (let i = before; i >= 0; i--) if (writes(steps[i].event, id)) return i;
    return -1;
  };
  const fromSource = (source: Source, value: Value, before: number): void => {
    if (source.kind === "memory") {
      const read = findBack(
        before,
        (e) => e.type === "read" && e.variableId === source.id,
      );
      if (read >= 0) visit(read);
      return fromVariable(source.id, read >= 0 ? read : before);
    }
    if (source.kind === "evaluation") {
      const at = findBack(
        before,
        (e) =>
          (e.type === "evaluate" || e.type === "interpolate") &&
          same(e.value, value),
      );
      if (at < 0 || !visit(at)) return;
      const event = steps[at].event;
      if (event.type === "evaluate" || event.type === "interpolate")
        fromOperands(event.operands, at);
      return;
    }
    if (source.kind === "return") {
      const at = findBack(
        before,
        (e) => e.type === "return" && same(e.value, value),
      );
      if (at < 0 || !visit(at)) return;
      const event = steps[at].event;
      if (event.type === "return")
        fromSource(event.source, event.value, at - 1);
      return;
    }
    if (source.kind === "heap") {
      const { id, key } = source;
      if (key !== undefined) {
        const read = findBack(
          before,
          (e) =>
            (e.type === "property-read" || e.type === "lookup") &&
            e.objectId === id &&
            e.key === key,
        );
        if (read >= 0) visit(read);
        // Who put it there: the last write to that entry, or the literal.
        const from = read >= 0 ? read - 1 : before;
        const write = findBack(
          from,
          (e) =>
            e.type === "property-write" && e.objectId === id && e.key === key,
        );
        if (write >= 0) {
          if (!visit(write)) return;
          const event = steps[write].event;
          if (event.type === "property-write")
            fromSource(event.source, event.value, write - 1);
          return;
        }
      }
      const born = findBack(
        before,
        (e) => e.type === "heap-allocate" && e.objectId === id,
      );
      if (born >= 0) visit(born);
      return;
    }
    if (source.kind === "input") {
      const at = findBack(
        before,
        (e) => e.type === "input-response" && e.requestId === source.id,
      );
      if (at >= 0) visit(at);
    }
    // "code": a literal. The step that used it already names the line.
  };
  /** The step where fromSource would start for this source: -1 for a literal. */
  const anchor = (source: Source, value: Value, before: number) =>
    source.kind === "memory"
      ? findBack(before, (e) => e.type === "read" && e.variableId === source.id)
      : source.kind === "evaluation"
        ? findBack(
            before,
            (e) =>
              (e.type === "evaluate" || e.type === "interpolate") &&
              same(e.value, value),
          )
        : source.kind === "return"
          ? findBack(before, (e) => e.type === "return" && same(e.value, value))
          : source.kind === "heap" && source.key !== undefined
            ? findBack(
                before,
                (e) =>
                  e.type === "property-read" &&
                  e.objectId === source.id &&
                  e.key === source.key,
              )
            : source.kind === "input"
              ? findBack(
                  before,
                  (e) =>
                    e.type === "input-response" && e.requestId === source.id,
                )
              : -1;
  /**
   * Operands are evaluated left to right, so each one's steps come before the
   * next one's. Looking for them from the right, each before the last, keeps
   * `a > 0 && b > 0` from finding the same `true` twice.
   */
  const fromOperands = (operands: Operand[], at: number) => {
    const bounds: number[] = [];
    let limit = at - 1;
    for (let k = operands.length - 1; k >= 0; k--) {
      bounds[k] = limit;
      const found = anchor(operands[k].source, operands[k].value, limit);
      if (found >= 0) limit = found - 1;
    }
    operands.forEach((o, k) => fromSource(o.source, o.value, bounds[k]));
  };
  const findBack = (before: number, test: (e: ExecutionEvent) => boolean) => {
    for (let i = before; i >= 0; i--) if (test(steps[i].event)) return i;
    return -1;
  };
  const fromVariable = (id: string, before: number): void => {
    const at = lastWrite(before, id);
    if (at < 0 || !visit(at)) return;
    const event = steps[at].event;
    if (event.type === "declare") fromSource(event.source, event.value, at - 1);
    else if (event.type === "assign") {
      // ++ and -- read the old value themselves; their source is that read.
      fromSource(
        event.source,
        event.operator.length === 2 && "+-".includes(event.operator[0])
          ? event.previousValue
          : event.value,
        at - 1,
      );
    } else if (event.type === "function-enter") {
      const param = event.params.find((p) => p.variableId === id)!;
      fromSource(param.source, param.value, at - 1);
    }
  };
  fromVariable(variableId, index);
  return chain;
}
