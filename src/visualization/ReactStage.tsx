"use client";
import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Boxes,
  Database,
  Layers,
  ListChecks,
  ListTree,
  MessageSquare,
  Table2,
  Terminal,
  Timer,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import { useJourney } from "../animation/useJourney";
import { notifyLayout, type CardArea } from "../animation/canvasLayout";
import { CardFrame, cardTitles, type CanvasProps } from "./ExecutionCanvas";
import { StageFocus } from "./stageFocus";

/** The cards that wait at the side, and the short name on each tab. */
const STRIP: { area: CardArea; name: string; icon: LucideIcon }[] = [
  { area: "steps", name: "Steps", icon: ListChecks },
  { area: "console", name: "Console", icon: Terminal },
  { area: "dom", name: "DOM", icon: ListTree },
  { area: "memory", name: "Memory", icon: Database },
  { area: "heap", name: "Heap", icon: Boxes },
  { area: "loop", name: "Event loop", icon: Timer },
  { area: "evaluation", name: "Lab", icon: Workflow },
  { area: "stack", name: "Stack", icon: Layers },
  { area: "input", name: "Input", icon: MessageSquare },
  { area: "table", name: "Table", icon: Table2 },
];

/**
 * React mode's stage: no pan, no zoom. What React does on the left (the
 * components, then the code), what the user sees on the right, the rail and
 * the step above them. Every other card waits in the strip, and comes
 * forward when the learner opens it or the step cites it.
 */
export function ReactStage(
  p: CanvasProps & {
    /** The phase rail. */
    rail: ReactNode;
    /** The current step, under the rail; phones keep it at the bottom. */
    caption?: ReactNode;
    /** Under the stage: the commits so far, and the ideas seen. */
    recap?: ReactNode;
  },
) {
  const journey = useJourney();
  const transfer = journey.transfers[journey.active];
  const present: Partial<Record<CardArea, boolean>> = {
    steps: true,
    console: true,
    dom: !!p.domPanel,
    memory: true,
    heap: !!p.heapPanel,
    loop: !!p.loopPanel,
    evaluation: true,
    stack: true,
    input: !!p.inputPanel,
    table: !!p.tablePanel,
  };
  const strip = STRIP.filter((s) => present[s.area]);
  const inStrip = (area?: string) => strip.find((s) => s.area === area)?.area;
  // The step's journey ends, or starts, in a card of the strip: it comes
  // forward for the step, and goes back when the step moves on.
  // A timer set or taken out moves no value, but it is the event loop's
  // work: an effect's setTimeout goes there, out of React.
  const queue =
    p.event?.type === "queued" || p.event?.type === "dequeued"
      ? inStrip("loop")
      : undefined;
  const cited = p.awaitingInput
    ? inStrip("input")
    : (inStrip(transfer?.toArea) ?? inStrip(transfer?.fromArea) ?? queue);
  const [pinned, setPinned] = useState<CardArea | null>(null);
  const open = (pinned && inStrip(pinned)) || cited;
  useEffect(() => {
    const frame = requestAnimationFrame(notifyLayout);
    return () => cancelAnimationFrame(frame);
  }, [open]);
  // Escape puts a card the learner opened back, from anywhere but a field
  // or a dialog.
  useEffect(() => {
    if (!pinned) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        e.key !== "Escape" ||
        target.closest?.("input, textarea, select, [data-owns-keys]") ||
        document.querySelector(
          'dialog[open], [role="dialog"][aria-modal="true"]',
        )
      )
        return;
      setPinned(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pinned]);
  return (
    <StageFocus>
      <div className="react-stage" data-editing={p.editing}>
        <div className="stage-rail">{p.rail}</div>
        {p.caption && <div className="stage-caption">{p.caption}</div>}
        <div className="stage-left">
          <div className="stage-slot stage-map">
            <CardFrame area="components" p={p} />
          </div>
          <div className="stage-slot stage-code">
            <CardFrame area="code" p={p} />
          </div>
        </div>
        <div className="stage-slot stage-page">
          <CardFrame area="browser" p={p} />
        </div>
        {p.recap && !p.editing && p.recap}
        <nav className="stage-strip" aria-label="More cards">
          {strip.map(({ area, name, icon: Icon }) => (
            <button
              key={area}
              type="button"
              className="strip-tab"
              aria-pressed={open === area}
              data-cited={cited === area || undefined}
              title={
                pinned === area
                  ? `Put ${cardTitles[area]} back`
                  : `Show ${cardTitles[area]}`
              }
              onClick={() => setPinned(pinned === area ? null : area)}
            >
              <Icon size={16} aria-hidden />
              <span>{name}</span>
            </button>
          ))}
        </nav>
        <AnimatePresence>
          {open && (
            <motion.section
              key={open}
              className="stage-drawer"
              aria-label={cardTitles[open]}
              data-pinned={pinned === open}
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 18 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              {pinned === open && (
                <button
                  type="button"
                  className="drawer-close"
                  aria-label={`Put ${cardTitles[open]} back`}
                  title={`Put ${cardTitles[open]} back`}
                  onClick={() => setPinned(null)}
                >
                  <X size={15} aria-hidden />
                </button>
              )}
              <CardFrame area={open} p={p} />
            </motion.section>
          )}
        </AnimatePresence>
      </div>
    </StageFocus>
  );
}
