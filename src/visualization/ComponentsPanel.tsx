"use client";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Component, X } from "lucide-react";
import { CardHelp } from "../components/CardHelp";
import { Rich } from "../components/Rich";
import type { TraceStep, TreeNode } from "../trace/events";
import { tracePhases } from "../trace/phases";
import {
  boxReason,
  componentMap,
  inside,
  keyOf,
  lensFor,
  type ComponentMap,
  type MapEntry,
} from "../trace/componentMap";
import { useSetStageLens, useStageHover } from "./stageFocus";

/** What tells the cells of a list apart: their first plain prop. */
/** Past this many, the cells of a list keep only their count. */
const CELLS_WITH_NAMES = 8;
/** A branch where nothing happened folds when it holds more than this. */
const FOLD_OVER = 4;
/** Siblings of one component, this many or more, are a list. */
const LIST_FROM = 3;

const idle: ComponentMap = {
  active: false,
  tree: [],
  rendering: false,
  entries: new Map(),
  before: new Map(),
  heapBefore: [],
  heap: [],
};

/**
 * The components on the page, as boxes nested the way the tree is, each in
 * the colour of what happened to it in the commit the step shows. A list
 * shares one row; a branch where nothing happened folds; a click on a box
 * asks why.
 */
export function ComponentsPanel({
  tree: given,
  steps,
  index = 0,
}: {
  tree: TreeNode[];
  /** The run, to tell what happened in the commit at `index`. */
  steps?: TraceStep[];
  index?: number;
}) {
  const phases = useMemo(() => (steps ? tracePhases(steps) : []), [steps]);
  const map = useMemo(
    () => (steps ? componentMap(steps, phases, index) : idle),
    [steps, phases, index],
  );
  const tree = map.active ? map.tree : given;
  const [lensId, setLensId] = useState<string | null>(null);
  // The stage hears which component is open, for the code's slots, and which
  // one the pointer is on, here or on the page, to outline it in both.
  const setStageLens = useSetStageLens();
  useEffect(() => setStageLens(lensId), [lensId, setStageLens]);
  useEffect(() => () => setStageLens(null), [setStageLens]);
  const hover = useStageHover();
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  // Something happened in the branch: it stays open.
  const busy = useMemo(() => {
    const seen = new Set<string>();
    const walk = (node: TreeNode): boolean => {
      const entry = map.entries.get(node.id);
      let any = !!entry && (entry.status !== "idle" || !!entry.bailout);
      for (const child of node.children) if (walk(child)) any = true;
      if (any) seen.add(node.id);
      return any;
    };
    tree.forEach(walk);
    return seen;
  }, [tree, map]);
  const folded = (node: TreeNode, root: boolean) =>
    !root &&
    map.active &&
    inside(node) + 1 > FOLD_OVER &&
    !busy.has(node.id) &&
    !opened.has(node.id);
  const shown = (node: TreeNode, root = false): number =>
    folded(node, root)
      ? 1
      : 1 + node.children.reduce((n, c) => n + shown(c), 0);
  const total = useMemo(() => {
    const count = (nodes: TreeNode[]): number =>
      nodes.reduce((n, node) => n + 1 + count(node.children), 0);
    return count(tree);
  }, [tree]);
  const lens = lensId ? lensFor(tree, lensId, map) : undefined;

  /** A box. In a list it is a cell: the list carries the name, the cell
      its key and its count, and past eight only its count. */
  const box = (node: TreeNode, root: boolean, cell?: "named" | "count") => {
    const entry: MapEntry | undefined = map.entries.get(node.id);
    const status = entry?.status ?? "idle";
    const fold = folded(node, root);
    const reason = fold
      ? `${inside(node)} inside`
      : boxReason(node, entry, map);
    const times = `${node.renders} ${node.renders === 1 ? "time" : "times"}`;
    // Every cell says its key to a screen reader; past eight, not on screen.
    const key = cell ? keyOf(node) : undefined;
    return (
      <div
        key={node.id}
        className="map-box"
        data-status={status}
        data-now={entry?.now || undefined}
        data-folded={fold || undefined}
        data-cell={cell}
        data-xray={hover.id === node.id || undefined}
        data-anchor={`component-${node.id}`}
        style={{ flexGrow: shown(node, root) } as CSSProperties}
      >
        <button
          type="button"
          className="map-head"
          aria-expanded={fold ? false : lensId === node.id}
          aria-label={
            cell
              ? `${node.name}${key ? ` ${key}` : ""}, rendered ${times}${reason ? `: ${reason}` : ""}`
              : undefined
          }
          title={cell ? `${node.name}${key ? ` ${key}` : ""}` : undefined}
          onClick={() => {
            if (fold) setOpened((was) => new Set(was).add(node.id));
            else setLensId(lensId === node.id ? null : node.id);
          }}
        >
          {entry?.order !== undefined && !cell && (
            <span className="map-order" title="The order React called it in">
              {entry.order}
            </span>
          )}
          {cell ? (
            cell === "named" && key && <span className="map-key">{key}</span>
          ) : (
            <code className="map-name">{node.name}</code>
          )}
          <span className="map-renders" title={`Rendered ${times}`}>
            ×{node.renders}
          </span>
          {!cell && reason && <span className="map-reason">{reason}</span>}
        </button>
        {/* A cell of a long list keeps its count only; its lens has the rest. */}
        {!fold && cell !== "count" && node.children.length > 0 && (
          <div className="map-children">{groups(node.children)}</div>
        )}
      </div>
    );
  };
  // Siblings of the same component, side by side, are a list: one name, then
  // a row of equal cells.
  const groups = (nodes: TreeNode[], root = false) => {
    const out: ReactNode[] = [];
    for (let i = 0; i < nodes.length;) {
      let j = i + 1;
      while (j < nodes.length && nodes[j].name === nodes[i].name) j++;
      const run = nodes.slice(i, j);
      if (run.length >= LIST_FROM) {
        const cell = run.length > CELLS_WITH_NAMES ? "count" : "named";
        out.push(
          <div
            key={`list-${run[0].id}`}
            className="map-list"
            style={{
              flexGrow: run.reduce((n, c) => n + shown(c, root), 0),
            }}
          >
            <span className="map-list-name">
              <code>{run[0].name}</code>
              <span className="map-list-count">{run.length}</span>
            </span>
            <div className="map-cells">
              {run.map((n) => box(n, root, cell))}
            </div>
          </div>,
        );
      } else for (const n of run) out.push(box(n, root));
      i = j;
    }
    return out;
  };

  return (
    <section className="panel components-panel" aria-label="Components">
      <div className="panel-heading">
        <h2>
          <Component size={15} /> Components
        </h2>
        <CardHelp card="Components">
          A component is a function React calls. It keeps its hooks in a list,
          in call order. Each box is a component on the page, inside the one
          that renders it, in the colour of what happened to it in this commit.
          Click a box to ask why.
        </CardHelp>
        {/* The four colours that matter, beside the title. */}
        {tree.length > 0 && (
          <ul className="map-legend" aria-label="Colours of the map">
            <li data-status="props">something new</li>
            <li data-status="same">nothing new</li>
            <li data-status="skipped">skipped by memo</li>
            <li data-status="idle">not called</li>
          </ul>
        )}
        <span className="count-badge">{total}</span>
      </div>
      <div className="components-body">
        {tree.length === 0 ? (
          <p className="card-empty">no components yet</p>
        ) : (
          <div
            className="component-map"
            data-active={map.active}
            onPointerOver={(e) => {
              const id =
                e.target instanceof Element
                  ? e.target
                      .closest<HTMLElement>(".map-box")
                      ?.dataset.anchor?.slice("component-".length)
                  : undefined;
              if ((id ?? null) !== hover.id) hover.set(id ?? null);
            }}
            onPointerLeave={() => hover.set(null)}
          >
            {groups(tree, true)}
          </div>
        )}
      </div>
      {lens && lensId && (
        <MapLens
          lens={lens}
          id={lensId}
          at={index}
          onClose={() => setLensId(null)}
        />
      )}
    </section>
  );
}

