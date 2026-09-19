/** Same ceiling as the parser: a link cannot smuggle in a larger program. */
const MAX_LENGTH = 20_000;

/** UTF-8, then base64url: safe in a URL fragment, and never sent to a server. */
export function encodeProgram(code: string): string {
  const bytes = new TextEncoder().encode(code);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
export function decodeProgram(encoded: string): string | undefined {
  if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) return;
  try {
    const binary = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const code = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return code.length <= MAX_LENGTH ? code : undefined;
  } catch {
    return;
  }
}
export function programFromHash(hash: string): string | undefined {
  const match = /^#(?:code|react)=(.*)$/.exec(hash);
  return match ? decodeProgram(match[1]) : undefined;
}
/** `#code=` is JS·TS and `#react=` is React: a link never opens in the wrong mode. */
export function modeFromHash(hash: string): "js" | "react" | undefined {
  return hash.startsWith("#react=")
    ? "react"
    : hash.startsWith("#code=")
      ? "js"
      : undefined;
}
