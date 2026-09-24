"use client";
import { Component } from "lucide-react";
import { Arrowed } from "../components/Arrowed";
import { formatValue, type TreeNode } from "../trace/events";

/** The mounted components: who rendered whom, and what each one received. */
const hookNames = {
  state: "useState",
  effect: "useEffect",
  ref: "useRef",
  reducer: "useReducer",
  memo: "useMemo",
  callback: "useCallback",
} as const;

export function ComponentsPanel({
  tree,
  round,
}: {
  tree: TreeNode[];
  /** The latest commit: what rendered in it flashes once. */
  round: number;
}) {
  const count = (nodes: TreeNode[]): number =>
    nodes.reduce((n, node) => n + 1 + count(node.children), 0);
  const branch = (nodes: TreeNode[]) => (
    <ul className="component-tree">
      {nodes.map((node) => (
        <li key={node.id} data-anchor={`component-${node.id}`}>
          {/* A new key on each commit replays the flash from the start. */}
          <div
            className="component-node"
            key={node.round}
            data-flash={
              node.round === round && node.cause !== "skipped" ? "" : undefined
            }
          >
            <code className="component-name">&lt;{node.name}&gt;</code>
            <span
              className="component-renders"
              title={`Rendered ${node.renders} ${node.renders === 1 ? "time" : "times"}`}
            >
              ×{node.renders}
            </span>
            <span className="component-cause" data-cause={node.cause}>
              {node.cause}
            </span>
            {node.props
              .filter((p) => p.name !== "children")
              .map((p) => (
                <span className="component-prop" key={p.name}>
                  {p.name}
                  <b>
                    <Arrowed>{formatValue(p.value)}</Arrowed>
                  </b>
                </span>
              ))}
          </div>
          {node.hooks.length > 0 && (
            <ol className="component-hooks">
              {node.hooks.map((hook, i) => (
                <li key={i}>
                  {hookNames[hook.kind]} #{i + 1}
                  <b>
                    <Arrowed>
                      {hook.kind === "effect"
                        ? String(hook.value)
                        : formatValue(hook.value)}
                    </Arrowed>
                  </b>
                </li>
              ))}
            </ol>
          )}
          {node.children.length > 0 && branch(node.children)}
        </li>
      ))}
    </ul>
  );
  return (
    <section className="panel components-panel" aria-label="Components">
      <div className="panel-heading">
        <h2>
          <Component size={15} /> Components
        </h2>
        <span className="count-badge">{count(tree)}</span>
      </div>
      <div className="components-body">
        {tree.length === 0 ? (
          <p className="heap-empty">
            Each component that renders appears here, with its props.
          </p>
        ) : (
          branch(tree)
        )}
      </div>
      <p className="panel-note">A component is a function React calls.</p>
    </section>
  );
}
