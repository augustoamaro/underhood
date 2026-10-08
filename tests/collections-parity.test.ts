import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { interpret } from "../src/interpreter/interpreter";

// The same programs, through the interpreter and through the host's own
// JavaScript in a sandbox: what they print must match. Every fixture prints
// primitives or JSON, so the comparison does not depend on how either side
// formats a Map.
const fixtures: [string, string][] = [
  ["gap-map", "const m=new Map([['a',1]]);console.log(m.get('a'));"],
  ["gap-set", "console.log(new Set([1,1,2]).size);"],
  [
    "two-sum",
    "function twoSum(nums,t){const seen=new Map();for(let i=0;i<nums.length;i++){const need=t-nums[i];if(seen.has(need))return [seen.get(need),i];seen.set(nums[i],i);}return null;}console.log(JSON.stringify(twoSum([2,7,11,15],9)));",
  ],
  ["dedupe", "console.log(JSON.stringify([...new Set([3,1,3,2,1])]));"],
  [
    "count-words",
    "const c=new Map();for(const w of 'a b a c b a'.split(' '))c.set(w,(c.get(w)??0)+1);console.log(JSON.stringify([...c]));",
  ],
  [
    "same-value-zero",
    "const m=new Map([[NaN,1],[0,2]]);console.log(m.get(NaN),m.get(-0),m.has('0'),m.size);",
  ],
  [
    "object-keys",
    "const a={},b={};const m=new Map([[a,1]]);console.log(m.get(a),m.get(b),m.has(a));",
  ],
  [
    "order",
    "const m=new Map([['a',1],['b',2]]);m.set('a',3);m.delete('b');m.set('b',4);console.log(JSON.stringify([...m.keys()]),JSON.stringify([...m.values()]));",
  ],
  [
    "chain",
    "const s=new Set();s.add(1).add(2).add(1);console.log(s.size,s.has(2));",
  ],
  [
    "delete-clear",
    "const s=new Set([1,2]);console.log(s.delete(1),s.delete(1),s.size);s.clear();console.log(s.size);",
  ],
  [
    "for-each",
    "const out=[];new Map([['x',1],['y',2]]).forEach((v,k)=>out.push(k+v));console.log(out.join());",
  ],
  [
    "live",
    "const m=new Map([['a',1],['b',2]]);const seen=[];for(const [k] of m){if(k==='a'){m.delete('b');m.set('c',3);}seen.push(k);}console.log(seen.join());",
  ],
  [
    "from-entries",
    "console.log(JSON.stringify(Object.fromEntries(new Map([['a',1],['b',2]]))));",
  ],
  ["array-from", "console.log(JSON.stringify(Array.from(new Set('hello'))));"],
  ["spread-call", "console.log(Math.max(...new Set([4,9,2])));"],
  [
    "properties",
    "const m=new Map([['a',1]]);console.log(m.a,m.size,typeof m,m instanceof Map,JSON.stringify(m));",
  ],
  [
    "object-keys-of-map",
    "console.log(Object.keys(new Map([['a',1]])).length);",
  ],
  ["string-of", "console.log(String(new Set()),`${new Map()}`);"],
  [
    "set-of-set",
    "console.log(new Set(new Set([1,2])).size,new Map(new Map([[1,2]])).get(1));",
  ],
  [
    "entries-pairs",
    "for(const e of new Map([['k','v']]).entries())console.log(e[0],e[1]);",
  ],
  // Found in review: each one taught a wrong value or a wrong error.
  [
    "set-of-map",
    "console.log(JSON.stringify([...new Set(new Map([['a',1]]))]),JSON.stringify([...new Set(new Map([['b',2]]).entries())]));",
  ],
  [
    "empty-from-nullish",
    "console.log(new Map(undefined).size,new Set(null).size,new Set().size);",
  ],
  [
    "in-and-optional-call",
    "const m=new Map([['a',1]]);const s=new Set([1]);console.log('get' in m,'size' in m,'a' in m,'add' in s,m.get?.('a'),s.has?.(1));",
  ],
  [
    "minus-zero",
    "console.log(1/[...new Set([-0])][0],1/[...new Map([[-0,1]]).keys()][0]);",
  ],
  ["spread-argument", "console.log(new Set(...[[1,2,2]]).size);"],
];
const host = (code: string) => {
  const lines: string[] = [];
  runInNewContext(code, {
    console: {
      log: (...xs: unknown[]) => lines.push(xs.map(String).join(" ")),
    },
  });
  return lines;
};
const ours = (code: string) => {
  const trace = interpret(code);
  expect(trace.error).toBeUndefined();
  return trace.steps
    .at(-1)!
    .state.console.map((e) =>
      e.values
        .map((v) => (typeof v === "object" && v !== null ? "<box>" : String(v)))
        .join(" "),
    );
};

describe("Map and Set match JavaScript", () => {
  for (const [id, code] of fixtures)
    it(id, () => expect(ours(code)).toEqual(host(code)));
});
