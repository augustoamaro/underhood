"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { interpret } from "../interpreter/interpreter";
import { initialState, type Interaction } from "../trace/events";
import {
  entersBreakpoint,
  nextBreakpoint,
  nextLine,
} from "../trace/breakpoints";
import { predictionFor } from "../trace/prediction";
import {
  nextReactStep,
  previousReactStep,
  skippedBefore,
} from "../trace/reactSteps";
import { activeLoop } from "../trace/loops";
import { useJourneyClock } from "../animation/useJourney";

export const INTERACTION_LIMIT = 60;

/** Playback owns the cursor and recorded inputs; the editor only supplies source. */
export function useExecutionSession(
  code: string,
  editing: boolean,
  helpOpen: boolean,
  breakpoints: ReadonlySet<number>,
  predicting: boolean,
  mode: "js" | "react" = "js",
  /** React mode: Step, Back and Play stop only where React does something. */
  reactSteps = false,
) {
  const [inputs, setInputs] = useState<(string | null)[]>([]);
  // React mode: the learner's clicks, recorded so a replay repeats them.
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [revision, setRevision] = useState(0);
  const [motionPaused, setMotionPaused] = useState(false);
  const [restoring, setRestoring] = useState(false);
  // Predict mode: the step waiting for a guess, and the ones already asked
  // about in this run (going back and forth does not ask twice).
  const [asking, setAsking] = useState<number>();
  const [asked, setAsked] = useState<ReadonlySet<number>>(new Set());
  const [score, setScore] = useState({ right: 0, total: 0 });
  const trace = useMemo(
    () => interpret(code, { inputs, mode, interactions }),
    [code, inputs, mode, interactions],
  );
  const step = trace.steps[index];
  const event = step?.event;
  const journey = useJourneyClock(
    event,
    `${revision}-${index}`,
    speed,
    motionPaused || editing || helpOpen,
    restoring,
    step?.state,
  );
  const state = step?.state ?? initialState;
  const atEnd = index >= trace.steps.length - 1;
  const interactionLimitReached =
    !!trace.pendingInteraction &&
    atEnd &&
    interactions.length >= INTERACTION_LIMIT;
  const pendingInput = atEnd ? trace.pendingInput : undefined;
  // A program that fails on its own can still be watched up to its error;
  // one that cannot run (a syntax error, a visualizer limit) cannot.
  const blocked = !!trace.error && trace.error.kind !== "runtime";
  const canNext = !atEnd && !blocked && !editing;
  const done = event?.type === "complete" || event?.type === "error";
  const hasInput = trace.steps.some((s) => s.event.type === "input-request");
  const loop = useMemo(
    () => activeLoop(trace.steps, index),
    [trace.steps, index],
  );
  const loopKind = loop && "loopKind" in loop ? loop.loopKind : undefined;
  const onlyReact = mode === "react" && reactSteps;
  // Where Step goes, and Back: the next step, or the next React step.
  const ahead = useCallback(
    (from: number) => (onlyReact ? nextReactStep(trace.steps, from) : from + 1),
    [onlyReact, trace.steps],
  );
  const skipped = onlyReact ? skippedBefore(trace.steps, index) : undefined;

  const mustAsk = useCallback(
    (to: number) =>
      predicting && !asked.has(to) && !!predictionFor(trace.steps[to]?.event),
    [predicting, asked, trace.steps],
  );
  const next = useCallback(() => {
    setMotionPaused(false);
    setRestoring(false);
    setPlaying(false);
    const to = canNext ? ahead(index) : undefined;
    if (to === undefined) return;
    if (mustAsk(to)) {
      setAsking(to);
      return;
    }
    setIndex(Math.min(trace.steps.length - 1, to));
    setRevision((r) => r + 1);
  }, [canNext, trace.steps.length, mustAsk, index, ahead]);
  const seek = useCallback((to: number) => {
    setRestoring(true);
    setMotionPaused(false);
    setPlaying(false);
    setIndex(to);
    setRevision((r) => r + 1);
  }, []);
  const previous = useCallback(
    () =>
      seek(
        onlyReact
          ? previousReactStep(trace.steps, index)
          : Math.max(-1, index - 1),
      ),
    [seek, index, onlyReact, trace.steps],
  );
  const reset = useCallback(() => {
    setMotionPaused(false);
    setRestoring(false);
    setPlaying(false);
    setIndex(-1);
    setInputs([]);
    setInteractions([]);
    setAsking(undefined);
    setAsked(new Set());
    setScore({ right: 0, total: 0 });
    setRevision((r) => r + 1);
  }, []);
  const togglePlay = useCallback(() => {
    if (blocked || editing) return;
    if (playing) {
      setMotionPaused(true);
      setPlaying(false);
      return;
    }
    if (pendingInput && journey.settled) return;
    setMotionPaused(false);
    if (restoring) {
      setRestoring(false);
      setRevision((r) => r + 1);
    }
    if ((atEnd && !pendingInput) || index === -1) {
      setIndex(0);
      setRevision((r) => r + 1);
    }
    setPlaying(true);
  }, [
    blocked,
    editing,
    pendingInput,
    journey.settled,
    playing,
    restoring,
    atEnd,
    index,
  ]);
  useEffect(() => {
    if (!playing || !journey.settled || asking !== undefined) return;
    const timer = window.setTimeout(() => {
      const to = ahead(index);
      if (index >= trace.steps.length - 1 || to === undefined) {
        // A waiting prompt only suspends playback; answering it resumes.
        if (!trace.pendingInput) setPlaying(false);
      } else if (mustAsk(to)) {
        // Playback waits for the guess and carries on afterwards.
        setAsking(to);
      } else {
        setRestoring(false);
        setIndex(to);
        setRevision((r) => r + 1);
        // Arriving at a marked line is where the learner asked to stop.
        if (entersBreakpoint(trace.steps, to, breakpoints)) setPlaying(false);
      }
    }, 450 / speed);
    return () => window.clearTimeout(timer);
  }, [
    playing,
    journey.settled,
    index,
    speed,
    trace.steps,
    trace.pendingInput,
    breakpoints,
    mustAsk,
    asking,
    ahead,
  ]);
  const breakpointAhead = nextBreakpoint(trace.steps, index, breakpoints);
  function runToBreakpoint() {
    if (breakpointAhead !== undefined && !editing && !blocked)
      seek(breakpointAhead);
  }
  // The rest of a line at once. Unlike a seek, the line's last step still
  // plays, so the value it produced is seen landing; Predict does not ask
  // about the steps in between, as with a breakpoint jump.
  const lineAhead = canNext
    ? nextLine(trace.steps, index, breakpoints)
    : undefined;
  const nextLineStep = useCallback(() => {
    if (lineAhead === undefined) return;
    setMotionPaused(false);
    setRestoring(false);
    setPlaying(false);
    setIndex(lineAhead);
    setRevision((r) => r + 1);
  }, [lineAhead]);
  function answerPrediction(outcome: "right" | "wrong" | "skipped") {
    if (asking === undefined) return;
    setAsked((current) => new Set(current).add(asking));
    if (outcome !== "skipped")
      setScore((s) => ({
        right: s.right + (outcome === "right" ? 1 : 0),
        total: s.total + 1,
      }));
    setRestoring(false);
    setIndex(asking);
    setRevision((r) => r + 1);
    setAsking(undefined);
  }
  function replayStep() {
    setPlaying(false);
    setMotionPaused(false);
    setRestoring(false);
    setRevision((r) => r + 1);
  }
  /** A click on the page: it takes the place of the step that was waiting. */
  function interact(action: Interaction) {
    if (!trace.pendingInteraction || !atEnd || editing) return;
    // Every key typed is one interaction, so the room is generous.
    if (interactionLimitReached) return;
    setInteractions((previous) => [...previous, action]);
    setRestoring(false);
    setMotionPaused(false);
    setRevision((r) => r + 1);
    setPlaying(true);
  }
  function answerInput(value: string | null) {
    if (!pendingInput || editing) return;
    setInputs((previous) =>
      previous.length === pendingInput.index ? [...previous, value] : previous,
    );
    setIndex(index + 1);
    setRestoring(false);
    setMotionPaused(false);
    setRevision((r) => r + 1);
  }
  useEffect(() => {
    // :focus-visible cannot tell these apart; it matches after any key press.
    let tabbedIntoCard = false;
    const handlePointer = () => {
      tabbedIntoCard = false;
    };
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.key === "Tab") tabbedIntoCard = true;
      if (
        document.querySelector(
          'dialog[open], [role="dialog"][aria-modal="true"]',
        ) ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
        target.isContentEditable ||
        target.closest("[data-owns-keys]") ||
        // A card reached with Tab owns the arrow keys (they move it). A card
        // that was merely clicked must not swallow playback shortcuts.
        (tabbedIntoCard && target.classList.contains("react-flow__node")) ||
        helpOpen ||
        editing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      if (e.code === "Space") {
        if (target.tagName === "BUTTON") return;
        e.preventDefault();
        togglePlay();
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) nextLineStep();
        else next();
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        previous();
      }
      if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        reset();
      }
    };
    // Capture phase: playback decides before React Flow's own key handling.
    window.addEventListener("keydown", handleKey, true);
    window.addEventListener("pointerdown", handlePointer, true);
    return () => {
      window.removeEventListener("keydown", handleKey, true);
      window.removeEventListener("pointerdown", handlePointer, true);
    };
  }, [togglePlay, next, nextLineStep, previous, reset, helpOpen, editing]);
  return {
    trace,
    blocked,
    index,
    playing,
    setPlaying,
    speed,
    setSpeed,
    revision,
    event,
    journey,
    state,
    pendingInput,
    hasInput,
    hasRecordedInputs: inputs.length > 0,
    canNext,
    done,
    loop,
    loopKind,
    skipped,
    next,
    previous,
    reset,
    togglePlay,
    replayStep,
    runToBreakpoint,
    canRunToBreakpoint: breakpointAhead !== undefined,
    nextLine: nextLineStep,
    canNextLine: lineAhead !== undefined,
    prediction:
      asking === undefined
        ? undefined
        : predictionFor(trace.steps[asking]?.event),
    predictionKey: `${revision}-${asking}`,
    answerPrediction,
    score,
    answerInput,
    interact,
    waitingForClick:
      !!trace.pendingInteraction && atEnd && !interactionLimitReached,
    interactionLimitReached,
    seek,
  };
}
