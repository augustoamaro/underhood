import { Fragment, type ReactNode } from "react";

/**
 * Text that contains "→" with the arrow drawn instead of typed. A typed arrow
 * changes shape with every font and size (in the code face at 11px it is a
 * hairline); this one is the same everywhere.
 */
export function Arrowed({ children }: { children: string }): ReactNode {
  const parts = children.split("→");
  if (parts.length === 1) return children;
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i > 0 && (
        <svg
          className="inline-arrow"
          viewBox="0 0 17 12"
          role="img"
          aria-label="to"
        >
          <path d="M1.5 6h13M10 1.5 14.5 6 10 10.5" />
        </svg>
      )}
      {part.replace(/^ | $/g, (s) => (i > 0 || s ? s : s))}
    </Fragment>
  ));
}
