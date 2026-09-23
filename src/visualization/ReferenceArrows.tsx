"use client";
import { useLayoutEffect, useState } from "react";
import {
  referencePaths,
  type ReferenceEnds,
} from "../animation/referenceGeometry";

type Arrow = {
  key: string;
  to: string;
  /** The box the reference sits in, when it is an entry of one. */
  from?: string;
  path: string;
  faded: boolean;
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
      const inside = (r: DOMRect) =>
        r.right > view.left &&
        r.left < view.right &&
        r.bottom > view.top &&
        r.top < view.bottom;
      const found: (Omit<Arrow, "path"> & ReferenceEnds)[] = [];
      surface
        .querySelectorAll<HTMLElement>("[data-ref-to]")
        .forEach((chip, index) => {
          const to = chip.dataset.refTo!;
          const box = surface.querySelector<HTMLElement>(
            `[data-heap-box="${to}"]`,
          );
          if (!box) return;
          const a = chip.getBoundingClientRect(),
            b = box.getBoundingClientRect();
          if (!inside(a) || !inside(b)) return;
          // Leave from the side of the chip that faces the box.
          const leftward = b.left + b.width / 2 < a.left;
          const sameCard = chip.closest(".heap-panel") !== null;
          found.push({
            key: `${index}-${to}`,
            to,
            from: chip.closest<HTMLElement>("[data-heap-box]")?.dataset.heapBox,
            faded:
              !!chip.closest(".card-dimmed") || !!box.closest(".card-dimmed"),
            x1: (leftward ? a.left : a.right) - origin.left,
            y1: a.top + a.height / 2 - origin.top,
            x2:
              (sameCard ? b.right : leftward ? b.right : b.left) - origin.left,
            top: b.top - origin.top,
            height: b.height,
            leftward,
            sameCard,
          });
        });
      const paths = referencePaths(found);
      const next: Arrow[] = found.map(({ key, to, from, faded }, i) => ({
        key,
        to,
        from,
        faded,
        path: paths[i],
      }));
      setArrows(next);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(surface);
    surface.querySelectorAll(".panel").forEach((e) => observer.observe(e));
    const attributes = new MutationObserver(schedule);
    attributes.observe(surface, {
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "data-focus-path"],
    });
    const over = (e: PointerEvent) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>(
        "[data-ref-to], [data-heap-box]",
      );
      setHot(target?.dataset.refTo ?? target?.dataset.heapBox);
    };
    surface.addEventListener("pointerover", over);
    surface.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    window.addEventListener("underhood:canvas-layout", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      attributes.disconnect();
      surface.removeEventListener("pointerover", over);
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
          data-hot={hot === arrow.to || hot === arrow.from}
          data-faded={arrow.faded}
          markerEnd="url(#reference-head)"
        />
      ))}
    </svg>
  );
}
