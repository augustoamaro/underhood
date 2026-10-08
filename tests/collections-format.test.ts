import { describe, expect, it } from "vitest";
import {
  consoleText,
  entryLabel,
  formatValue,
  keyText,
  type HeapObject,
} from "../src/trace/events";

const map: HeapObject = {
  id: "#1",
  type: "map",
  className: "Map",
  entries: [
    { key: '"ana"', value: 31, entryKey: "ana" },
    { key: "#2", value: true, entryKey: { kind: "ref", id: "#2" } },
  ],
};
const set: HeapObject = {
  id: "#3",
  type: "set",
  className: "Set",
  entries: [
    { key: "1", value: 1 },
    { key: '"1"', value: "1" },
  ],
};

describe("the text a key is filed under", () => {
  it("is equal exactly when SameValueZero says two keys are equal", () => {
    expect(keyText(1)).not.toBe(keyText("1"));
    expect(keyText(NaN)).toBe(keyText(NaN));
    expect(keyText(-0)).toBe(keyText(0));
    expect(keyText({ kind: "ref", id: "#4" })).not.toBe(
      keyText({ kind: "ref", id: "#5" }),
    );
    expect(keyText(undefined)).not.toBe(keyText("undefined"));
  });
});

describe("maps and sets in words", () => {
  it("names entries without positions", () => {
    expect(entryLabel("#1", '"ana"', "map")).toBe('#1 entry "ana"');
    expect(entryLabel("#3", "2", "set")).toBe("#3 value 2");
    expect(entryLabel("#7", "0")).toBe("#7[0]");
  });
  it("formats one level deep, as memory shows them", () => {
    expect(formatValue({ kind: "ref", id: "#1" }, [map])).toBe(
      'Map(2) {"ana" => 31, → #2 => true}',
    );
    expect(formatValue({ kind: "ref", id: "#3" }, [set])).toBe(
      'Set(2) {1, "1"}',
    );
  });
  it("prints nested collections in the console", () => {
    const inner: HeapObject = {
      id: "#9",
      type: "set",
      className: "Set",
      entries: [{ key: "2", value: 2 }],
    };
    const outer: HeapObject = {
      id: "#8",
      type: "map",
      className: "Map",
      entries: [{ key: "1", value: { kind: "ref", id: "#9" }, entryKey: 1 }],
    };
    expect(consoleText({ kind: "ref", id: "#8" }, [outer, inner])).toBe(
      "Map(1) {1 => Set(1) {2}}",
    );
  });
});
