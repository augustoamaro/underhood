import type { Primitive } from "../trace/events";

// What text and numbers can do. Like the operators, these run on primitives
// only: no user code or host object can reach here, and each name is listed by
// hand, so a program can never call something the visualizer does not model.
const text = (v: Primitive) => String(v);
const optional = (v: Primitive) => (v === undefined ? undefined : Number(v));

/** A list result becomes an array in the heap; the interpreter allocates it. */
export type PrimitiveResult = Primitive | string[];

export const stringMethods: Record<
  string,
  (self: string, args: Primitive[]) => PrimitiveResult
> = {
  toUpperCase: (s) => s.toUpperCase(),
  toLowerCase: (s) => s.toLowerCase(),
  trim: (s) => s.trim(),
  includes: (s, [part, from]) => s.includes(text(part), optional(from)),
  startsWith: (s, [part, from]) => s.startsWith(text(part), optional(from)),
  endsWith: (s, [part, end]) => s.endsWith(text(part), optional(end)),
  indexOf: (s, [part, from]) => s.indexOf(text(part), optional(from)),
  charAt: (s, [i]) => s.charAt(Number(i ?? 0)),
  slice: (s, [start, end]) => s.slice(optional(start), optional(end)),
  // Text only: a pattern would be a regular expression, which do not exist here.
  replace: (s, [part, by]) => s.replace(text(part), () => text(by)),
  repeat: (s, [times]) => s.repeat(Number(times ?? 0)),
  padStart: (s, [size, fill]) =>
    s.padStart(Number(size), fill === undefined ? " " : text(fill)),
  padEnd: (s, [size, fill]) =>
    s.padEnd(Number(size), fill === undefined ? " " : text(fill)),
  split: (s, [by]) => (by === undefined ? [s] : s.split(text(by))),
};

export const numberMethods: Record<
  string,
  (self: number, args: Primitive[]) => Primitive
> = {
  toFixed: (n, [digits]) => n.toFixed(Number(digits ?? 0)),
  toString: (n: number, [radix]: Primitive[]) => n.toString(optional(radix)),
};

export const mathFunctions: Record<string, (...args: number[]) => number> = {
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  trunc: Math.trunc,
  abs: Math.abs,
  sqrt: Math.sqrt,
  pow: Math.pow,
  max: Math.max,
  min: Math.min,
};

/**
 * Math.random() for a program: numbers that look drawn, but are the same every
 * time the same code is interpreted. Answering a prompt interprets the program
 * again, and what happened before the question must not change; a shared link
 * must tell its reader the same story too. Editing the code draws new numbers.
 */
export function drawsFor(code: string): () => number {
  let seed = 2166136261;
  for (let i = 0; i < code.length; i++)
    seed = Math.imul(seed ^ code.charCodeAt(i), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}
export const mathConstants: Record<string, number> = {
  PI: Math.PI,
  E: Math.E,
};

export const conversions: Record<string, (args: Primitive[]) => Primitive> = {
  Number: (args) => (args.length ? Number(args[0]) : 0),
  String: (args) => (args.length ? text(args[0]) : ""),
  parseInt: ([value, radix]) => parseInt(text(value), optional(radix)),
  parseFloat: ([value]) => parseFloat(text(value)),
};

/** Only the names listed above: never `constructor` or `toString` by accident. */
export const models = <T>(
  table: Record<string, T>,
  name: string,
): T | undefined => (Object.hasOwn(table, name) ? table[name] : undefined);

/** Names every learner meets sooner or later, and the visualizer lacks. */
export const knownGlobals = new Set([
  "Math",
  "JSON",
  "Date",
  "Promise",
  "Map",
  "Set",
  "Symbol",
  "RegExp",
  "Error",
  "Boolean",
  "BigInt",
  "isNaN",
  "window",
  "document",
  "globalThis",
  "fetch",
  "setTimeout",
  "setInterval",
  "alert",
]);
