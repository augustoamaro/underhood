"use client";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useMotionValue, type MotionValue } from "framer-motion";
import {
  getTransfers,
  journeyAt,
  journeyDuration,
  type JourneyState,
  type Transfer,
} from "./animationController";
import type { ExecutionEvent, RuntimeState } from "../trace/events";

export type Journey = JourneyState & {
  transfers: Transfer[];
  elapsed: MotionValue<number>;
  reduced: boolean;
  paused: boolean;
  runKey: string;
  received: (anchor: string) => boolean;
};
export const JourneyContext = createContext<Journey | null>(null);
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(listener: () => void) {
  const media = window.matchMedia(reducedMotionQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
const readReducedMotion = () => window.matchMedia(reducedMotionQuery).matches;
const serverReducedMotion = () => false;
export function useJourney() {
  const journey = useContext(JourneyContext);
  if (!journey)
    throw new Error(
      "JourneyContext is required for the execution visualization.",
    );
  return journey;
}
export function useJourneyClock(
  event: ExecutionEvent | undefined,
  runKey: string,
  speed: number,
  paused: boolean,
  instant = false,
  runtime?: RuntimeState,
): Journey {
  const reduced = useSyncExternalStore(
    subscribeReducedMotion,
    readReducedMotion,
    serverReducedMotion,
  );
  const transfers = useMemo(
    () => (event ? getTransfers(event, runtime) : []),
    [event, runtime],
  );
  const elapsed = useMotionValue(0);
  const [snapshot, setSnapshot] = useState<{
    key: string;
    state: JourneyState;
  }>({ key: "", state: journeyAt(0, 0) });
  useLayoutEffect(() => {
    elapsed.set(instant || reduced ? journeyDuration(transfers.length) : 0);
  }, [runKey, elapsed, instant, reduced, transfers.length]);
  useEffect(() => {
    if (!event || reduced || instant || paused) return;
    let frame = 0,
      previous = 0,
      lastSignature = "";
    const tick = (time: number) => {
      if (previous)
        elapsed.set(
          Math.min(
            journeyDuration(transfers.length),
            elapsed.get() + (time - previous) * speed,
          ),
        );
      previous = time;
      const state = journeyAt(elapsed.get(), transfers.length);
      const signature = `${state.phase}-${state.active}`;
      if (signature !== lastSignature) {
        lastSignature = signature;
        setSnapshot({ key: runKey, state });
      }
      if (!state.settled) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [
    event,
    transfers.length,
    speed,
    paused,
    reduced,
    instant,
    runKey,
    elapsed,
  ]);
  const state =
    !event || reduced || instant
      ? journeyAt(journeyDuration(transfers.length), transfers.length)
      : snapshot.key === runKey
        ? snapshot.state
        : journeyAt(0, transfers.length);
  return {
    ...state,
    transfers,
    elapsed,
    reduced,
    paused,
    runKey,
    received: (anchor) => {
      const last = transfers.findLastIndex((t) => t.to === anchor);
      return last < 0 || state.delivered > last;
    },
  };
}
