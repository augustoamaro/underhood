"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { interpret } from "../interpreter/interpreter";
import { initialState } from "../trace/events";
import { entersBreakpoint, nextBreakpoint } from "../trace/breakpoints";
import { useJourneyClock } from "../animation/useJourney";

/** Playback owns the cursor and recorded inputs; the editor only supplies source. */
export function useExecutionSession(
  code: string,
  editing: boolean,
  helpOpen: boolean,
  breakpoints: ReadonlySet<number>,
) {
  const [inputs, setInputs] = useState<(string | null)[]>([]);
  const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [revision, setRevision] = useState(0);
  const [motionPaused, setMotionPaused] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const trace = useMemo(() => interpret(code, { inputs }), [code, inputs]);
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
  const pendingInput = atEnd ? trace.pendingInput : undefined;
  const canNext = !atEnd && !trace.error && !editing;
  const done = event?.type === "complete";
  const hasInput = trace.steps.some((s) => s.event.type === "input-request");
  const loop = trace.steps
    .slice(0, index + 1)
    .map((s) => s.event)
    .findLast((e) => "loopId" in e && e.loopId);
  const loopKind = loop && "loopKind" in loop ? loop.loopKind : undefined;

  const next = useCallback(() => {
    setMotionPaused(false);
    setRestoring(false);
    setPlaying(false);
    if (canNext) {
      setIndex((i) => Math.min(trace.steps.length - 1, i + 1));
      setRevision((r) => r + 1);
    }
  }, [canNext, trace.steps.length]);
  const seek = useCallback((to: number) => {
    setRestoring(true);
    setMotionPaused(false);
    setPlaying(false);
    setIndex(to);
    setRevision((r) => r + 1);
  }, []);
  const previous = useCallback(
    () => seek(Math.max(-1, index - 1)),
    [seek, index],
  );
  const reset = useCallback(() => {
    setMotionPaused(false);
    setRestoring(false);
    setPlaying(false);
    setIndex(-1);
    setInputs([]);
    setRevision((r) => r + 1);
  }, []);
  const togglePlay = useCallback(() => {
    if (trace.error || editing) return;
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
    trace.error,
    editing,
    pendingInput,
    journey.settled,
    playing,
    restoring,
    atEnd,
    index,
  ]);
  useEffect(() => {
    if (!playing || !journey.settled) return;
    const timer = window.setTimeout(() => {
      if (index >= trace.steps.length - 1) {
        // A waiting prompt only suspends playback; answering it resumes.
        if (!trace.pendingInput) setPlaying(false);
      } else {
        setRestoring(false);
        setIndex(index + 1);
        setRevision((r) => r + 1);
        // Arriving at a marked line is where the learner asked to stop.
        if (entersBreakpoint(trace.steps, index + 1, breakpoints))
          setPlaying(false);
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
  ]);
  const breakpointAhead = nextBreakpoint(trace.steps, index, breakpoints);
  function runToBreakpoint() {
    if (breakpointAhead !== undefined && !editing && !trace.error)
      seek(breakpointAhead);
  }
  function replayStep() {
    setPlaying(false);
    setMotionPaused(false);
    setRestoring(false);
    setRevision((r) => r + 1);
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
        next();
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
  }, [togglePlay, next, previous, reset, helpOpen, editing]);
  return {
    trace,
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
    next,
    previous,
    reset,
    togglePlay,
    replayStep,
    runToBreakpoint,
    canRunToBreakpoint: breakpointAhead !== undefined,
    answerInput,
    seek,
  };
}
