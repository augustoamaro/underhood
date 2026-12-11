"use client";
import { Arrowed } from "../components/Arrowed";
import { useLayoutEffect, useState } from "react";
import { motion, useTransform } from "framer-motion";
import { Check } from "lucide-react";
import { useJourney } from "../animation/useJourney";
import {
  travelProgress,
  type Transfer,
} from "../animation/animationController";
import {
  pointOnRail,
  railFromPoints,
  withStubs,
  type Rail,
} from "../animation/railGeometry";
import { routeAroundPanels, visiblePanelRect } from "../animation/panelRouting";
import { transferValue } from "./TransferDock";

/** Gap between a card and the rail's socket, and the straight run before a turn. */
const EDGE = 6;
const PORT = 24;
const SNAP = 32;
type Connection = {
  rail: Rail;
  /** Within one card the value simply travels: no rail, no sockets. */
  bare?: boolean;
  source: { x: number; y: number; width: number; height: number };
  target: { x: number; y: number; width: number; height: number };
};
function RailPacket({
  connection,
  transfer,
  index,
  step,
}: {
  connection: Connection;
  transfer: Transfer;
  index: number;
  step?: Caption;
}) {
  const journey = useJourney();
  const progress = useTransform(journey.elapsed, (t) =>
    travelProgress(t, index, journey.travels),
  );
  const x = useTransform(progress, (p) => pointOnRail(connection.rail, p).x);
  const y = useTransform(progress, (p) => pointOnRail(connection.rail, p).y);
  const received =
    journey.phase === "receive" ||
    journey.phase === "resolve" ||
    journey.settled;
  const start = connection.rail.points[0],
    end = connection.rail.points.at(-1)!;
  return (
    <div
      className={`mechanical-connection tone-${transfer.tone}`}
      data-transfer-from={transfer.from}
      data-transfer-to={transfer.to}
    >
      <svg
        className="connection-svg"
        data-bare={connection.bare ? "true" : undefined}
      >
        <path className="rail-track-shadow" d={connection.rail.path} />
        <path className="rail-track" d={connection.rail.path} />
        <motion.path
          className="rail-current"
          d={connection.rail.path}
          style={{ pathLength: progress }}
        />
        <circle
          cx={start.x}
          cy={start.y}
          r="5"
          className="rail-socket source-socket"
        />
        <circle cx={start.x} cy={start.y} r="1.5" fill="currentColor" />
        <circle
          cx={end.x}
          cy={end.y}
          r="5"
          className={`rail-socket ${received ? "socket-received" : ""}`}
        />
        <rect
          x={connection.source.x - 4}
          y={connection.source.y - 4}
          width={connection.source.width + 8}
          height={connection.source.height + 8}
          rx="5"
          className={`anchor-bracket ${journey.phase === "source" ? "bracket-engaged" : ""}`}
        />
        <rect
          x={connection.target.x - 4}
          y={connection.target.y - 4}
          width={connection.target.width + 8}
          height={connection.target.height + 8}
          rx="5"
          className={`anchor-bracket ${received ? "bracket-engaged" : ""}`}
        />
      </svg>
      <div
        className={`endpoint-tag source-tag ${journey.phase === "source" ? "tag-engaged" : ""}`}
        style={{
          left: connection.source.x - 13,
          top: connection.source.y - 13,
        }}
      >
        1
      </div>
      <div
        className={`endpoint-tag target-tag ${received ? "tag-engaged" : ""}`}
        style={{
          left: connection.target.x - 13,
          top: connection.target.y - 13,
        }}
      >
        {received ? <Check size={11} /> : "2"}
      </div>
      {!journey.reduced &&
        (journey.phase === "source" ||
          journey.phase === "travel" ||
          journey.phase === "receive") && (
          <motion.div
            className={`rail-packet ${journey.phase === "source" ? "packet-docked" : ""} ${journey.phase === "receive" ? "packet-dissolving" : ""}`}
            style={{ x, y }}
          >
            <code>
              <Arrowed>{transferValue(transfer)}</Arrowed>
            </code>
            {step && (
              <span className="packet-caption">
                <b>{step.name}</b>
                {step.line && <span>{step.line}</span>}
              </span>
            )}
          </motion.div>
        )}
    </div>
  );
}
/** What the moving value says about its step: the step's name, and the
    line it is on. */
