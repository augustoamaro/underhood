"use client";
import {
  createContext,
  useContext,
  useEffect,
  useCallback,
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
  TRAVEL_MS,
  travelMsFor,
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
  /** How long each transfer of this step travels, once its rail is measured. */
  travels: readonly number[];
  /** The overlay reports a rail's length; the clock turns it into time. */
  reportRail: (index: number, length: number) => void;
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
  // A trip's time comes from the length of its rail, which only the overlay
  // knows, and only once it has measured the screen. The first report for a
  // transfer stands: a pan or zoom mid-flight must not change its pace.
  const [measured, setMeasured] = useState<{
    key: string;
    values: Record<number, number>;
  }>({ key: "", values: {} });
  const travels = useMemo(
    () =>
      transfers.map((_, i) =>
        measured.key === runKey ? (measured.values[i] ?? TRAVEL_MS) : TRAVEL_MS,
      ),
    [transfers, measured, runKey],
  );
  const reportRail = useCallback(
    (index: number, length: number) =>
      setMeasured((current) => {
        const values = current.key === runKey ? current.values : {};
        return index in values
          ? current
          : {
              key: runKey,
              values: { ...values, [index]: travelMsFor(length) },
            };
      }),
    [runKey],
  );
  const [snapshot, setSnapshot] = useState<{
    key: string;
    state: JourneyState;
  }>({ key: "", state: journeyAt(0, 0) });
  useLayoutEffect(() => {
    elapsed.set(instant || reduced ? journeyDuration(travels) : 0);
    // Only a new step rewinds the clock; a rail being measured must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
            journeyDuration(travels),
            elapsed.get() + (time - previous) * speed,
          ),
        );
      previous = time;
      const state = journeyAt(elapsed.get(), travels);
      const signature = `${state.phase}-${state.active}`;
      if (signature !== lastSignature) {
        lastSignature = signature;
        setSnapshot({ key: runKey, state });
      }
      if (!state.settled) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [event, travels, speed, paused, reduced, instant, runKey, elapsed]);
  const state =
    !event || reduced || instant
      ? journeyAt(journeyDuration(travels), travels)
      : snapshot.key === runKey
        ? snapshot.state
        : journeyAt(0, travels);
  return {
    ...state,
    transfers,
    travels,
    reportRail,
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
