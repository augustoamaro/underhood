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
  trimStart: (s) => s.trimStart(),
  trimEnd: (s) => s.trimEnd(),
  includes: (s, [part, from]) => s.includes(text(part), optional(from)),
  startsWith: (s, [part, from]) => s.startsWith(text(part), optional(from)),
  endsWith: (s, [part, end]) => s.endsWith(text(part), optional(end)),
  indexOf: (s, [part, from]) => s.indexOf(text(part), optional(from)),
  lastIndexOf: (s, [part, from]) => s.lastIndexOf(text(part), optional(from)),
  charAt: (s, [i]) => s.charAt(Number(i ?? 0)),
  charCodeAt: (s, [i]) => s.charCodeAt(Number(i ?? 0)),
  codePointAt: (s, [i]) => s.codePointAt(Number(i ?? 0)),
  at: (s, [i]) => s.at(Number(i ?? 0)),
  localeCompare: (s, [other]) => s.localeCompare(text(other)),
  slice: (s, [start, end]) => s.slice(optional(start), optional(end)),
  // Text only: a pattern would be a regular expression, which do not exist here.
  replace: (s, [part, by]) => s.replace(text(part), () => text(by)),
  replaceAll: (s, [part, by]) => s.replaceAll(text(part), () => text(by)),
  repeat: (s, [times]) => s.repeat(Number(times ?? 0)),
  padStart: (s, [size, fill]) =>
    s.padStart(Number(size), fill === undefined ? " " : text(fill)),
  padEnd: (s, [size, fill]) =>
    s.padEnd(Number(size), fill === undefined ? " " : text(fill)),
  split: (s, [by, limit]) => {
    const size = optional(limit);
    // The runtime accepts an absent separator, while TypeScript's overload
    // requires text. With no separator, only a zero uint32 limit removes s.
    if (by === undefined)
      return size !== undefined && size >>> 0 === 0 ? [] : [s];
    return s.split(text(by), size);
  },
};

export const numberMethods: Record<
  string,
  (self: number, args: Primitive[]) => Primitive
> = {
  toFixed: (n, [digits]) => n.toFixed(Number(digits ?? 0)),
  toString: (n: number, [radix]: Primitive[]) => n.toString(optional(radix)),
};

const numeric =
  (f: (...n: number[]) => number) =>
  (args: Primitive[]): number =>
    f(...args.map(Number));

/**
 * `Math.floor(x)`, `Number.isInteger(x)`, `Number.MAX_SAFE_INTEGER`: functions
 * of plain values, and a few constants. Math.random() is not here: the
 * interpreter draws it, from drawsFor().
 */
export const namespaces: Record<
  string,
  {
    functions: Record<string, (args: Primitive[]) => Primitive>;
    constants: Record<string, number>;
  }
> = {
  Math: {
    functions: {
      floor: numeric(Math.floor),
      ceil: numeric(Math.ceil),
      round: numeric(Math.round),
      trunc: numeric(Math.trunc),
      abs: numeric(Math.abs),
      sqrt: numeric(Math.sqrt),
      pow: numeric(Math.pow),
      max: numeric(Math.max),
      min: numeric(Math.min),
    },
    constants: { PI: Math.PI, E: Math.E },
  },
  // Letters from their codes: the other half of charCodeAt().
  String: {
    functions: {
      fromCharCode: (args) => String.fromCharCode(...args.map(Number)),
    },
    constants: {},
  },
  // Unlike the global isNaN(), these never convert: "5" is not an integer.
  Number: {
    functions: {
      isInteger: ([v]) => Number.isInteger(v),
      isNaN: ([v]) => Number.isNaN(v),
      isFinite: ([v]) => Number.isFinite(v),
      parseInt: ([value, radix]) => parseInt(text(value), optional(radix)),
      parseFloat: ([value]) => parseFloat(text(value)),
    },
    constants: {
      MAX_SAFE_INTEGER: Number.MAX_SAFE_INTEGER,
      MIN_SAFE_INTEGER: Number.MIN_SAFE_INTEGER,
      EPSILON: Number.EPSILON,
    },
  },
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

/**
 * Boolean() receives each value already reduced to true or false, because an
 * array or an object is always true and must not be turned into text first.
 */
export const conversions: Record<string, (args: Primitive[]) => Primitive> = {
  Number: (args) => (args.length ? Number(args[0]) : 0),
  String: (args) => (args.length ? text(args[0]) : ""),
  parseInt: ([value, radix]) => parseInt(text(value), optional(radix)),
  parseFloat: ([value]) => parseFloat(text(value)),
  isNaN: ([value]) => Number.isNaN(Number(value)),
  isFinite: ([value]) => Number.isFinite(Number(value)),
  Boolean: (args) => (args.length ? Boolean(args[0]) : false),
};

/** Only the names listed above: never `constructor` or `toString` by accident. */
export const models = <T>(
  table: Record<string, T>,
  name: string,
): T | undefined => (Object.hasOwn(table, name) ? table[name] : undefined);

/**
 * Names every learner meets sooner or later, and the visualizer lacks, or has
 * only as a call (`Number(x)` works; `const f = Number` does not).
 */
/** Why a name is missing, when there is more to say than that it is. */
export const missingWhy: Record<string, string> = {
  WeakMap:
    "WeakMap is not available in the visualizer yet: its entries vanish when nothing else holds the key, which the visualizer does not model. Use a Map.",
  WeakSet:
    "WeakSet is not available in the visualizer yet: its values vanish when nothing else holds them, which the visualizer does not model. Use a Set.",
  WeakRef:
    "WeakRef is not available in the visualizer yet: it lets go of its object when nothing else holds it, which the visualizer does not model.",
};
export const knownGlobals = new Set([
  "Math",
  "JSON",
  "Number",
  "String",
  "Object",
  "Array",
  "parseInt",
  "parseFloat",
  "prompt",
  "Date",
  "WeakMap",
  "WeakSet",
  "WeakRef",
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
]);
