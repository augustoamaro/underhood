import { describe, expect, it } from "vitest";
import { decodeProgram, encodeProgram, programFromHash } from "../src/share";

describe("sharing a program in a link", () => {
  it("survives the round trip, accents and emoji included", () => {
    const code = 'const nome = "João";\nconsole.log(`olá, ${nome} 👋`);';
    expect(decodeProgram(encodeProgram(code))).toBe(code);
  });
  it("uses only characters that are safe in a URL fragment", () => {
    expect(encodeProgram("let a = 1 + 2; // ???>>>")).toMatch(
      /^[A-Za-z0-9_-]+$/,
    );
  });
  it("reads the program out of a location hash", () => {
    const code = "let i = 0;";
    expect(programFromHash(`#code=${encodeProgram(code)}`)).toBe(code);
    expect(programFromHash("")).toBeUndefined();
    expect(programFromHash("#other=1")).toBeUndefined();
  });
  it("refuses garbage and oversized programs instead of throwing", () => {
    expect(decodeProgram("%%%not-base64%%%")).toBeUndefined();
    expect(programFromHash("#code=")).toBeUndefined();
    expect(decodeProgram(encodeProgram("x".repeat(20_001)))).toBeUndefined();
  });
});
