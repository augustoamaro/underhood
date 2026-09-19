"use client";
import { useLayoutEffect, useState } from "react";
import { motion, useTransform } from "framer-motion";
import { Check } from "lucide-react";
import { useJourney } from "../animation/useJourney";
import {
  travelProgress,
  type Transfer,
} from "../animation/animationController";
import { pointOnRail, type Rail } from "../animation/railGeometry";
import { routeAroundPanels, visiblePanelRect } from "../animation/panelRouting";
import { transferValue } from "./TransferDock";

type Connection = {
  rail: Rail;
  source: { x: number; y: number; width: number; height: number };
  target: { x: number; y: number; width: number; height: number };
};
function RailPacket({
  connection,
  transfer,
  index,
}: {
  connection: Connection;
  transfer: Transfer;
  index: number;
}) {
  const journey = useJourney();
  const progress = useTransform(journey.elapsed, (t) =>
    travelProgress(t, index),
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
      <svg className="connection-svg">
        <path className="rail-track-shadow" d={connection.rail.path} />
        <path className="rail-track" d={connection.rail.path} />
        <motion.path
          className="rail-current"
          d={connection.rail.path}
          style={{ pathLength: progress }}
        />
        {connection.rail.points.slice(1, -1).map((p, i) => (
          <rect
            key={i}
            x={p.x - 2.5}
            y={p.y - 2.5}
            width="5"
            height="5"
            rx="1"
            className="rail-joint"
          />
        ))}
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
        style={{ left: connection.source.x, top: connection.source.y - 22 }}
      >
        1 <span>source</span>
      </div>
      <div
        className={`endpoint-tag target-tag ${received ? "tag-engaged" : ""}`}
        style={{ left: connection.target.x, top: connection.target.y - 22 }}
      >
        {received ? <Check size={10} /> : "2"}{" "}
        <span>{received ? "received" : "destination"}</span>
      </div>
      {!journey.reduced &&
        (journey.phase === "source" || journey.phase === "travel") && (
          <motion.div
            className={`rail-packet ${journey.phase === "source" ? "packet-docked" : ""}`}
            style={{ x, y }}
          >
            <span className="packet-grip" />
            <span className="packet-label">{transfer.label}</span>
            <code>{transferValue(transfer)}</code>
            <span className="packet-grip" />
          </motion.div>
        )}
    </div>
  );
}
export function MovingValue() {
  const journey = useJourney();
  const transfer = journey.transfers[journey.active];
  const [measured, setMeasured] = useState<{
    key: string;
    connection: Connection;
  }>();
  const measureKey = `${journey.runKey}-${journey.active}`;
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
      const sy = clamp(
        source.y + source.height / 2,
        a.y + 22,
        a.y + a.height - 16,
      );
      const ty = clamp(
        target.y + target.height / 2,
        b.y + 22,
        b.y + b.height - 16,
      );
      const sx = clamp(
        source.x + source.width / 2,
        a.x + 24,
        a.x + a.width - 24,
      );
      const tx = clamp(
        target.x + target.width / 2,
        b.x + 24,
        b.x + b.width - 24,
      );
      const samePanel = sourcePanel === targetPanel;
      let fromPoint, toPoint;
      if (samePanel) {
        const x = a.x + a.width + 9;
        fromPoint = { x, y: sy };
        toPoint = { x, y: ty };
      } else if (b.x >= a.x + a.width) {
        fromPoint = { x: a.x + a.width + 9, y: sy };
        toPoint = { x: b.x - 9, y: ty };
      } else if (a.x >= b.x + b.width) {
        fromPoint = { x: a.x - 9, y: sy };
        toPoint = { x: b.x + b.width + 9, y: ty };
      } else if (b.y >= a.y + a.height) {
        fromPoint = { x: sx, y: a.y + a.height + 9 };
        toPoint = { x: tx, y: b.y - 9 };
      } else {
        fromPoint = { x: sx, y: a.y - 9 };
        toPoint = { x: tx, y: b.y + b.height + 9 };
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
      const obstacles = [
        ...surface.querySelectorAll<HTMLElement>(
          ".panel, .transport-controls, .canvas-tools, .current-step, .timeline-panel",
        ),
      ].flatMap((element) => {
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
      let rail = routeAroundPanels(fromPoint, toPoint, obstacles, bounds);
      if (!rail) {
        // Nearby cards can obscure a preferred side port. Try their other edges
        // rather than dropping the transfer or drawing through a card.
        const sourcePorts = [
          { x: a.x - 9, y: sy },
          { x: a.x + a.width + 9, y: sy },
          { x: sx, y: a.y - 9 },
          { x: sx, y: a.y + a.height + 9 },
        ];
        const targetPorts = [
          { x: b.x - 9, y: ty },
          { x: b.x + b.width + 9, y: ty },
          { x: tx, y: b.y - 9 },
          { x: tx, y: b.y + b.height + 9 },
        ];
        const candidates = sourcePorts
          .flatMap((start) => targetPorts.map((end) => ({ start, end })))
          .sort(
            (a, b) =>
              Math.abs(a.start.x - a.end.x) +
              Math.abs(a.start.y - a.end.y) -
              (Math.abs(b.start.x - b.end.x) + Math.abs(b.start.y - b.end.y)),
          );
        for (const { start, end } of candidates) {
          rail = routeAroundPanels(start, end, obstacles, bounds);
          if (rail) break;
        }
      }
      if (!rail) {
        setMeasured(undefined);
        return;
      }
      setMeasured({ key: measureKey, connection: { rail, source, target } });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    schedule();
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
      surface.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("underhood:canvas-layout", schedule);
      window.removeEventListener("scroll", schedule);
      marked.forEach((p) =>
        p.classList.remove("journey-source-panel", "journey-target-panel"),
      );
    };
  }, [transfer, measureKey]);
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
      />
    </div>
  );
}