const boxOf = (id: string) =>
  document.querySelector<HTMLElement>(
    `.component-map [data-anchor="component-${CSS.escape(id)}"]`,
  );

/** Why a box rendered or not, next to the box, over the stage. */
function MapLens({
  lens,
  id,
  at,
  onClose,
}: {
  lens: NonNullable<ReturnType<typeof lensFor>>;
  /** The component whose box the lens stands by. */
  id: string;
  /** The step: the box moves as the commit goes on. */
  at: number;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const title = useId();
  const [place, setPlace] = useState<{ left: number; top: number }>();
  useLayoutEffect(() => {
    const measure = () => {
      const panel = ref.current;
      const anchor = boxOf(id);
      if (!anchor || !panel) return;
      const head = anchor.querySelector(".map-head") ?? anchor;
      const box = head.getBoundingClientRect();
      const own = panel.getBoundingClientRect();
      const below = box.bottom + 6;
      const top =
        below + own.height > window.innerHeight - 8
          ? Math.max(8, box.top - own.height - 6)
          : below;
      const left = Math.min(
        Math.max(8, box.left),
        window.innerWidth - own.width - 8,
      );
      setPlace((was) =>
        was && was.left === left && was.top === top ? was : { left, top },
      );
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [id, at, lens]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // The lens goes first; a card opened from the strip waits its turn.
      e.stopPropagation();
      onClose();
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || boxOf(id)?.contains(target)) return;
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [id, onClose]);
  return createPortal(
    <div
      ref={ref}
      className="map-lens"
      role="dialog"
      aria-labelledby={title}
      data-status={lens.status}
      style={
        place
          ? { left: place.left, top: place.top }
          : { left: 0, top: 0, visibility: "hidden" }
      }
    >
      <div className="lens-head">
        <h3 id={title}>{lens.question}</h3>
        <button
          type="button"
          className="lens-close"
          aria-label="Close"
          onClick={onClose}
        >
          <X size={14} aria-hidden />
        </button>
      </div>
      <span className="lens-answer" data-status={lens.status}>
        {lens.answer}
      </span>
      <p className="lens-sentence">
        <Rich>{lens.sentence}</Rich>
      </p>
      {lens.rows.length > 0 && (
        <table className="lens-rows">
          <tbody>
            {lens.rows.map((row) => (
              <tr
                key={`${row.kind}-${row.name}`}
                data-changed={row.changed || undefined}
              >
                <th scope="row">
                  <span className="lens-kind">
                    {row.kind === "prop" ? "prop" : "state"}
                  </span>
                  {row.name}
                </th>
                <td>
                  {row.before !== undefined && row.changed ? (
                    <>
                      <span className="lens-before">{row.before}</span>
                      {" → "}
                      <span className="lens-after">{row.after}</span>
                    </>
                  ) : (
                    <span className="lens-after">{row.after}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>,
    document.body,
  );
}
