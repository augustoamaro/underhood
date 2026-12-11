"use client";
import { CardHelp } from "../components/CardHelp";
import type { CSSProperties } from "react";
import { ListTree } from "lucide-react";
import type { DomNode, DomTouch } from "../trace/events";

/** Long values (a style) are cut, so each node stays one line. */
const cut = (value: string) =>
  value.length > 24 ? `${value.slice(0, 24)}…` : value;

type Row = { node: DomNode; depth: number; mark?: DomTouch };

/**
 * The page as the browser keeps it: a tree of nodes, one row each, like an
 * Elements panel. What the last commit touched carries a mark, which is the
 * lesson: React changes only what differs.
 */
export function DomPanel({
  dom,
  touched,
  refs,
  focused,
}: {
  dom: DomNode[];
  touched: { nodes: DomTouch[]; removed: string[] };
  refs: { nodeId: string; box: string }[];
  focused?: string;
}) {
  const rows: Row[] = [];
  const walk = (nodes: DomNode[], depth: number, insideNew: boolean) => {
    for (const node of nodes) {
      const found = touched.nodes.find((m) => m.nodeId === node.id);
      // Inside a new node everything is new; the mark on top says it once.
      const mark = found?.kind === "new" && insideNew ? undefined : found;
      rows.push({ node, depth, mark });
      walk(node.children, depth + 1, insideNew || found?.kind === "new");
    }
  };
  walk(dom, 0, false);
  return (
    <section className="panel dom-panel" aria-label="DOM">
      <div className="panel-heading">
        <h2>
          <ListTree size={15} /> DOM
        </h2>
        <CardHelp card="DOM">
          The page is a tree of nodes. A commit changes only what differs. The
          page&apos;s nodes appear here after the first commit.
        </CardHelp>
        <span className="count-badge">{rows.length}</span>
      </div>
      <div className="dom-body">
        {rows.length === 0 ? (
          <p className="card-empty">no page yet</p>
        ) : (
          <ol className="dom-tree">
            {rows.map(({ node, depth, mark }) => {
              const ref = refs.find((r) => r.nodeId === node.id);
              return (
                <li
                  key={node.id}
                  className="dom-row"
                  style={{ "--depth": depth } as CSSProperties}
                  data-anchor={`domtree-${node.id}`}
                  data-kind={mark?.kind}
                >
                  {node.tag === "#text" ? (
                    <code className="dom-node dom-text">
                      &quot;{node.text}&quot;
                    </code>
                  ) : (
                    <code className="dom-node">
                      &lt;<span className="dom-tag">{node.tag}</span>
                      {node.attributes.map((a) => (
                        <span key={a.name}>
                          {" "}
                          <span className="dom-attr">{a.name}</span>=
                          <span className="dom-value">
                            &quot;{cut(a.value)}&quot;
                          </span>
                        </span>
                      ))}
                      {node.listeners.map((l) => (
                        <span className="dom-attr" key={l}>
                          {" "}
                          on{l}
                        </span>
                      ))}
                      &gt;
                    </code>
                  )}
                  {mark && (
                    <span className="dom-mark" data-kind={mark.kind}>
                      {mark.kind}
                      {mark.detail ? ` ${mark.detail}` : ""}
                    </span>
                  )}
                  {ref && <span className="dom-chip">ref {ref.box}</span>}
                  {focused === node.id && (
                    <span className="dom-chip">focus</span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {touched.removed.length > 0 && (
          <p className="dom-removed">
            removed: {touched.removed.map((tag) => `<${tag}>`).join(", ")}
          </p>
        )}
      </div>
    </section>
  );
}
