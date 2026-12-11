"use client";
import { useLayoutEffect, useState } from "react";
import {
  referenceRoutes,
  type Box,
  type Reference,
} from "../animation/referenceGeometry";

const awaiting = (element: Element) =>
  element.classList.contains("value-awaiting");
/** Faded with its card, or left out of what a cited card's step names. */
const quiet = (element: Element) =>
  !!element.closest(".card-dimmed") ||
  (!!element.closest(".card-cited") && !element.closest("[data-cited]"));
const EVERYWHERE: Box = {
  left: -Infinity,
  top: -Infinity,
  right: Infinity,
  bottom: Infinity,
};
const NOWHERE: Box = { left: 0, top: 0, right: 0, bottom: 0 };
const clipping = (element: Element) => {
  const style = getComputedStyle(element);
  return /auto|scroll|hidden|clip/.test(
    `${style.overflow} ${style.overflowX} ${style.overflowY}`,
  );
};
/** The list a box scrolls in, inside its card. */
function scrollingParent(element: Element) {
  for (
    let parent = element.parentElement;
    parent && !parent.classList.contains("react-flow__node");
    parent = parent.parentElement
  )
    if (clipping(parent)) return parent;
}
/** How long a change keeps moving things: rows and boxes sliding in. */
const SETTLE_MS = 800;
/** A box smaller than this has not really come into view. */
const SEEN = 14;
const overlap = (a: Box, b: Box): Box | undefined => {
  const box = {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  };
  return box.right > box.left && box.bottom > box.top ? box : undefined;
};

type Arrow = {
  key: string;
  to: string;
  /** The box the reference sits in, when it is an entry of one. */
  from?: string;
  path: string;
  faded: boolean;
  offscreen?: "above" | "below";
};

/**
 * A reference is a way to a box, and it lasts as long as the reference does:
 * these arrows are permanent, not an animation. Two names for one array are
 * two arrows into one box, which is the whole lesson.
 */