type Caption = { name: string; line?: string };
export function MovingValue({ step }: { step?: Caption }) {
  const journey = useJourney();
  const transfer = journey.transfers[journey.active];
  const [measured, setMeasured] = useState<{
    key: string;
    connection: Connection;
  }>();
  const measureKey = `${journey.runKey}-${journey.active}`;
  // Stable for the whole step, so the measuring effect does not restart with
  // every tick of the journey.
  const { reportRail, active } = journey;
  useLayoutEffect(() => {
    if (!transfer) return;
    const surface = document.querySelector<HTMLElement>("[data-flow-surface]");
    if (!surface) return;
    let frame = 0;
    const marked = new Set<HTMLElement>();
    const measure = () => {
      const anchors = new Map(
        [...surface.querySelectorAll<HTMLElement>("[data-anchor]")].map((e) => [
          e.dataset.anchor,
          e,
        ]),
      );
      const select = (anchor: string) => anchors.get(anchor);
      const from = select(transfer.from),
        to = select(transfer.to);
      if (!from || !to) return;
      observer.observe(from);
      observer.observe(to);
      const sourcePanel = from.closest<HTMLElement>(".panel"),
        targetPanel = to.closest<HTMLElement>(".panel");
      for (const [panel, role] of [
        [sourcePanel, "source"],
        [targetPanel, "target"],
      ] as const) {
        if (panel) {
          panel.classList.add(`journey-${role}-panel`);
          marked.add(panel);
        }
      }
      const rect = surface.getBoundingClientRect();
      const relative = (element: HTMLElement) => {
        const r = element.getBoundingClientRect();
        const viewport = element
          .closest<HTMLElement>(
            ".code-scroll, .memory-scroll, .console-content, .input-history, .stack-body",
          )
          ?.getBoundingClientRect();
        const left = viewport ? Math.max(r.left, viewport.left + 1) : r.left;
        const right = viewport
          ? Math.min(r.right, viewport.right - 10)
          : r.right;
        const top = viewport ? Math.max(r.top, viewport.top + 1) : r.top;
        const bottom = viewport
          ? Math.min(r.bottom, viewport.bottom - 1)
          : r.bottom;
        return {
          x: left - rect.left,
          y: top - rect.top,
          width: Math.max(0, right - left),
          height: Math.max(0, bottom - top),
        };
      };
      const source = relative(from),
        target = relative(to);
      const a = sourcePanel ? relative(sourcePanel) : source;
      const b = targetPanel ? relative(targetPanel) : target;
      // Connect the outside edges of cards; the value itself is identified by
      // a bracket inside each card. Rails never cross card text.
      const clamp = (n: number, min: number, max: number) =>
        Math.max(min, Math.min(max, n));
      let sy = clamp(
        source.y + source.height / 2,
        a.y + 22,
        a.y + a.height - 16,
      );
      let ty = clamp(
        target.y + target.height / 2,
        b.y + 22,
        b.y + b.height - 16,
      );
      let sx = clamp(source.x + source.width / 2, a.x + 24, a.x + a.width - 24);
      let tx = clamp(target.x + target.width / 2, b.x + 24, b.x + b.width - 24);
      // A value that stays inside its card needs no connection drawn: the two
      // places are in plain sight, and the value crossing between them says it.
      if (sourcePanel && sourcePanel === targetPanel) {
        const centre = (r: typeof source) => ({
          x: r.x + r.width / 2,
          y: r.y + r.height / 2,
        });
        const direct = railFromPoints([centre(source), centre(target)]);
        reportRail(active, direct.length);
        setMeasured({
          key: measureKey,
          connection: {
            rail: direct,
            source,
            target,
            bare: true,
          },
        });
        return;
      }
      // Nearly aligned ends meet on one line: a straight rail beats a tiny jog.
      const besideEachOther = b.x >= a.x + a.width || a.x >= b.x + b.width;
      if (besideEachOther && Math.abs(sy - ty) < SNAP) {
        const low = Math.max(a.y, b.y) + 22,
          high = Math.min(a.y + a.height, b.y + b.height) - 16;
        if (low <= high) sy = ty = clamp((sy + ty) / 2, low, high);
      } else if (!besideEachOther && Math.abs(sx - tx) < SNAP) {
        const low = Math.max(a.x, b.x) + 24,
          high = Math.min(a.x + a.width, b.x + b.width) - 24;
        if (low <= high) sx = tx = clamp((sx + tx) / 2, low, high);
      }
      const canvas = surface.querySelector<HTMLElement>(
        "[data-execution-canvas]",
      );
      if (canvas) {
        const view = relative(canvas);
        for (const [element, box] of [
          [from, source],
          [to, target],
        ] as const) {
          if (
            element.closest("[data-execution-canvas]") &&
            (box.x + box.width < view.x ||
              box.x > view.x + view.width ||
              box.y + box.height < view.y ||
              box.y > view.y + view.height)
          ) {
            setMeasured(undefined);
            return;
          }
        }
      }
      const canvasRect = canvas ? relative(canvas) : undefined;
      // With Focus path on, the other cards fade out. A rail that swerved
      // around a card nobody can see would read as a detour around nothing.
      const obstacles = [
        ...surface.querySelectorAll<HTMLElement>(
          ".panel, .transport-controls, .canvas-tools, .current-step, .timeline-panel",
        ),
      ].flatMap((element) => {
        if (element.closest(".card-dimmed")) return [];
        const box = relative(element);
        const visible =
          canvasRect && element.closest("[data-execution-canvas]")
            ? visiblePanelRect(box, canvasRect)
            : box;
        return visible ? [visible] : [];
      });
      const bounds =
        canvas &&
        from.closest("[data-execution-canvas]") &&
        to.closest("[data-execution-canvas]")
          ? canvasRect
          : { x: 0, y: 0, width: rect.width, height: rect.height };
      // A rail meets its card at the edge, runs straight out to a port, and
      // only then may turn: it never travels alongside the card it just left.
      type Side = "left" | "right" | "top" | "bottom";
      const sides: Side[] = ["left", "right", "top", "bottom"];
      const outside = (
        box: typeof a,
        side: Side,
        along: { x: number; y: number },
        distance: number,
      ) =>
        side === "left"
          ? { x: box.x - distance, y: along.y }
          : side === "right"
            ? { x: box.x + box.width + distance, y: along.y }
            : side === "top"
              ? { x: along.x, y: box.y - distance }
              : { x: along.x, y: box.y + box.height + distance };
      const preferred: [Side, Side] =
        sourcePanel === targetPanel
          ? ["right", "right"]
          : b.x >= a.x + a.width
            ? ["right", "left"]
            : a.x >= b.x + b.width
              ? ["left", "right"]
              : b.y >= a.y + a.height
                ? ["bottom", "top"]
                : ["top", "bottom"];
      const span = (pair: [Side, Side]) => {
        const start = outside(a, pair[0], { x: sx, y: sy }, PORT),
          end = outside(b, pair[1], { x: tx, y: ty }, PORT);
        return Math.abs(start.x - end.x) + Math.abs(start.y - end.y);
      };
      const pairs = [
        preferred,
        ...sides
          .flatMap((s) => sides.map((t): [Side, Side] => [s, t]))
          .sort((p, q) => span(p) - span(q)),
      ];
      let rail: Rail | undefined;
      for (const [sourceSide, targetSide] of pairs) {
        const startPort = outside(a, sourceSide, { x: sx, y: sy }, PORT),
          endPort = outside(b, targetSide, { x: tx, y: ty }, PORT);
        const routed = routeAroundPanels(startPort, endPort, obstacles, bounds);
        if (!routed) continue;
        rail = withStubs(
          outside(a, sourceSide, { x: sx, y: sy }, EDGE),
          startPort,
          routed,
          endPort,
          outside(b, targetSide, { x: tx, y: ty }, EDGE),
        );
        break;
      }
      if (!rail) {
        setMeasured(undefined);
        return;
      }
      reportRail(active, rail.length);
      setMeasured({ key: measureKey, connection: { rail, source, target } });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    schedule();
    // Focus path changes which cards are in the way.
    const focusObserver = new MutationObserver(schedule);
    focusObserver.observe(surface, {
      attributes: true,
      attributeFilter: ["data-focus-path"],
    });
    const observer = new ResizeObserver(schedule);
    observer.observe(surface);
    surface.querySelectorAll(".panel").forEach((e) => observer.observe(e));
    surface.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    window.addEventListener("underhood:canvas-layout", schedule);
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      focusObserver.disconnect();
      surface.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("underhood:canvas-layout", schedule);
      window.removeEventListener("scroll", schedule);
      marked.forEach((p) =>
        p.classList.remove("journey-source-panel", "journey-target-panel"),
      );
    };
  }, [transfer, measureKey, reportRail, active]);
  if (!transfer || measured?.key !== measureKey) return null;
  return (
    <div
      className="connection-layer"
      aria-hidden="true"
      data-testid="connection-layer"
    >
      <RailPacket
        key={measureKey}
        connection={measured.connection}
        transfer={transfer}
        index={journey.active}
        step={step}
      />
    </div>
  );
}
