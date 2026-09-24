import { Fragment, type ReactNode } from "react";
import { Arrowed } from "./Arrowed";

/** The colours of the code card, for the code inside a sentence. */
const KEYWORDS = new Set(
  (
    "let const var if else while for do return function break continue throw " +
    "try catch finally switch case default new class this await async of in " +
    "typeof instanceof delete"
  ).split(" "),
);
const TOKEN =
  /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b(?:true|false|null|undefined|NaN)\b|\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_$][\w$]*\b)|([+\-*/%<>=!&|?:.,;()[\]{}]+)/g;

function tokens(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of code.matchAll(TOKEN)) {
    if (m.index > last) out.push(code.slice(last, m.index));
    const [text, string, literal, word, operator] = m;
    const kind = string
      ? "syntax-string"
      : literal
        ? "syntax-number"
        : word
          ? KEYWORDS.has(word)
            ? "syntax-keyword"
            : undefined
          : operator
            ? "syntax-operator"
            : undefined;
    out.push(
      kind ? (
        <span key={m.index} className={kind}>
          {text}
        </span>
      ) : (
        text
      ),
    );
    last = m.index + text.length;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}

/**
 * A sentence with code in it, as describeEvent writes it: `name`, `0 + 1`.
 * The code is set in the code face with the code card's colours, so the eye
 * tells the program's words from ours; arrows are drawn, as everywhere.
 */
export function Rich({ children }: { children: string }): ReactNode {
  const parts = children.split("`");
  if (parts.length === 1) return <Arrowed>{children}</Arrowed>;
  return parts.map((part, i) =>
    i % 2 ? (
      <code className="inline-code" key={i}>
        {tokens(part)}
      </code>
    ) : (
      <Fragment key={i}>
        <Arrowed>{part}</Arrowed>
      </Fragment>
    ),
  );
}