export function ReferenceArrows({ revision }: { revision: string }) {
  const [arrows, setArrows] = useState<Arrow[]>([]);
  // The arrows belong to the canvas: drawn in its box and clipped to it, so
  // one whose box has scrolled away can never run over the header or the HUD.
  const [frameBox, setFrameBox] = useState({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  });
  const [hot, setHot] = useState<string>();
  useLayoutEffect(() => {
    const surface = document.querySelector<HTMLElement>("[data-flow-surface]");
    const canvas = surface?.querySelector<HTMLElement>(
      "[data-execution-canvas]",
    );
    if (!surface || !canvas) return;
    let frame = 0;
    const measure = () => {
      const surfaceBox = surface.getBoundingClientRect();
      const view = canvas.getBoundingClientRect();
      // Path coordinates are relative to the canvas, like the svg itself.
      const origin = view;
      setFrameBox({
        left: view.left - surfaceBox.left,
        top: view.top - surfaceBox.top,
        width: view.width,
        height: view.height,
      });
      const canvasBox: Box = view;
      // What a card lets show of an element: every list or card around it
      // that scrolls or clips its contents. The canvas is the camera's part.
      const clips = new Map<Element, Box>();
      const clipOf = (element: Element): Box => {
        const parent = element.parentElement;
        if (!parent || parent === canvas || parent === surface)
          return EVERYWHERE;
        const known = clips.get(parent);
        if (known) return known;
        const outer = parent.classList.contains("react-flow__node")
          ? EVERYWHERE
          : clipOf(parent);
        const clip = !clipping(parent)
          ? outer
          : (overlap(outer, parent.getBoundingClientRect()) ?? NOWHERE);
        clips.set(parent, clip);
        return clip;
      };
      const local = (box: Box): Box => ({
        left: box.left - origin.left,
        top: box.top - origin.top,
        right: box.right - origin.left,
        bottom: box.bottom - origin.top,
      });
      const found: (Omit<Arrow, "path"> & Reference)[] = [];
      surface
        .querySelectorAll<HTMLElement>("[data-ref-to]")
        .forEach((chip, index) => {
          const to = chip.dataset.refTo!;
          const box = surface.querySelector<HTMLElement>(
            `[data-heap-box="${to}"]`,
          );
          // A reference still on its way, or a box not yet made, has no
          // arrow: drawing it would give the answer before the step does.
          if (!box || awaiting(chip) || awaiting(box)) return;
          const a = chip.getBoundingClientRect(),
            b = box.getBoundingClientRect();
          // A name out of sight, in its card or off the canvas, has no arrow.
          const chipView = overlap(clipOf(chip), canvasBox);
          const seenChip = chipView && overlap(a, chipView);
          if (!seenChip || seenChip.bottom - seenChip.top < a.height / 2)
            return;
          const list = clipOf(box);
          const inList = overlap(b, list);
          let target: Reference["target"];
          if (inList && inList.bottom - inList.top >= SEEN) {
            // Off the canvas is the camera's business: no arrow.
            const seen = overlap(inList, canvasBox);
            if (!seen || seen.bottom - seen.top < SEEN) return;
            target = local(seen);
          } else {
            // Scrolled out of its card: point at the edge it went past.
            const edge = b.top < list.top ? "above" : "below";
            const y = edge === "above" ? list.top : list.bottom;
            if (y < view.top || y > view.bottom) return;
            // Across, the list's own room: not its scrollbar.
            const scroller = scrollingParent(box);
            const outer = scroller?.getBoundingClientRect() ?? b;
            const left = outer.left + (scroller?.clientLeft ?? 0);
            const width = scroller?.clientWidth || outer.width;
            target = {
              edge,
              y: y - origin.top,
              left: left - origin.left,
              right: left + width - origin.left,
            };
          }
          const holder = chip.closest<HTMLElement>("[data-heap-box]");
          const row = chip.closest(".variable-row");
          // A map key sits at the left of its row: its arrow drops out under
          // that row, into the gap before the next, rather than under the
          // whole box across every row below it.
          const entryRow = chip.closest<HTMLElement>(".heap-map-row");
          found.push({
            key: `${index}-${to}`,
            to,
            from: holder?.dataset.heapBox,
            holder: entryRow
              ? local(entryRow.getBoundingClientRect())
              : holder
                ? local(holder.getBoundingClientRect())
                : undefined,
            listRight: holder
              ? local(
                  (scrollingParent(holder) ?? holder).getBoundingClientRect(),
                ).right
              : undefined,
            faded: quiet(chip) || quiet(box),
            chip: local(a),
            row: row ? local(row.getBoundingClientRect()) : undefined,
            inHeap: chip.closest(".heap-panel") !== null,
            target,
          });
        });
      const routes = referenceRoutes(found);
      const next: Arrow[] = found.flatMap(({ key, to, from, faded }, i) => {
        const route = routes[i];
        return route ? [{ key, to, from, faded, ...route }] : [];
      });
      setArrows(next);
    };
    // Rows and boxes slide into place after whatever added or moved them, so
    // keep measuring for a moment after each change, until they settle.
    let until = 0;
    const tick = () => {
      measure();
      frame = performance.now() < until ? requestAnimationFrame(tick) : 0;
    };
    const schedule = () => {
      until = performance.now() + SETTLE_MS;
      if (!frame) frame = requestAnimationFrame(tick);
    };
    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(surface);
    surface.querySelectorAll(".panel").forEach((e) => observer.observe(e));
    // A class that changes, and a row, chip or box that comes or goes.
    const changes = new MutationObserver(schedule);
    changes.observe(surface, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "data-focus-path"],
    });
    const over = (e: PointerEvent) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>(
        "[data-ref-to], [data-heap-box]",
      );
      setHot(target?.dataset.refTo ?? target?.dataset.heapBox);
    };
    // Leaving the canvas lets go too; nothing else would clear it.
    const leave = () => setHot(undefined);
    surface.addEventListener("pointerover", over);
    surface.addEventListener("pointerleave", leave);
    surface.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    window.addEventListener("underhood:canvas-layout", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      changes.disconnect();
      surface.removeEventListener("pointerover", over);
      surface.removeEventListener("pointerleave", leave);
      surface.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("underhood:canvas-layout", schedule);
    };
  }, [revision]);
  if (!arrows.length) return null;
  return (
    <svg className="reference-arrows" aria-hidden="true" style={frameBox}>
      <defs>
        <marker
          id="reference-head"
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="7"
          markerHeight="7"
          orient="auto"
        >
          <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" fill="context-stroke" />
        </marker>
      </defs>
      {arrows.map((arrow) => (
        <path
          key={arrow.key}
          d={arrow.path}
          // Touching a box lights every arrow that reaches it and every one
          // that leaves it for another box.
          data-hot={!!hot && (hot === arrow.to || hot === arrow.from)}
          data-faded={arrow.faded}
          data-offscreen={arrow.offscreen}
          markerEnd="url(#reference-head)"
        />
      ))}
    </svg>
  );
}
